import {
  CATEGORIAS, chaveNome, EMOJI_CATEGORIA, OPERADORAS, PAGAMENTOS, podeEditarLocal, pontoDo,
  type Categoria, type EntradaRelato, type Local, type Pagamento, type Ponto, type Relato,
} from "@dominio";
import { X } from "lucide-react";
import { lazy, Suspense, useMemo, useState, type FormEvent } from "react";
import { textoErro } from "../lib/api";
import { CENTRO_PADRAO } from "../lib/localizacao";
import { Janela } from "./Janela";
import { LimiteErro } from "./LimiteErro";

// O Leaflet só é baixado quando alguém abre o seletor de ponto.
const SeletorPonto = lazy(() => import("./SeletorPonto").then((m) => ({ default: m.SeletorPonto })));

export type Alvo = { modo: "novo"; local?: Local } | { modo: "editar"; local: Local; relato: Relato };

interface Props {
  alvo: Alvo;
  locais: Local[];
  admin: boolean;
  aoSalvar: (e: EntradaRelato) => Promise<void>;
  aoFechar: () => void;
}

function valoresIniciais(alvo: Alvo): EntradaRelato {
  const l = alvo.local;
  const r = alvo.modo === "editar" ? alvo.relato : null;
  return {
    name: l?.name ?? "",
    category: l?.category ?? "Restaurante",
    location: l?.location ?? "",
    tip: r && l ? l.tip : "",
    // Na edição mantém o ponto já marcado: ponto ausente vira null e apagaria a marcação.
    // Num relato novo o ponto do local vem de `existente`; copiá-lo aqui faria um local renomeado herdar o ponto.
    lat: (r && l?.lat) ?? null,
    lng: (r && l?.lng) ?? null,
    operator: r?.operator ?? "Pluxee",
    modality: r?.modality ?? "Refeição",
    payments: r?.payments ?? ["Cartão Físico"],
    status: r?.status ?? "accepted",
  };
}

