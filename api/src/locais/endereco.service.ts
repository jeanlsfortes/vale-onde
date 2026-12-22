import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { setTimeout as esperar } from "node:timers/promises";
import { Limitador } from "../acesso/limitador.js";
import { BancoService } from "../banco/banco.service.js";
import { normalizar, type Ponto, type ResultadoEndereco } from "./dominio.js";

const NOMINATIM_PADRAO = "https://nominatim.openstreetmap.org";
// A política do Nominatim pede um User-Agent que identifique o app; sem dados pessoais.
const USER_AGENT = "ValeOnde/1.0 (guia colaborativo)";
const INTERVALO_MS = 1000;
/** Linha da tabela `tentativas` que marca a última consulta, compartilhada por todas as instâncias. */
const CHAVE_VEZ = "nominatim:vez";
/** Quantas buscas podem esperar a vez ao mesmo tempo nesta instância; além disso, recusa na hora. */
const MAXIMO_NA_FILA = 5;
/** Espera máxima pela vez + tempo da consulta: cabe com folga no limite de uma função da Vercel. */
const ESPERA_MAXIMA_MS = 4000;
const TEMPO_CONSULTA_MS = 5000;
const OCUPADO = "Muitas buscas agora. Tente de novo em alguns segundos ou marque o ponto no mapa.";
const INDISPONIVEL = "A busca de endereço está indisponível. Marque o ponto no mapa.";
const LIMITE_CACHE = 200;
const MARGEM_GRAUS = 0.5;

/** Monta a consulta ao Nominatim. Com `perto`, só prioriza resultados próximos (bounded=0). */
export function urlBusca(base: string, q: string, perto?: Ponto): URL {
  const url = new URL("search", base.endsWith("/") ? base : `${base}/`);
  const p = url.searchParams;
  p.set("q", q);
  p.set("format", "jsonv2");
  p.set("countrycodes", "br");
  p.set("limit", "5");
  p.set("addressdetails", "0");
  p.set("accept-language", "pt-BR");
  if (perto) {
    // viewbox = oeste,norte,leste,sul
    const { lat, lng } = perto;
    const caixa = [lng - MARGEM_GRAUS, lat + MARGEM_GRAUS, lng + MARGEM_GRAUS, lat - MARGEM_GRAUS];
    p.set("viewbox", caixa.map((g) => Number(g.toFixed(5))).join(","));
    p.set("bounded", "0");
  }
  return url;
}

/** Converte a resposta do Nominatim, descartando itens sem coordenadas válidas. */
export function lerResultados(corpo: unknown): ResultadoEndereco[] {
  if (!Array.isArray(corpo)) throw new Error("Resposta inesperada do Nominatim.");
  return corpo.flatMap((item: { display_name?: unknown; lat?: unknown; lon?: unknown }) => {
    const lat = Number(item?.lat);
    const lng = Number(item?.lon);
    if (typeof item?.display_name !== "string" || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    return [{ nome: item.display_name, lat, lng }];
  });
}

/** "lat,lng" vindo da query, arredondado (~1 km) para o cache servir a quem está perto. */
export function lerPerto(texto?: string): Ponto | undefined {
  if (!texto) return undefined;
  const [lat, lng] = texto.split(",").map((n) => Math.round(Number(n) * 100) / 100);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat!) > 90 || Math.abs(lng!) > 180) return undefined;
  return { lat: lat!, lng: lng! };
}

export interface QuemBusca {
  usuario: string | null;
  ip: string;
}

/** Busca de endereço: no cadastro (sugestões de ponto) e no mapa (cidade de quem não libera a localização). */
@Injectable()
export class EnderecoService {
  private readonly buscasPorUsuario: Limitador;
  private readonly buscasPorIp: Limitador;
  private readonly cache = new Map<string, ResultadoEndereco[]>();
  private naFila = 0;

  constructor(private readonly banco: BancoService) {
    this.buscasPorUsuario = new Limitador(banco, "endereco", 30, 10 * 60_000);
    this.buscasPorIp = new Limitador(banco, "endereco-ip", 15, 10 * 60_000);
  }

  async buscar(q: string, pertoTexto: string | undefined, quem: QuemBusca): Promise<{ resultados: ResultadoEndereco[] }> {
    const [limitador, chaveLimite] = quem.usuario ? [this.buscasPorUsuario, quem.usuario] : [this.buscasPorIp, quem.ip];
    await limitador.exigirLivre(chaveLimite);
    await limitador.registrar(chaveLimite);

    const perto = lerPerto(pertoTexto);
    const chave = `${normalizar(q).replace(/\s+/g, " ")}|${perto ? `${perto.lat},${perto.lng}` : ""}`;
    const guardado = this.cache.get(chave);
    if (guardado) return { resultados: guardado };

    if (this.naFila >= MAXIMO_NA_FILA) throw new ServiceUnavailableException(OCUPADO);
    this.naFila++;
    try {
      await this.reservarVez(Date.now() + ESPERA_MAXIMA_MS);
    } finally {
      this.naFila--;
    }

    const base = process.env.NOMINATIM_URL?.trim() || NOMINATIM_PADRAO;
    let resultados: ResultadoEndereco[];
    try {
      const resposta = await fetch(urlBusca(base, q, perto), {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TEMPO_CONSULTA_MS),
      });
      if (!resposta.ok) throw new Error(`Nominatim respondeu ${resposta.status}.`);
      resultados = lerResultados(await resposta.json());
    } catch {
      throw new ServiceUnavailableException(INDISPONIVEL);
    }

    // Map guarda a ordem de inserção: o mais antigo sai primeiro.
    if (this.cache.size >= LIMITE_CACHE) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(chave, resultados);
    return { resultados };
  }

  /**
   * No máximo uma consulta por segundo somando todas as instâncias, como pede o Nominatim.
   * A vez é uma linha no banco: só quem consegue renovar a linha vencida pode consultar.
   * Desiste depois do prazo, para a requisição não ficar presa.
   */
  private async reservarVez(prazo: number): Promise<void> {
    for (;;) {
      const agora = Date.now();
      const consegui = await this.banco.executar(
        `INSERT INTO tentativas (chave, total, expira_em) VALUES (?, 1, ?)
         ON CONFLICT(chave) DO UPDATE SET total = total + 1, expira_em = excluded.expira_em
         WHERE tentativas.expira_em <= ?`,
        [CHAVE_VEZ, agora + INTERVALO_MS, agora],
      );
      if (consegui === 1) return;
      const pausa = 200 + Math.random() * 200;
      if (Date.now() + pausa > prazo) throw new ServiceUnavailableException(OCUPADO);
      await esperar(pausa);
    }
  }
}
