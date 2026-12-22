import type { Ponto, ResultadoEndereco } from "@dominio";
import type { Marker as MarcadorLeaflet } from "leaflet";
import { LocateFixed, Search, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { api, textoErro } from "../lib/api";
import { CENTRO_PADRAO, useMinhaPosicao } from "../lib/localizacao";
import { ICONE_PONTO, TILES } from "../lib/mapa";

interface Props {
  ponto: Ponto | null;
  aoMudar: (p: Ponto | null) => void;
  /** Texto de "Bairro / referência": ponto de partida da busca até a pessoa editar. */
  enderecoInicial: string;
  /** Desempata a busca e centraliza o mapa vazio. */
  perto?: Ponto | null;
  desabilitado?: boolean;
}

type Busca =
  | { tipo: "parado" }
  | { tipo: "buscando" }
  | { tipo: "pronta"; resultados: ResultadoEndereco[] }
  | { tipo: "erro"; mensagem: string };

// 6 casas ≈ 10 cm: mais que isso é ruído do GPS.
const arredondar = (p: Ponto): Ponto => ({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) });

function Controle({ foco, livre, aoMarcar }: { foco: Ponto | null; livre: boolean; aoMarcar: (p: Ponto) => void }) {
  const mapa = useMap();
  // Dentro do <dialog> (com animação) o mapa nasce antes do tamanho final; sem isto os tiles saem cortados.
  useEffect(() => {
    const observador = new ResizeObserver(() => mapa.invalidateSize());
    observador.observe(mapa.getContainer());
    const t = setTimeout(() => mapa.invalidateSize(), 250);
    return () => {
      observador.disconnect();
      clearTimeout(t);
    };
  }, [mapa]);
  // Só recentraliza em ações explícitas (sugestão, "Estou aqui"); arrastar não mexe na vista.
  useEffect(() => {
    if (foco) mapa.setView([foco.lat, foco.lng], 17);
  }, [foco, mapa]);
  useMapEvents({ click: (e) => livre && aoMarcar(e.latlng) });
  return null;
}

export function SeletorPonto({ ponto, aoMudar, enderecoInicial, perto, desabilitado = false }: Props) {
  const [texto, setTexto] = useState<string | null>(null);
  const [busca, setBusca] = useState<Busca>({ tipo: "parado" });
  const [foco, setFoco] = useState<Ponto | null>(null);
  const posicao = useMinhaPosicao();
  const ultimaBusca = useRef(0);
  const idBusca = useId();

  const consulta = texto ?? enderecoInicial;
  const centro = ponto ?? perto ?? CENTRO_PADRAO;
  const livre = !desabilitado;

  const marcar = (p: Ponto, centralizar = false) => {
    const arredondado = arredondar(p);
    aoMudar(arredondado);
    if (centralizar) setFoco(arredondado);
  };

  const buscar = async () => {
    const q = consulta.trim();
    if (q.length < 3) return setBusca({ tipo: "erro", mensagem: "Digite pelo menos 3 letras do endereço." });
    const minha = ++ultimaBusca.current;
    setBusca({ tipo: "buscando" });
    try {
      const { resultados } = await api.buscarEndereco(q, posicao.ponto ?? perto);
      // Ignora respostas de buscas antigas que chegam depois da mais nova.
      if (minha === ultimaBusca.current) setBusca({ tipo: "pronta", resultados });
    } catch (e) {
      if (minha === ultimaBusca.current) setBusca({ tipo: "erro", mensagem: textoErro(e) });
    }
  };

  // O seletor fica dentro do <form> do relato: Enter aqui busca, não envia.
  const aoTeclar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void buscar();
  };

  const estouAqui = async () => {
    const p = await posicao.pedir();
    if (p) marcar(p, true);
  };

  return (
    <div className="space-y-2">
      {livre && (
        <>
          <div>
            <label htmlFor={idBusca} className="rotulo">
              Endereço para achar no mapa
            </label>
            <div className="flex gap-2">
              <input
                id={idBusca}
                maxLength={200}
                value={consulta}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={aoTeclar}
                placeholder="Ex.: Av. Getúlio Vargas, 500, Centro"
                className="campo"
              />
              <button type="button" onClick={buscar} disabled={busca.tipo === "buscando"} className="botao botao-neutro shrink-0">
                <Search className="size-4" />
                {busca.tipo === "buscando" ? "Buscando..." : "Buscar"}
              </button>
            </div>
          </div>

          {busca.tipo === "erro" && <p className="text-xs font-semibold text-red-700">{busca.mensagem}</p>}
          {busca.tipo === "pronta" &&
            (busca.resultados.length === 0 ? (
              <p className="text-xs text-slate-500">Nada encontrado. Tente rua e número ou marque no mapa.</p>
            ) : (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {busca.resultados.map((r, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      title={r.nome}
                      onClick={() => {
                        marcar(r, true);
                        setBusca({ tipo: "parado" });
                      }}
                      className="block w-full truncate px-3 py-2 text-left text-xs text-slate-700 transition hover:bg-marca-suave hover:text-marca-forte"
                    >
                      {r.nome}
                    </button>
                  </li>
                ))}
              </ul>
            ))}
        </>
      )}

      {/* isolate: os painéis do Leaflet usam z-index alto e passariam por cima do resto da janela. */}
      <div className="relative isolate h-56 overflow-hidden rounded-xl border border-slate-200">
        <MapContainer center={[centro.lat, centro.lng]} zoom={ponto ? 17 : 13} className="mapa-valeonde h-full w-full">
          <TileLayer {...TILES} />
          <Controle foco={foco} livre={livre} aoMarcar={(p) => marcar(p)} />
          {ponto && (
            <Marker
              position={[ponto.lat, ponto.lng]}
              icon={ICONE_PONTO}
              draggable={livre}
              eventHandlers={{ dragend: (e) => marcar((e.target as MarcadorLeaflet).getLatLng()) }}
            />
          )}
        </MapContainer>
        {!ponto && livre && (
          <p className="pointer-events-none absolute top-2 right-2 left-12 z-[1000] rounded-lg bg-white/90 px-2 py-1 text-center text-[11px] font-semibold text-slate-600 shadow-sm">
            Busque o endereço ou toque no mapa para marcar
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {ponto ? `Ponto marcado: ${ponto.lat.toFixed(5)}, ${ponto.lng.toFixed(5)}` : "Sem ponto no mapa (opcional)"}
        </p>
        {livre && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={estouAqui}
              disabled={posicao.estado.tipo === "buscando"}
              className="botao botao-neutro px-3 py-1.5 sm:text-xs"
            >
              <LocateFixed className="size-4" />
              {posicao.estado.tipo === "buscando" ? "Localizando..." : "Estou aqui"}
            </button>
            {ponto && (
              <button type="button" onClick={() => aoMudar(null)} className="botao px-3 py-1.5 text-red-700 hover:bg-red-50 sm:text-xs">
                <Trash2 className="size-4" />
                Remover ponto
              </button>
            )}
          </div>
        )}
      </div>
      {livre && posicao.estado.tipo === "erro" && <p className="text-[11px] text-slate-500">{posicao.estado.mensagem}</p>}
    </div>
  );
}
