import {
  contarResultados, distanciaKm, EMOJI_CATEGORIA, operadorasAceitas, pontoDo, situacaoLocal, textoDistancia,
  type Filtros, type Local, type Ponto, type Situacao,
} from "@dominio";
import L from "leaflet";
import { LocateFixed, MapPin, Maximize, Navigation } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Circle, CircleMarker, MapContainer, Marker, Popup, TileLayer, Tooltip } from "react-leaflet";
import { CENTRO_PADRAO, type useMinhaPosicao } from "../lib/localizacao";
import { BuscaCidade } from "./BuscaCidade";
import { iconeLocal, TILES } from "../lib/mapa";

interface Props {
  locais: Local[];
  filtros: Filtros;
  /** Vem do App, para a lista reaproveitar a mesma posição. */
  posicao: ReturnType<typeof useMinhaPosicao>;
  /** Verdadeiro quando a pessoa clicou em "Mapa"; falso quando ele reabriu sozinho pelo localStorage. */
  pedirAoAbrir: boolean;
  aoRelatar: (l: Local) => void;
  aoVerLista: () => void;
}

const ZOOM_PESSOA = 14;

const LEGENDA: { situacao: Situacao; texto: string; cor: string }[] = [
  { situacao: "aceito", texto: "Passa", cor: "bg-emerald-600" },
  { situacao: "recusado", texto: "Recusado", cor: "bg-red-600" },
  { situacao: "divergente", texto: "Relatos divergentes", cor: "bg-amber-500" },
];

const semAnimacao = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function irPara(mapa: L.Map, p: Ponto) {
  const zoom = Math.max(mapa.getZoom(), ZOOM_PESSOA);
  if (semAnimacao()) mapa.setView(p, zoom);
  else mapa.flyTo(p, zoom, { duration: 0.8 });
}

/** Mostra todos os pontos de uma vez; sem nenhum, volta ao centro padrão. */
function enquadrar(mapa: L.Map, pontos: Ponto[]) {
  if (!pontos.length) mapa.setView(CENTRO_PADRAO, 12);
  else
    mapa.fitBounds(L.latLngBounds(pontos.map((p) => [p.lat, p.lng])), {
      padding: [48, 48],
      maxZoom: 16,
      animate: !semAnimacao(),
    });
}

