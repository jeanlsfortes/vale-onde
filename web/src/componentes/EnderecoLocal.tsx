import {
  buscasDoEndereco, distanciaKm, FILTROS_VAZIOS, linksDeMapa, pontoDo, situacaoLocal, textoDistancia,
  type Local, type Ponto, type Precisao,
} from "@dominio";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Copy, ExternalLink, MapPin, X } from "lucide-react";
import { lazy, Suspense, useId, useState } from "react";
import { api, textoErro } from "../lib/api";
import { CENTRO_PADRAO } from "../lib/localizacao";
import { LimiteErro } from "./LimiteErro";

// O Leaflet só é baixado quando a pessoa abre o primeiro mini mapa.
const MiniMapa = lazy(() => import("./MiniMapa").then((m) => ({ default: m.MiniMapa })));

type Etapa = "fechado" | "mapa" | "opcoes";
type Achado = { ponto: Ponto; precisao: Precisao };

const AVISO: Partial<Record<Precisao, string>> = {
  aproximada: "Posição aproximada, pelo endereço.",
  bairro: "Mostrando só o bairro: o endereço exato não foi achado.",
  cidade: "Mostrando só a cidade: o endereço exato não foi achado.",
};

async function acharEndereco(endereco: string): Promise<Achado | null> {
  for (const { q, precisao } of buscasDoEndereco(endereco)) {
    const { resultados } = await api.buscarEndereco(q);
    // Para a cidade, o primeiro resultado pode ser o meio do município, longe da área urbana.
    const r =
      (precisao === "cidade" &&
        resultados
          .filter((x) => distanciaKm(x, CENTRO_PADRAO) < 60)
          .sort((a, b) => distanciaKm(a, CENTRO_PADRAO) - distanciaKm(b, CENTRO_PADRAO))[0]) ||
      resultados[0];
    if (r) return { ponto: { lat: r.lat, lng: r.lng }, precisao };
  }
  return null;
}

/** Endereço do cartão: o primeiro toque abre o mini mapa; o segundo, as opções de abrir em outro app. */
export function EnderecoLocal({ local, posicao }: { local: Local; posicao?: Ponto | null }) {
  const [etapa, setEtapa] = useState<Etapa>("fechado");
  const [copiado, setCopiado] = useState(false);
  const idPainel = useId();
  const marcado = pontoDo(local);

  // Sem ponto marcado, procura pelo texto. Fica guardado: reabrir não gasta outra busca.
  const busca = useQuery({
    queryKey: ["ponto-endereco", local.location],
    queryFn: () => acharEndereco(local.location),
    enabled: etapa !== "fechado" && !marcado,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const achado: Achado | null = marcado ? { ponto: marcado, precisao: "exata" } : (busca.data ?? null);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(`${local.name}, ${local.location}`);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sem permissão para copiar: os outros botões continuam servindo.
    }
  };

  const opcao = "botao border border-slate-200 bg-white px-3 py-2 text-slate-700 hover:bg-marca-suave hover:text-marca-forte sm:text-xs";

  return (
    <div className="mt-0.5">
      <button
        type="button"
        aria-expanded={etapa !== "fechado"}
        aria-controls={idPainel}
        title={etapa === "fechado" ? "Ver no mapa" : "Abrir em outro app"}
        onClick={() => setEtapa(etapa === "fechado" ? "mapa" : "opcoes")}
        className="group flex gap-1 rounded-md py-1 text-left text-xs text-slate-500 transition hover:text-marca-forte"
      >
        <MapPin className="size-3.5 shrink-0 text-marca" />
        <span className="wrap-anywhere underline decoration-slate-300 decoration-dotted underline-offset-2 group-hover:decoration-marca">
          {local.location}
          {posicao && marcado && (
            <strong className="font-semibold"> • {textoDistancia(distanciaKm(posicao, marcado))}</strong>
          )}
        </span>
        {etapa === "fechado" && <ChevronDown className="size-3.5 shrink-0" />}
      </button>

      <div id={idPainel}>
        {etapa !== "fechado" && (
          <div className="mt-2 animate-surgir">
            {/* isolate: os painéis do Leaflet usam z-index alto e passariam por cima do cabeçalho. */}
            <div className="relative isolate h-44 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
              {achado ? (
                <LimiteErro className="h-full">
                  <Suspense fallback={<p className="grid h-full place-items-center text-xs text-slate-500">Carregando o mapa…</p>}>
                    <MiniMapa
                      ponto={achado.ponto}
                      precisao={achado.precisao}
                      categoria={local.category}
                      situacao={situacaoLocal(local, FILTROS_VAZIOS)}
                    />
                    {/* Termina antes do rodapé do mapa, para o crédito do OpenStreetMap continuar clicável. */}
                    <button
                      type="button"
                      aria-label={`Abrir ${local.name} em outro app`}
                      onClick={() => setEtapa("opcoes")}
                      className="absolute inset-x-0 top-0 bottom-5 z-[1001] -outline-offset-4"
                    />
                    {etapa === "mapa" && (
                      <span className="pointer-events-none absolute bottom-2 left-2 z-[1002] rounded-lg bg-white/95 px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-sm">
                        Toque para abrir em outro app
                      </span>
                    )}
                  </Suspense>
                </LimiteErro>
              ) : (
                <p role="status" className="grid h-full place-items-center px-10 text-center text-xs text-slate-600">
                  {busca.isError
                    ? textoErro(busca.error).replace(/ (ou marque|Marque) o ponto no mapa\./, ".")
                    : busca.isPending
                      ? "Procurando o endereço…"
                      : "Este endereço não foi achado no mapa."}
                </p>
              )}
              <button
                type="button"
                aria-label="Fechar mapa"
                title="Fechar mapa"
                onClick={() => setEtapa("fechado")}
                className="absolute top-2 right-2 z-[1002] grid size-8 place-items-center rounded-full bg-white text-slate-600 shadow-md hover:text-slate-900"
              >
                <X className="size-4" />
              </button>
            </div>
            {achado && AVISO[achado.precisao] && (
              <p className="mt-1.5 text-[11px] text-slate-500">{AVISO[achado.precisao]}</p>
            )}

            {/* Sem mapa para tocar, as opções já aparecem. */}
            {(etapa === "opcoes" || (!achado && !busca.isPending)) && (
              <div role="group" aria-label="Abrir em outro app" className="mt-2 flex animate-surgir flex-wrap gap-2">
                {linksDeMapa(local).map(({ app, url }) => (
                  <a key={app} href={url} target="_blank" rel="noopener" className={opcao}>
                    <ExternalLink className="size-3.5" /> {app}
                  </a>
                ))}
                <button type="button" onClick={() => void copiar()} className={opcao}>
                  {copiado ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiado ? "Copiado!" : "Copiar endereço"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