/** Centro dos locais já marcados: a busca de endereço prefere resultados por perto. */
function centroDosLocais(locais: Local[]): Ponto {
  const pontos = locais.map(pontoDo).filter((p) => p !== null);
  if (pontos.length === 0) return CENTRO_PADRAO;
  const soma = pontos.reduce((a, p) => ({ lat: a.lat + p.lat, lng: a.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: soma.lat / pontos.length, lng: soma.lng / pontos.length };
}

const COR = {
  azul: "has-checked:border-marca has-checked:bg-marca has-checked:text-white",
  escuro: "has-checked:border-slate-800 has-checked:bg-slate-800 has-checked:text-white",
  suave: "has-checked:border-blue-400 has-checked:bg-marca-suave has-checked:text-marca-forte",
  verde: "has-checked:border-emerald-700 has-checked:bg-emerald-700 has-checked:text-white",
  vermelho: "has-checked:border-red-600 has-checked:bg-red-600 has-checked:text-white",
};

function Opcao(p: { tipo?: "radio" | "checkbox"; grupo: string; cor: keyof typeof COR; marcado: boolean; aoMarcar: () => void; children: string }) {
  return (
    <label className={`opcao ${COR[p.cor]}`}>
      <input type={p.tipo ?? "radio"} name={p.grupo} checked={p.marcado} onChange={p.aoMarcar} className="sr-only" />
      {p.children}
    </label>
  );
}

export function FormularioRelato({ alvo, locais, admin, aoSalvar, aoFechar }: Props) {
  const [form, setForm] = useState(() => valoresIniciais(alvo));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (parte: Partial<EntradaRelato>) => setForm((f) => ({ ...f, ...parte }));

  const editando = alvo.modo === "editar";
  const bloqueado = editando && !podeEditarLocal(alvo.local, admin);
  // Relato novo em local que já existe: os dados do local só mudam pela edição.
  const existente = editando ? undefined : locais.find((l) => chaveNome(l.name) === chaveNome(form.name));
  const dadosFixos = bloqueado || !!existente;
  const dicaFixa = bloqueado || !!existente?.tip;
  const flash = form.operator === "Flash";

  // O ponto de um local existente só muda pela edição; sem ponto, o primeiro relato pode marcar.
  const pontoExistente = existente ? pontoDo(existente) : null;
  const pontoFixo = bloqueado || !!pontoExistente;
  const ponto = pontoExistente ?? pontoDo({ lat: form.lat ?? null, lng: form.lng ?? null });
  const [mapaAberto, setMapaAberto] = useState(() => !alvo.local || !!pontoDo(alvo.local));
  const perto = useMemo(() => centroDosLocais(locais), [locais]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    if (form.payments.length === 0) return setErro("Selecione pelo menos uma forma de pagamento.");
    const local = existente ?? form;
    if (!form.name.trim() || !local.location.trim()) return setErro("Preencha o nome e o bairro do estabelecimento.");
    setErro("");
    setSalvando(true);
    try {
      // Sempre os dois juntos; o servidor ignora o ponto enviado para local que já tem um.
      await aoSalvar({ ...form, category: local.category, location: local.location, lat: ponto?.lat ?? null, lng: ponto?.lng ?? null });
    } catch (e) {
      setErro(textoErro(e));
      setSalvando(false);
    }
  };

  const alternar = (p: Pagamento) =>
    mudar({ payments: form.payments.includes(p) ? form.payments.filter((x) => x !== p) : [...form.payments, p] });

  const titulo = editando ? "Editar relato" : "Cadastrar / relatar experiência";
  const subtitulo = bloqueado
    ? "Outros colegas também relataram aqui; só a administradora muda os dados do local."
    : editando
      ? "Corrija o que estiver errado e salve."
      : existente
        ? "Este local já está na lista. Seu relato entra no mesmo cartão."
        : "Se o nome já existir na lista, o relato entra no mesmo cartão.";

  return (
    <Janela titulo={titulo} largura="max-w-xl" aoFechar={aoFechar}>
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-extrabold">{titulo}</h2>
          <p className="text-xs text-slate-500">{subtitulo}</p>
        </div>
        <button
          type="button"
          aria-label="Fechar"
          onClick={aoFechar}
          className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-slate-200"
        >
          <X className="size-4" />
        </button>
      </header>

      <form onSubmit={enviar} className="mt-4 space-y-4">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <label className="block">
            <span className="rotulo">Nome do estabelecimento *</span>
            <input
              required
              autoFocus={alvo.modo === "novo" && !alvo.local}
              maxLength={120}
              list="locais-existentes"
              disabled={bloqueado}
              value={form.name}
              onChange={(e) => mudar({ name: e.target.value })}
              placeholder="Ex.: Restaurante da Praça"
              className="campo"
            />
          </label>
          {!editando && (
            <datalist id="locais-existentes">
              {locais.map((l) => (
                <option key={l.id} value={l.name} />
              ))}
            </datalist>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="rotulo">Categoria *</span>
              <select
                disabled={dadosFixos}
                value={existente?.category ?? form.category}
                onChange={(e) => mudar({ category: e.target.value as Categoria })}
                className="campo"
              >
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>
                    {EMOJI_CATEGORIA[c]} {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Bairro / referência *</span>
              <input
                required
                maxLength={160}
                disabled={dadosFixos}
                value={existente?.location ?? form.location}
                onChange={(e) => mudar({ location: e.target.value })}
                placeholder="Ex.: Centro, perto do escritório"
                className="campo"
              />
            </label>
          </div>

          <details open={mapaAberto} onToggle={(e) => setMapaAberto(e.currentTarget.open)} className="border-t border-slate-200 pt-3">
            <summary className="text-xs font-bold text-slate-700">📍 Ponto no mapa (opcional)</summary>
            {mapaAberto && (
              <div className="mt-3 space-y-2">
                {pontoExistente && <p className="text-xs text-slate-500">O ponto deste local já foi marcado.</p>}
                {existente && !pontoExistente && (
                  <p className="text-xs text-slate-500">Este local ainda não tem ponto. Se você marcar, ele aparece no mapa para todos.</p>
                )}
                <LimiteErro className="h-56">
                  <Suspense fallback={<div className="grid h-56 place-items-center rounded-xl bg-slate-100 text-xs text-slate-500">Carregando mapa...</div>}>
                    <SeletorPonto
                      // Remonta ao trocar de local existente para centralizar no ponto dele.
                      key={pontoExistente ? existente!.id : "livre"}
                      ponto={ponto}
                      aoMudar={(p) => mudar({ lat: p?.lat ?? null, lng: p?.lng ?? null })}
                      enderecoInicial={existente?.location ?? form.location}
                      perto={perto}
                      desabilitado={pontoFixo}
                    />
                  </Suspense>
                </LimiteErro>
              </div>
            )}
          </details>
        </div>

        <fieldset>
          <legend className="rotulo">Operadora do benefício *</legend>
          <div className="grid grid-cols-3 gap-2">
            {OPERADORAS.map((o) => (
              <Opcao key={o} grupo="operadora" cor="azul" marcado={form.operator === o} aoMarcar={() => mudar({ operator: o })}>
                {o === "Flash" ? "⚡ Flash" : o}
              </Opcao>
            ))}
          </div>
        </fieldset>

        {flash && (
          <p className="rounded-xl border border-marca-borda bg-marca-suave p-3 text-xs text-blue-950">
            <strong>Flash passa como crédito à vista (Mastercard)</strong>, mas só aprova se o <strong>CNAE/MCC</strong> da
            maquininha corresponder ao saldo escolhido abaixo.
          </p>
        )}

        <fieldset>
          <legend className="rotulo">{flash ? "Qual saldo a compra consumiu? *" : "Modalidade do benefício *"}</legend>
          <div className="grid grid-cols-2 gap-2">
            <Opcao grupo="modalidade" cor="escuro" marcado={form.modality === "Refeição"} aoMarcar={() => mudar({ modality: "Refeição" })}>
              🍽️ Refeição (VR)
            </Opcao>
            <Opcao grupo="modalidade" cor="escuro" marcado={form.modality === "Alimentação"} aoMarcar={() => mudar({ modality: "Alimentação" })}>
              🛒 Alimentação (VA)
            </Opcao>
          </div>
        </fieldset>

        <fieldset>
          <legend className="rotulo">Formas de pagamento testadas *</legend>
          <div className="grid grid-cols-2 gap-2">
            {PAGAMENTOS.map((p) => (
              <Opcao key={p} tipo="checkbox" grupo="pagamento" cor="suave" marcado={form.payments.includes(p)} aoMarcar={() => alternar(p)}>
                {p}
              </Opcao>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="rotulo">Resultado na maquininha *</legend>
          <div className="grid grid-cols-2 gap-2">
            <Opcao grupo="resultado" cor="verde" marcado={form.status === "accepted"} aoMarcar={() => mudar({ status: "accepted" })}>
              ✅ Aceito (passou)
            </Opcao>
            <Opcao grupo="resultado" cor="vermelho" marcado={form.status === "rejected"} aoMarcar={() => mudar({ status: "rejected" })}>
              ❌ Recusado
            </Opcao>
          </div>
        </fieldset>

        <label className="block">
          <span className="rotulo">Observação / dica (opcional)</span>
          <input
            maxLength={280}
            disabled={dicaFixa}
            value={existente?.tip || form.tip}
            onChange={(e) => mudar({ tip: e.target.value })}
            placeholder="Ex.: só passa no caixa 1"
            className="campo"
          />
        </label>

        {erro && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
            {erro}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={aoFechar} className="botao text-slate-600 hover:bg-slate-100">
            Cancelar
          </button>
          <button type="submit" disabled={salvando} className="botao botao-principal px-5">
            {salvando ? "Salvando..." : "Salvar registro"}
          </button>
        </div>
      </form>
    </Janela>
  );
}
