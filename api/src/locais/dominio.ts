/**
 * Tipos e regras puras, usados pela API e pelo site (alias "@dominio").
 * Não importe nada do Node nem do NestJS aqui.
 *
 * Os campos ficam em inglês para aceitar os backups exportados pelo site original.
 */
export const OPERADORAS = ["Pluxee", "Alelo", "Flash"] as const;
export const MODALIDADES = ["Refeição", "Alimentação"] as const;
export const PAGAMENTOS = ["Cartão Físico", "Aproximação NFC", "Cartão Virtual", "Voucher"] as const;
export const CATEGORIAS = ["Restaurante", "Mercado", "Padaria", "Lanchonete", "Pizzaria", "Cafeteria"] as const;
export const RESULTADOS = ["accepted", "rejected"] as const;

export type Operadora = (typeof OPERADORAS)[number];
export type Modalidade = (typeof MODALIDADES)[number];
export type Pagamento = (typeof PAGAMENTOS)[number];
export type Categoria = (typeof CATEGORIAS)[number];
export type Resultado = (typeof RESULTADOS)[number];

export interface Relato {
  id: string;
  operator: Operadora;
  modality: Modalidade;
  payments: Pagamento[];
  status: Resultado;
  count: number;
  /** Verdadeiro quando o relato é de quem está vendo. */
  mine: boolean;
}

export interface Local {
  id: string;
  name: string;
  category: Categoria;
  location: string;
  tip: string;
  /** Posição no mapa. Nulas quando ninguém marcou o ponto ainda. */
  lat: number | null;
  lng: number | null;
  updatedAt: number;
  reports: Relato[];
}

export interface EntradaRelato {
  name: string;
  category: Categoria;
  location: string;
  tip: string;
  /** Opcionais: o ponto no mapa pode ficar para depois. */
  lat?: number | null;
  lng?: number | null;
  operator: Operadora;
  modality: Modalidade;
  payments: Pagamento[];
  status: Resultado;
}

export interface Filtros {
  busca: string;
  operadora: Operadora | null;
  modalidade: Modalidade | null;
  pagamento: Pagamento | null;
  categoria: Categoria | null;
  soRecentes: boolean;
}

export const FILTROS_VAZIOS: Filtros = {
  busca: "",
  operadora: null,
  modalidade: null,
  pagamento: null,
  categoria: null,
  soRecentes: false,
};

export const EMOJI_CATEGORIA: Record<Categoria, string> = {
  Restaurante: "🍽️",
  Mercado: "🛒",
  Padaria: "🥖",
  Lanchonete: "🍔",
  Pizzaria: "🍕",
  Cafeteria: "☕",
};

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