export function Mapa({ locais, filtros, posicao, pedirAoAbrir, aoRelatar, aoVerLista }: Props) {
  const { estado, ponto, pedir, definirCidade } = posicao;
  const [trocandoCidade, setTrocandoCidade] = useState(false);
  const [mapa, setMapa] = useState<L.Map | null>(null);
  const comPonto = useMemo(
    () => locais.flatMap((local) => {
      const p = pontoDo(local);
      return p ? [{ local, ponto: p }] : [];
    }),
    [locais],
  );
  const semPonto = locais.length - comPonto.length;

  // Pede a localização uma vez ao abrir. Se já veio antes (a posição mora no App), só reaproveita.
  // Sem clique da pessoa, só pede se ela já tiver liberado antes: aí o navegador não mostra pergunta.
  const pediu = useRef(false);
  useEffect(() => {
    if (pediu.current || estado.tipo !== "parado") return;
    pediu.current = true;
    if (pedirAoAbrir) return void pedir();
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => p.state === "granted" && void pedir())
      .catch(() => undefined);
  }, [estado.tipo, pedir, pedirAoAbrir]);

  const escolherCidade = (p: Ponto, nome: string) => {
    definirCidade(p, nome);
    setTrocandoCidade(false);
  };

  // Depois de mostrar a pessoa, o mapa não salta mais para os locais quando a lista muda.
  const naPessoa = useRef(false);
  useEffect(() => {
    if (!mapa || !ponto) return;
    naPessoa.current = true;
    irPara(mapa, ponto);
  }, [mapa, ponto]);

  // Sem posição, enquadra os locais visíveis. A chave por ids evita saltos a cada recarga de 30 s;
  // ordenada para que trocar a ordem da lista não conte como mudança.
  const chaveVisiveis = comPonto.map((c) => c.local.id).sort().join(",");
  useEffect(() => {
    if (mapa && !naPessoa.current) enquadrar(mapa, comPonto.map((c) => c.ponto));
    // comPonto fica de fora de propósito: muda junto com chaveVisiveis.
  }, [mapa, chaveVisiveis]);

  // Com a posição na tela o mapa não reenquadra sozinho ao filtrar; este botão faz isso quando a pessoa quer.
  const ajustar = () => {
    if (mapa) enquadrar(mapa, [...comPonto.map((c) => c.ponto), ...(ponto ? [ponto] : [])]);
  };

  return (
    <div>
      <section aria-label="Mapa dos estabelecimentos" className="painel relative isolate z-0 h-[65dvh] min-h-80 overflow-hidden">
        <MapContainer ref={setMapa} center={CENTRO_PADRAO} zoom={12} className="mapa-valeonde size-full">
          <TileLayer {...TILES} />
          {estado.tipo === "pronta" && (
            <>
              {/* Precisão muito boa some sob o marcador; muito ruim cobre a cidade inteira. */}
              {estado.origem === "gps" && estado.precisaoM > 25 && estado.precisaoM < 3000 && (
                <Circle
                  center={estado.ponto}
                  radius={estado.precisaoM}
                  interactive={false}
                  pathOptions={{ color: "#2563eb", weight: 1, fillOpacity: 0.08 }}
                />
              )}
              <CircleMarker
                center={estado.ponto}
                radius={8}
                pathOptions={{ color: "#fff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }}
              >
                <Tooltip direction="top" offset={[0, -8]}>
                  {estado.origem === "cidade" ? `Perto de ${estado.nome}` : "Você está aqui"}
                </Tooltip>
              </CircleMarker>
            </>
          )}
          {comPonto.map(({ local, ponto: p }) => (
            <Marker
              key={local.id}
              position={p}
              icon={iconeLocal(local.category, situacaoLocal(local, filtros))}
              title={local.name}
            >
              <Popup>
                <ConteudoPopup local={local} ponto={p} meuPonto={ponto} aoRelatar={aoRelatar} />
              </Popup>
            </Marker>
          ))}
        </MapContainer>

        {/* Por cima dos panes do Leaflet (até 1000), mas dentro do contexto isolado: não passa do header. */}
        <div className="absolute top-3 right-3 z-[1001] flex gap-2">
          <button
            type="button"
            onClick={ajustar}
            disabled={!comPonto.length}
            title="Mostrar todos os resultados com ponto no mapa"
            className="botao border border-slate-200 bg-white px-3 py-2 text-slate-700 shadow-md hover:bg-marca-suave hover:text-marca-forte"
          >
            <Maximize className="size-4" />
            <span className="hidden sm:inline">Ajustar aos resultados</span>
            <span className="sr-only sm:hidden">Ajustar aos resultados</span>
          </button>
          <button
            type="button"
            onClick={() => void pedir()}
            disabled={estado.tipo === "buscando"}
            className="botao border border-slate-200 bg-white px-3 py-2 text-slate-700 shadow-md hover:bg-marca-suave hover:text-marca-forte"
          >
            <LocateFixed className={`size-4 ${estado.tipo === "buscando" ? "animate-pulse" : ""}`} />
            <span className="hidden sm:inline">Minha localização</span>
            <span className="sr-only sm:hidden">Minha localização</span>
          </button>
        </div>

        {/* Sempre montado, para leitores de tela anunciarem as mudanças de texto. */}
        <div
          role="status"
          className="pointer-events-none absolute top-14 right-3 left-3 z-[1001] mx-auto flex max-w-sm flex-col items-stretch gap-2"
        >
          {estado.tipo === "buscando" && (
            <p className="mx-auto rounded-xl bg-white/95 px-3 py-2 text-center text-xs font-medium text-slate-600 shadow-md">
              Procurando sua localização…
            </p>
          )}
          {estado.tipo === "pronta" && estado.origem === "cidade" && !trocandoCidade && (
            <p className="pointer-events-auto mx-auto flex items-center gap-2 rounded-xl bg-white/95 px-3 py-2 text-xs font-medium text-slate-600 shadow-md">
              Distâncias a partir de <strong className="text-slate-900">{estado.nome}</strong>
              <button type="button" onClick={() => setTrocandoCidade(true)} className="font-semibold text-marca-forte hover:underline">
                Trocar
              </button>
            </p>
          )}
          {(estado.tipo === "erro" || (estado.tipo === "parado" && !pedirAoAbrir) || trocandoCidade) && (
            <div className="pointer-events-auto rounded-2xl bg-white/95 p-3 shadow-md">
              <p className="mb-2 text-xs text-slate-600">
                {estado.tipo === "erro"
                  ? estado.mensagem
                  : "Toque em “Minha localização” para ver os locais perto de você."}
              </p>
              <BuscaCidade aoEscolher={escolherCidade} />
              {trocandoCidade && (
                <button type="button" onClick={() => setTrocandoCidade(false)} className="mt-1 text-xs font-semibold text-slate-500 hover:underline">
                  Cancelar
                </button>
              )}
            </div>
          )}
        </div>

        <ul
          aria-label="Legenda"
          className="absolute bottom-3 left-3 z-[1001] space-y-1 rounded-xl bg-white/95 px-3 py-2 text-[11px] font-semibold text-slate-600 shadow-md"
        >
          {LEGENDA.map((l) => (
            <li key={l.situacao} className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-full ${l.cor}`} /> {l.texto}
            </li>
          ))}
        </ul>
      </section>

      {semPonto > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <span>
            {semPonto === 1
              ? "1 local da lista ainda não tem ponto no mapa."
              : `${semPonto} locais da lista ainda não têm ponto no mapa.`}
          </span>
          <button type="button" onClick={aoVerLista} className="font-semibold text-marca-forte hover:underline">
            Ver na lista
          </button>
        </div>
      )}
    </div>
  );
}

function ConteudoPopup(p: { local: Local; ponto: Ponto; meuPonto: Ponto | null; aoRelatar: (l: Local) => void }) {
  const { local } = p;
  const { aceitos, recusados } = contarResultados(local);
  const operadoras = operadorasAceitas(local);
  const destino = `https://www.google.com/maps/dir/?api=1&destination=${p.ponto.lat},${p.ponto.lng}`;

  // Sem <p>: o CSS do Leaflet força margens grandes nele.
  return (
    <div className="w-56 space-y-2 text-slate-700">
      <div>
        <div className="text-[11px] font-semibold text-marca-forte">
          {EMOJI_CATEGORIA[local.category]} {local.category}
        </div>
        <h3 className="text-base leading-snug font-extrabold text-slate-900 wrap-anywhere">{local.name}</h3>
        <div className="mt-0.5 flex gap-1 text-xs text-slate-500">
          <MapPin className="size-3.5 shrink-0 text-marca" />
          <span className="wrap-anywhere">
            {local.location}
            {p.meuPonto && <strong className="font-semibold"> • {textoDistancia(distanciaKm(p.meuPonto, p.ponto))}</strong>}
          </span>
        </div>
      </div>
      <div className="text-xs">
        {operadoras.length ? (
          <>
            Passa: <strong className="text-slate-900">{operadoras.join(", ")}</strong>
          </>
        ) : (
          "Nenhum cartão confirmado ainda."
        )}
      </div>
      <div className="flex gap-1.5 text-[11px] font-semibold">
        <span title="Confirmações de aceitação" className="rounded-lg bg-emerald-50 px-2 py-0.5 text-emerald-700">
          👍 {aceitos}
        </span>
        <span title="Alertas de recusa" className="rounded-lg bg-red-50 px-2 py-0.5 text-red-700">
          👎 {recusados}
        </span>
      </div>
      {local.tip && (
        <div className="flex gap-1.5 rounded-xl border border-blue-100 bg-blue-50/60 p-2 text-xs text-slate-600">
          <span aria-hidden>💡</span>
          <span className="wrap-anywhere">{local.tip}</span>
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={() => p.aoRelatar(local)} className="botao botao-principal flex-1 px-2 py-2">
          Relatar aqui
        </button>
        <a href={destino} target="_blank" rel="noopener" className="botao botao-neutro flex-1 px-2 py-2">
          <Navigation className="size-3.5" /> Como chegar
        </a>
      </div>
    </div>
  );
}
