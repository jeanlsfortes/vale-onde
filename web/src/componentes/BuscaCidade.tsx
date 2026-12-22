import type { Ponto, ResultadoEndereco } from "@dominio";
import { Search } from "lucide-react";
import { useId, useRef, useState } from "react";
import { api, textoErro } from "../lib/api";

interface Props {
  /** Recebe o ponto escolhido e um nome curto para mostrar ("perto de Cuiabá"). */
  aoEscolher: (ponto: Ponto, nome: string) => void;
  className?: string;
}

type Estado =
  | { tipo: "parado" }
  | { tipo: "buscando" }
  | { tipo: "pronto"; resultados: ResultadoEndereco[] }
  | { tipo: "erro"; mensagem: string };

/** Para quem não libera a localização: digita a cidade ou o bairro e escolhe entre as sugestões. */
export function BuscaCidade({ aoEscolher, className = "" }: Props) {
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<Estado>({ tipo: "parado" });
  const ultima = useRef(0);
  const id = useId();

  const buscar = async () => {
    const q = texto.trim();
    if (q.length < 3) return setEstado({ tipo: "erro", mensagem: "Digite pelo menos 3 letras." });
    const vez = ++ultima.current;
    setEstado({ tipo: "buscando" });
    try {
      const { resultados } = await api.buscarEndereco(q);
      // Uma busca mais nova já foi disparada: descarta esta resposta atrasada.
      if (vez === ultima.current) setEstado({ tipo: "pronto", resultados });
    } catch (e) {
      if (vez === ultima.current) setEstado({ tipo: "erro", mensagem: textoErro(e) });
    }
  };

  const escolher = (r: ResultadoEndereco) => {
    // O Nominatim devolve "Cuiabá, Região ..., Mato Grosso, Brasil": o primeiro pedaço basta.
    aoEscolher({ lat: r.lat, lng: r.lng }, r.nome.split(",")[0]!.trim());
    setEstado({ tipo: "parado" });
  };

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-slate-700">
        Ou digite sua cidade ou bairro
      </label>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void buscar();
        }}
      >
        <input
          id={id}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={200}
          placeholder="Ex.: Cuiabá, Centro"
          autoComplete="address-level2"
          className="campo py-2"
        />
        <button type="submit" disabled={estado.tipo === "buscando"} className="botao botao-principal shrink-0 px-3 py-2">
          <Search className="size-4" />
          <span className="sr-only sm:not-sr-only">Buscar</span>
        </button>
      </form>
      <div aria-live="polite" className="mt-2 text-xs">
        {estado.tipo === "buscando" && <p className="text-slate-500">Buscando…</p>}
        {estado.tipo === "erro" && <p className="text-red-700">{estado.mensagem}</p>}
        {estado.tipo === "pronto" &&
          (estado.resultados.length === 0 ? (
            <p className="text-slate-500">Nada encontrado. Tente só o nome da cidade.</p>
          ) : (
            <ul className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
              {estado.resultados.map((r, i) => (
                <li key={i}>
                  <button
                    type="button"
                    title={r.nome}
                    onClick={() => escolher(r)}
                    className="block min-h-11 w-full truncate px-3 py-2.5 text-left text-slate-700 hover:bg-marca-suave hover:text-marca-forte"
                  >
                    {r.nome}
                  </button>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}