/** Chave que evita dois cadastros do mesmo local: ignora maiúsculas e espaços extras. */
export function chaveNome(nome: string): string {
  return nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

/** Texto para busca: sem acentos e sem diferença de maiúsculas. */
export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

export function ehRecente(atualizadoEm: number, agora: number): boolean {
  return agora - atualizadoEm <= SETE_DIAS_MS;
}

export function filtrarLocais(locais: Local[], f: Filtros, agora: number): Local[] {
  const busca = normalizar(f.busca);
  const filtraCartao = f.operadora || f.modalidade || f.pagamento;

  return locais.filter((local) => {
    if (f.categoria && local.category !== f.categoria) return false;
    if (f.soRecentes && !ehRecente(local.updatedAt, agora)) return false;
    if (busca) {
      const texto = normalizar([local.name, local.location, local.category, local.tip].join("\n"));
      if (!texto.includes(busca)) return false;
    }
    // Operadora, modalidade e pagamento precisam coincidir no mesmo relato, e ele precisa ter sido aceito.
    return (
      !filtraCartao ||
      local.reports.some(
        (r) =>
          r.status === "accepted" &&
          (!f.operadora || r.operator === f.operadora) &&
          (!f.modalidade || r.modality === f.modalidade) &&
          (!f.pagamento || r.payments.includes(f.pagamento)),
      )
    );
  });
}

export function temFiltroAvancado(f: Filtros): boolean {
  return f.pagamento !== null || f.categoria !== null || f.soRecentes;
}

export function contarResultados(local: Local): { aceitos: number; recusados: number } {
  const somar = (s: Resultado) =>
    local.reports.reduce((total, r) => (r.status === s ? total + r.count : total), 0);
  return { aceitos: somar("accepted"), recusados: somar("rejected") };
}

export function tempoRelativo(quando: number, agora: number): string {
  const minutos = Math.floor((agora - quando) / 60_000);
  if (minutos < 1) return "agora mesmo";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

/** Dados do local pertencem a todos que relataram ali. */
export function podeEditarLocal(local: Pick<Local, "reports">, admin: boolean): boolean {
  return admin || (local.reports.length > 0 && local.reports.every((r) => r.mine));
}

export interface Ponto {
  lat: number;
  lng: number;
}

export function pontoDo(local: Pick<Local, "lat" | "lng">): Ponto | null {
  // Number.isFinite também barra undefined: uma API antiga, de antes do mapa, nem manda os campos.
  const { lat, lng } = local;
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : null;
}

/** Distância em linha reta (fórmula de Haversine), em quilômetros. */
export function distanciaKm(a: Ponto, b: Ponto): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Mais perto primeiro. Locais sem ponto vão para o fim, na ordem em que vieram.
 * Não altera a lista recebida (pode ser o cache do TanStack Query).
 */
export function ordenarPorDistancia(locais: Local[], de: Ponto): Local[] {
  return locais
    .map((local) => {
      const p = pontoDo(local);
      return { local, km: p ? distanciaKm(de, p) : Infinity };
    })
    // Infinity - Infinity daria NaN: o empate explícito mantém a ordem dos sem ponto.
    .sort((a, b) => (a.km === b.km ? 0 : a.km - b.km))
    .map((x) => x.local);
}

export function textoDistancia(km: number): string {
  if (km < 1) return `a ${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  return `a ${km.toLocaleString("pt-BR", { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

export type Situacao = "aceito" | "recusado" | "divergente";

/**
 * Resumo para a cor do marcador. Com filtro de cartão, só contam os relatos daquele cartão:
 * um local que aceita Alelo mas recusa Pluxee aparece verde quando o filtro é Alelo.
 */
export function situacaoLocal(local: Local, f: Pick<Filtros, "operadora" | "modalidade" | "pagamento">): Situacao {
  const relevantes = local.reports.filter(
    (r) =>
      (!f.operadora || r.operator === f.operadora) &&
      (!f.modalidade || r.modality === f.modalidade) &&
      (!f.pagamento || r.payments.includes(f.pagamento)),
  );
  const aceitos = relevantes.some((r) => r.status === "accepted");
  const recusados = relevantes.some((r) => r.status === "rejected");
  if (aceitos && recusados) return "divergente";
  return aceitos ? "aceito" : "recusado";
}

/** Operadoras com pelo menos um relato de aceite, na ordem de OPERADORAS. */
export function operadorasAceitas(local: Local): Operadora[] {
  return OPERADORAS.filter((o) => local.reports.some((r) => r.operator === o && r.status === "accepted"));
}

/** Sugestão da busca de endereço (GET /api/locais/endereco). */
export interface ResultadoEndereco {
  nome: string;
  lat: number;
  lng: number;
}

/** "aproximada" = rua achada pelo texto do endereço; "bairro" e "cidade" só mostram a região. */
export type Precisao = "exata" | "aproximada" | "bairro" | "cidade";

const ABREVIACOES: [RegExp, string][] = [
  [/^R\.?\s+/i, "Rua "],
  [/^Av\.?\s+/i, "Avenida "],
  [/^Tv\.?\s+/i, "Travessa "],
  [/^Rod\.?\s+/i, "Rodovia "],
  [/^P[çc]a?\.?\s+/i, "Praça "],
  [/\bAlm\.\s*/i, "Almirante "],
  [/\bCel\.\s*/i, "Coronel "],
  [/\bGen\.\s*/i, "General "],
  [/\bDr\.\s*/i, "Doutor "],
  [/\bPres\.\s*/i, "Presidente "],
];
const LOGRADOURO = /^(rua|avenida|travessa|rodovia|praça|alameda|estrada|largo|via)\s/i;

/**
 * Buscas para achar no mapa um endereço escrito à mão, da mais precisa para a mais ampla.
 * O OpenStreetMap não entende "R. Alm. Fulano, 240 - Bairro, Cidade - MT" nem conhece todas as ruas.
 */
export function buscasDoEndereco(endereco: string): { q: string; precisao: Precisao }[] {
  const partes = endereco
    .split(/\s+[-–]\s+|[,/•\n]/)
    .map((p) => ABREVIACOES.reduce((t, [de, para]) => t.replace(de, para), p.trim()))
    .filter(Boolean);
  const uf = partes.length > 1 && /^[A-Z]{2}$/.test(partes.at(-1)!) ? partes.pop()! : null;
  const comUf = (p: string[]) => [...p, ...(uf ? [uf] : [])].join(", ");

  const temRua = partes.some((p) => LOGRADOURO.test(p));
  const lugares = partes.filter((p) => !LOGRADOURO.test(p) && !/^(n[º°.]?\s*)?\d+\w?$|^s\/?n$/i.test(p));
  const buscas: { q: string; precisao: Precisao }[] = [];
  if (temRua) buscas.push({ q: comUf(partes), precisao: "aproximada" });
  if (lugares.length > 1) buscas.push({ q: comUf(lugares), precisao: "bairro" });
  if (lugares.length) buscas.push({ q: comUf(lugares.slice(-1)), precisao: "cidade" });
  return buscas.filter((b) => b.q.length >= 3);
}

/** Links que abrem o local em outros apps. Sem ponto marcado, vai o texto: o app acha melhor pelo nome e número. */
export function linksDeMapa(local: Pick<Local, "name" | "location" | "lat" | "lng">): { app: string; url: string }[] {
  const p = pontoDo(local);
  const texto = encodeURIComponent(`${local.name}, ${local.location}`);
  return p
    ? [
        { app: "Google Maps", url: `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` },
        { app: "Waze", url: `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes` },
        { app: "Apple Maps", url: `https://maps.apple.com/?daddr=${p.lat},${p.lng}` },
      ]
    : [
        { app: "Google Maps", url: `https://www.google.com/maps/search/?api=1&query=${texto}` },
        { app: "Waze", url: `https://waze.com/ul?q=${texto}` },
        { app: "Apple Maps", url: `https://maps.apple.com/?q=${texto}` },
      ];
}
