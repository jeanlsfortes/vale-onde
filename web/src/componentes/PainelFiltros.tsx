import {
  CATEGORIAS, EMOJI_CATEGORIA, FILTROS_VAZIOS, MODALIDADES, OPERADORAS, PAGAMENTOS, temFiltroAvancado,
  type Categoria, type Filtros,
} from "@dominio";
import { Search, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

const ROTULOS: Record<string, string> = {
  Flash: "Flash (Crédito)",
  Refeição: "Refeição (VR)",
  Alimentação: "Alimentação (VA)",
};

function Etiquetas<T extends string>(p: {
  titulo: string;
  opcoes: readonly T[];
  valor: T | null;
  aoMudar: (v: T | null) => void;
}) {
  return (
    <div role="group" aria-label={p.titulo}>
      <span className="titulo-filtro">{p.titulo}</span>
      <div className="flex flex-wrap gap-1.5">
        {[null, ...p.opcoes].map((o) => (
          <button
            key={o ?? "todas"}
            type="button"
            aria-pressed={p.valor === o}
            onClick={() => p.aoMudar(o)}
            className="etiqueta"
          >
            {o === null ? "Todas" : (ROTULOS[o] ?? o)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PainelFiltros({ filtros, aoMudar }: { filtros: Filtros; aoMudar: (f: Filtros) => void }) {
  const [aberto, setAberto] = useState(false);
  const mudar = (parte: Partial<Filtros>) => aoMudar({ ...filtros, ...parte });

  return (
    <section aria-label="Busca e filtros" className="painel mb-6 p-5 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Buscar"
            value={filtros.busca}
            onChange={(e) => mudar({ busca: e.target.value })}
            placeholder="Busque por restaurante, mercado ou bairro..."
            className="campo rounded-2xl bg-slate-50 py-3 pl-11"
          />
        </div>
        <button
          type="button"
          aria-expanded={aberto}
          onClick={() => setAberto(!aberto)}
          className="botao rounded-2xl border border-slate-200 bg-slate-50 py-3 text-slate-700 hover:border-marca-borda hover:bg-marca-suave hover:text-marca-forte"
        >
          <SlidersHorizontal className="size-4 text-marca" />
          Filtros avançados
          {temFiltroAvancado(filtros) && <span title="Há filtros ativos" className="size-2 rounded-full bg-marca" />}
        </button>
      </div>

      <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
        <Etiquetas
          titulo="Operadora do cartão"
          opcoes={OPERADORAS}
          valor={filtros.operadora}
          aoMudar={(operadora) => mudar({ operadora })}
        />
        <Etiquetas
          titulo="Modalidade / saldo"
          opcoes={MODALIDADES}
          valor={filtros.modalidade}
          aoMudar={(modalidade) => mudar({ modalidade })}
        />
      </div>

      {aberto && (
        <div className="mt-4 animate-surgir space-y-4 border-t border-slate-100 pt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Etiquetas
              titulo="Forma de pagamento"
              opcoes={PAGAMENTOS}
              valor={filtros.pagamento}
              aoMudar={(pagamento) => mudar({ pagamento })}
            />
            <label>
              <span className="titulo-filtro">Categoria do estabelecimento</span>
              <select
                value={filtros.categoria ?? ""}
                onChange={(e) => mudar({ categoria: (e.target.value || null) as Categoria | null })}
                className="campo bg-slate-50 py-2"
              >
                <option value="">Todas as categorias</option>
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {EMOJI_CATEGORIA[c]} {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={filtros.soRecentes}
                onChange={(e) => mudar({ soRecentes: e.target.checked })}
                className="size-4 accent-marca"
              />
              Apenas confirmados recentemente (últimos 7 dias)
            </label>
            <button
              type="button"
              onClick={() => aoMudar(FILTROS_VAZIOS)}
              className="text-xs font-semibold text-marca hover:text-marca-forte"
            >
              Limpar todos os filtros
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
