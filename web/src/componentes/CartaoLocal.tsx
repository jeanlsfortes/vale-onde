import {
  contarResultados, distanciaKm, ehRecente, EMOJI_CATEGORIA, podeEditarLocal, pontoDo, tempoRelativo, textoDistancia,
  type Local, type Ponto, type Relato,
} from "@dominio";
import { MapPin, Pencil, Trash2 } from "lucide-react";

interface Props {
  local: Local;
  agora: number;
  admin: boolean;
  /** Posição de quem está vendo, quando liberada. */
  posicao?: Ponto | null;
  aoRelatar: (l: Local) => void;
  aoEditar: (l: Local, r: Relato) => void;
  aoExcluirRelato: (l: Local, r: Relato) => void;
  aoExcluirLocal: (l: Local) => void;
}

export function CartaoLocal({ local, agora, admin, posicao, aoRelatar, aoEditar, aoExcluirRelato, aoExcluirLocal }: Props) {
  const { aceitos, recusados } = contarResultados(local);
  const ponto = pontoDo(local);
  const recente = ehRecente(local.updatedAt, agora);

  return (
    <article className="painel flex animate-surgir flex-col p-5 transition hover:shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-marca-suave px-2.5 py-0.5 text-xs font-semibold text-marca-forte">
          {EMOJI_CATEGORIA[local.category]} {local.category}
        </span>
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
          <span className={`size-1.5 rounded-full ${recente ? "bg-emerald-500" : "bg-slate-300"}`} />
          {aceitos > 0 ? "Confirmado" : "Relatado"} {tempoRelativo(local.updatedAt, agora)}
        </span>
      </div>
      <h3 className="mt-2 text-lg font-extrabold wrap-anywhere">{local.name}</h3>
      <p className="mt-0.5 flex gap-1 text-xs text-slate-500">
        <MapPin className="size-3.5 shrink-0 text-marca" />
        <span className="wrap-anywhere">
          {local.location}
          {posicao && ponto && <strong className="font-semibold"> • {textoDistancia(distanciaKm(posicao, ponto))}</strong>}
        </span>
      </p>

      <ul className="mt-4 space-y-2">
        {local.reports.map((r) => (
          <ItemRelato
            key={r.id}
            relato={r}
            podeAlterar={r.mine || admin}
            aoEditar={() => aoEditar(local, r)}
            aoExcluir={() => aoExcluirRelato(local, r)}
          />
        ))}
      </ul>

      {local.tip && (
        <p className="mt-3 flex gap-2 rounded-xl border border-blue-100 bg-blue-50/60 p-2.5 text-xs leading-relaxed text-slate-600">
          <span aria-hidden>💡</span>
          <span className="wrap-anywhere">{local.tip}</span>
        </p>
      )}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-[11px]">
          <span className="font-medium text-slate-500">
            {local.reports.length} {local.reports.length === 1 ? "registro" : "registros"} de cartão
            {podeEditarLocal(local, admin) && (
              <button
                type="button"
                onClick={() => aoExcluirLocal(local)}
                className="ml-2 font-semibold text-red-700 hover:underline"
              >
                Excluir local
              </button>
            )}
          </span>
          <span className="flex items-center gap-2 font-semibold">
            <button
              type="button"
              onClick={() => aoRelatar(local)}
              className="rounded-xl bg-marca-suave px-3 py-1.5 text-xs text-marca-forte transition hover:bg-blue-100"
            >
              + Adicionar relato
            </button>
            <span title="Confirmações de aceitação" className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-700">
              👍 {aceitos}
            </span>
            {recusados > 0 && (
              <span title="Alertas de recusa" className="rounded-lg bg-red-50 px-2 py-1 text-red-700">
                👎 {recusados}
              </span>
            )}
          </span>
        </div>
      </div>
    </article>
  );
}

function ItemRelato(p: { relato: Relato; podeAlterar: boolean; aoEditar: () => void; aoExcluir: () => void }) {
  const { relato: r } = p;
  const aceito = r.status === "accepted";
  const acao =
    "grid size-7 place-items-center rounded-md border border-slate-200 bg-white text-slate-500 transition";

  return (
    <li className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
            aceito ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span className={`size-1.5 rounded-full ${aceito ? "bg-emerald-500" : "bg-red-500"}`} />
          {aceito ? "Aceito" : "Recusado"}
        </span>
        <span className="font-bold">{r.operator}</span>
        <span className="font-semibold text-slate-700">{r.modality}</span>
        {r.operator === "Flash" && (
          <span className="rounded-md border border-marca-borda bg-marca-suave px-2 py-0.5 text-[10px] font-bold text-marca-forte">
            ⚡ Crédito
          </span>
        )}
        {p.podeAlterar && (
          <span className="ml-auto flex gap-1">
            <button type="button" aria-label="Editar relato" title="Editar relato" onClick={p.aoEditar} className={`${acao} hover:text-marca`}>
              <Pencil className="size-3.5" />
            </button>
            <button type="button" aria-label="Excluir relato" title="Excluir relato" onClick={p.aoExcluir} className={`${acao} hover:text-red-700`}>
              <Trash2 className="size-3.5" />
            </button>
          </span>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {r.payments.map((pg) => (
          <span key={pg} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600">
            {pg}
          </span>
        ))}
      </div>
      {r.operator === "Flash" && (
        <p className="mt-1.5 text-[11px] text-slate-500">
          {aceito ? `Crédito à vista • Saldo ${r.modality}` : "Recusado no Flash (CNAE/MCC incompatível)"}
        </p>
      )}
    </li>
  );
}
