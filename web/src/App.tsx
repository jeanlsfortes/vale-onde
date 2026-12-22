import {
  FILTROS_VAZIOS, filtrarLocais, ordenarPorDistancia, podeEditarLocal, type EntradaRelato, type Local, type Relato,
} from "@dominio";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, List, LocateFixed, LogOut, Map as IconeMapa, MapPin, Plus } from "lucide-react";
import {
  lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode,
} from "react";
import { BuscaCidade } from "./componentes/BuscaCidade";
import { CartaoLocal } from "./componentes/CartaoLocal";
import { FormularioRelato, type Alvo } from "./componentes/FormularioRelato";
import { JanelaAdmin } from "./componentes/JanelaAdmin";
import { JanelaLogin } from "./componentes/JanelaLogin";
import { LimiteErro } from "./componentes/LimiteErro";
import { Logo } from "./componentes/Logo";
import { PainelFiltros } from "./componentes/PainelFiltros";
import { useAcesso } from "./lib/acesso";
import { api, ErroApi, textoErro, type Usuario } from "./lib/api";
import { useMinhaPosicao } from "./lib/localizacao";

// O Leaflet só é baixado quando a pessoa abre o mapa.
const Mapa = lazy(() => import("./componentes/Mapa").then((m) => ({ default: m.Mapa })));

type Visao = "lista" | "mapa";
/** "recentes" é a ordem em que a API já entrega a lista. */
type Ordem = "recentes" | "perto";
const CHAVE_VISAO = "valeonde:visao";

/** Reabre no último modo usado. localStorage pode falhar (modo privado), daí o try. */
function visaoSalva(): Visao {
  try {
    return localStorage.getItem(CHAVE_VISAO) === "mapa" ? "mapa" : "lista";
  } catch {
    return "lista";
  }
}

function Vazio({ icone, titulo, children }: { icone: ReactNode; titulo: string; children?: ReactNode }) {
  return (
    <div className="painel animate-surgir p-10 text-center">
      <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-marca-suave text-2xl text-marca">
        {icone}
      </div>
      <h2 className="text-lg font-extrabold">{titulo}</h2>
      {children}
    </div>
  );
}

export function App() {
  const acesso = useAcesso();
  const { usuario, admin, definirUsuario } = acesso;
  const consultas = useQueryClient();

  const [filtros, setFiltros] = useState(FILTROS_VAZIOS);
  const [alvo, setAlvo] = useState<Alvo | null>(null);
  // Guarda o que a pessoa queria fazer, para continuar depois do login.
  const [login, setLogin] = useState<{ motivo?: string; depois?: Alvo } | null>(null);
  const [pedindoAdmin, setPedindoAdmin] = useState(false);
  const [aviso, setAviso] = useState("");
  const [agora, setAgora] = useState(Date.now);
  const [visao, setVisao] = useState(visaoSalva);
  // Fica aqui, e não no mapa, para a lista poder usar a mesma posição.
  const posicao = useMinhaPosicao();
  const [ordem, setOrdem] = useState<Ordem>("recentes");
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined);

  const avisar = useCallback((texto: string) => {
    setAviso(texto);
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setAviso(""), 3400);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Lista pública. Recarrega ao entrar ou sair, porque o servidor marca quais relatos são da pessoa.
  const consulta = useQuery({
    queryKey: ["locais", usuario?.id ?? null],
    queryFn: api.listar,
    enabled: acesso.pronta,
    refetchInterval: 30_000,
    placeholderData: (anterior) => anterior,
    retry: (n, e) => n < 2 && !(e instanceof ErroApi && e.status >= 400 && e.status < 500),
  });

  const locais = consulta.data;
  const filtrados = useMemo(() => filtrarLocais(locais ?? [], filtros, agora), [locais, filtros, agora]);
  // O mesmo array alimenta lista e mapa. Sem posição (ainda buscando), fica na ordem de recentes.
  const visiveis = useMemo(
    () => (ordem === "perto" && posicao.ponto ? ordenarPorDistancia(filtrados, posicao.ponto) : filtrados),
    [filtrados, ordem, posicao.ponto],
  );

  // Se a localização falhar, "Mais perto" continua escolhido e a lista oferece digitar a cidade.
  const pedirCidade = ordem === "perto" && posicao.estado.tipo === "erro";

  const trocarOrdem = (o: Ordem) => {
    setOrdem(o);
    if (o === "perto" && !posicao.ponto && posicao.estado.tipo !== "buscando") void posicao.pedir();
  };

  // Só pede a localização sozinho quando a pessoa clicou em "Mapa". Reaberto pelo localStorage,
  // o pedido viria sem gesto dela, e um "Bloquear" por reflexo é difícil de desfazer.
  const [mapaPorClique, setMapaPorClique] = useState(false);
  const trocarVisao = (v: Visao) => {
    setVisao(v);
    if (v === "mapa") setMapaPorClique(true);
    try {
      localStorage.setItem(CHAVE_VISAO, v);
    } catch {
      // Sem localStorage, só não lembra a escolha.
    }
  };

  const atualizar = () => {
    setAgora(Date.now());
    return consultas.invalidateQueries({ queryKey: ["locais"] });
  };
  const abrirRelato = (local?: Local) => {
    const novo: Alvo = { modo: "novo", local };
    if (usuario) setAlvo(novo);
    else setLogin({ motivo: "Entre para cadastrar um local ou deixar um relato.", depois: novo });
  };

  const aoEntrar = (u: Usuario) => {
    definirUsuario(u);
    if (login?.depois) setAlvo(login.depois);
    setLogin(null);
    avisar(`Olá, ${u.nome.split(" ")[0]}!`);
  };

  /** Sessão vencida: pede o login de novo sem perder o formulário aberto. */
  const tratarSessao = (e: unknown) => {
    if (!(e instanceof ErroApi && e.status === 401)) return;
    definirUsuario(null);
    setLogin({ motivo: "Sua sessão terminou. Entre de novo para continuar." });
  };

  const executar = async (acao: () => Promise<{ message: string }>) => {
    try {
      avisar((await acao()).message);
    } catch (e) {
      avisar(textoErro(e));
      tratarSessao(e);
    }
    void atualizar();
  };

  const salvar = async (entrada: EntradaRelato) => {
    if (!alvo) return;
    try {
      const r =
        alvo.modo === "editar"
          ? await api.editar(admin, alvo.local.id, alvo.relato.id, entrada)
          : await api.relatar(entrada);
      setAlvo(null);
      avisar(r.message);
      void atualizar();
    } catch (e) {
      tratarSessao(e);
      throw e;
    }
  };

  const excluirRelato = (l: Local, r: Relato) => {
    if (window.confirm(`Excluir este relato de "${l.name}"?`)) void executar(() => api.excluirRelato(admin, l.id, r.id));
  };
  const excluirLocal = (l: Local) => {
    if (podeEditarLocal(l, !!admin) && window.confirm(`Excluir "${l.name}" e todos os relatos dele?`))
      void executar(() => api.excluirLocal(admin, l.id));
  };

  const exportar = () => {
    if (!locais?.length) return avisar("Nenhum estabelecimento cadastrado para exportar.");
    const url = URL.createObjectURL(new Blob([JSON.stringify(locais, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "valeonde-backup.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    avisar("Backup exportado!");
  };

  const importar = async (e: ChangeEvent<HTMLInputElement>) => {
    const campo = e.target;
    const arquivo = campo.files?.[0];
    if (!arquivo) return;
    let dados: unknown = null;
    try {
      dados = JSON.parse(await arquivo.text());
    } catch {
      // Tratado abaixo: qualquer coisa que não seja lista é recusada.
    }
    campo.value = "";
    if (!Array.isArray(dados)) return avisar("Este arquivo não é um backup válido.");
    await executar(async () => {
      const r = await api.importar(admin, dados);
      const partes = [`${r.added} importado(s)`];
      if (r.skipped) partes.push(`${r.skipped} já existia(m)`);
      if (r.invalid) partes.push(`${r.invalid} inválido(s)`);
      return { message: `${partes.join(", ")}.` };
    });
  };

  const alternarAdmin = () => {
    if (!admin) return setPedindoAdmin(true);
    acesso.sairAdmin();
    avisar("Modo administradora desligado.");
  };

  const sair = async () => {
    try {
      await acesso.sair();
      avisar("Você saiu da sua conta.");
    } catch (e) {
      avisar(textoErro(e));
    }
  };

  let conteudo: ReactNode = null;
  if (consulta.isPending) {
    conteudo = <p className="py-10 text-center text-sm text-slate-500">Carregando a lista…</p>;
  } else if (consulta.isError && !locais) {
    conteudo = (
      <Vazio icone="⚠️" titulo="Não foi possível carregar a lista.">
        <button type="button" onClick={() => void consulta.refetch()} className="botao botao-neutro mt-5">
          Tentar de novo
        </button>
      </Vazio>
    );
  } else if (locais?.length === 0) {
    conteudo = (
      <Vazio icone={<MapPin className="size-7" />} titulo="Sua lista ainda está vazia">
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Cadastre os restaurantes, mercados e padarias onde você já testou seu cartão.
        </p>
        <button type="button" onClick={() => abrirRelato()} className="botao botao-principal mt-6">
          <Plus className="size-4" /> Cadastrar primeiro estabelecimento
        </button>
      </Vazio>
    );
  } else if (locais && visiveis.length === 0) {
    conteudo = (
      <Vazio icone="🔍" titulo="Nenhum local encontrado com esses filtros">
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
          Limpe os filtros ou cadastre esse novo estabelecimento.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => setFiltros(FILTROS_VAZIOS)} className="botao botao-neutro">
            Limpar filtros
          </button>
          <button type="button" onClick={() => abrirRelato()} className="botao botao-principal">
            <Plus className="size-4" /> Cadastrar estabelecimento
          </button>
        </div>
      </Vazio>
    );
  } else if (locais) {
    conteudo = (
      <>
        <div className="mb-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-700" aria-live="polite">
                Estabelecimentos encontrados: <span className="text-marca">{visiveis.length}</span>
              </h2>
              <span className="text-xs text-slate-500">Compartilhado com os colegas</span>
            </div>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div>
                <span id="rotulo-visao" className="rotulo-segmento">Ver como</span>
                <div role="group" aria-labelledby="rotulo-visao" className="segmento">
                  <button type="button" aria-pressed={visao === "lista"} onClick={() => trocarVisao("lista")} className="segmento-opcao">
                    <List className="size-4" /> Lista
                  </button>
                  <button type="button" aria-pressed={visao === "mapa"} onClick={() => trocarVisao("mapa")} className="segmento-opcao">
                    <IconeMapa className="size-4" /> Mapa
                  </button>
                </div>
              </div>
              {/* No mapa a ordem não muda nada na tela; lá a localização tem o próprio botão. */}
              {visao === "lista" && (
                <div>
                  <span id="rotulo-ordem" className="rotulo-segmento">Ordenar por</span>
                  <div role="group" aria-labelledby="rotulo-ordem" className="segmento">
                    <button type="button" aria-pressed={ordem === "recentes"} onClick={() => trocarOrdem("recentes")} className="segmento-opcao">
                      <Clock className="size-4" /> Mais recentes
                    </button>
                    <button type="button" aria-pressed={ordem === "perto"} onClick={() => trocarOrdem("perto")} className="segmento-opcao">
                      <LocateFixed className={`size-4 ${ordem === "perto" && posicao.estado.tipo === "buscando" ? "animate-pulse" : ""}`} />
                      Mais perto
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          {visao === "lista" && (
            <p aria-live="polite" className="mt-2 text-xs text-slate-500">
              {ordem === "recentes"
                ? "Os relatos mais novos aparecem primeiro."
                : posicao.estado.tipo === "buscando"
                  ? "Procurando sua localização…"
                  : posicao.estado.tipo === "pronta"
                    ? posicao.estado.origem === "cidade"
                      ? `Do mais perto ao mais longe de ${posicao.estado.nome}. Locais sem ponto no mapa ficam no fim.`
                      : "Do mais perto ao mais longe de você. Locais sem ponto no mapa ficam no fim."
                    : null}
            </p>
          )}
        </div>
        {pedirCidade && visao === "lista" && posicao.estado.tipo === "erro" && (
          <div className="painel mb-4 animate-surgir p-4">
            <p className="mb-3 text-xs text-slate-600">{posicao.estado.mensagem}</p>
            <BuscaCidade aoEscolher={posicao.definirCidade} />
            <button type="button" onClick={() => setOrdem("recentes")} className="mt-1 text-xs font-semibold text-slate-500 hover:underline">
              Voltar para mais recentes
            </button>
          </div>
        )}
        {visao === "mapa" ? (
          <LimiteErro className="h-[65dvh] min-h-80 rounded-3xl">
            <Suspense
              fallback={
                <p className="painel grid h-[65dvh] min-h-80 place-items-center text-sm text-slate-500">Carregando o mapa…</p>
              }
            >
              <Mapa
                locais={visiveis}
                filtros={filtros}
                posicao={posicao}
                pedirAoAbrir={mapaPorClique}
                aoRelatar={abrirRelato}
                aoVerLista={() => trocarVisao("lista")}
              />
            </Suspense>
          </LimiteErro>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {visiveis.map((l) => (
              <CartaoLocal
                key={l.id}
                local={l}
                agora={agora}
                admin={!!admin}
                posicao={posicao.ponto}
                aoRelatar={abrirRelato}
                aoEditar={(local, relato) => setAlvo({ modo: "editar", local, relato })}
                aoExcluirRelato={excluirRelato}
                aoExcluirLocal={excluirLocal}
              />
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="bg-slate-900 px-4 py-2 text-xs text-slate-200 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1 font-medium">
          <span className="hidden sm:inline">Guia colaborativo independente • Sem vínculo oficial com operadoras.</span>
          <span className="sm:hidden">Guia independente, sem vínculo com operadoras.</span>
          {usuario ? (
            <span className="ml-auto flex min-w-0 items-center gap-3">
              <span title={usuario.email} className="max-w-40 truncate">
                {usuario.nome}
              </span>
              <button type="button" onClick={() => void sair()} className="flex items-center gap-1 py-1 font-semibold text-blue-300 hover:text-white">
                <LogOut className="size-3.5" /> Sair
              </button>
            </span>
          ) : (
            acesso.pronta && (
              <button type="button" onClick={() => setLogin({})} className="ml-auto py-1 font-semibold text-blue-300 hover:text-white">
                Entrar ou criar conta
              </button>
            )
          )}
        </div>
      </div>

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-4 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-blue-500 to-blue-600 text-white shadow-marca">
              <MapPin className="size-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl">
                  <Logo />
                </h1>
                <span className="hidden rounded-full border border-marca-borda bg-marca-suave px-2 py-0.5 text-[10px] font-bold tracking-wider text-marca-forte uppercase sm:inline">
                  Piloto
                </span>
              </div>
              <p className="text-xs font-medium text-slate-500 sm:text-sm">Descubra onde seu benefício realmente passa.</p>
            </div>
          </div>
          <button type="button" onClick={() => abrirRelato()} className="botao botao-principal shrink-0 sm:px-5">
            <Plus className="size-4" />
            <span>
              Cadastrar<span className="hidden sm:inline"> / Relatar</span>
            </span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <PainelFiltros filtros={filtros} aoMudar={setFiltros} />
        {filtros.operadora === "Flash" && (
          <div className="mb-6 flex animate-surgir gap-3 rounded-2xl border border-marca-borda bg-marca-suave p-4 text-xs leading-relaxed text-blue-800 sm:text-sm">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-blue-100">⚡</span>
            <p>
              <strong className="block text-blue-950">Como funciona o Flash</strong>
              Passa na função <strong>crédito à vista (Mastercard)</strong>, mas só aprova se o <strong>CNAE/MCC</strong> do
              estabelecimento corresponder ao seu saldo de refeição ou alimentação.
            </p>
          </div>
        )}
        {conteudo}
      </main>

      <footer className="mt-12 border-t border-slate-200 bg-white px-4 py-8 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
          <div>
            <Logo />
            <p className="mt-1 max-w-md text-xs text-slate-500">Guia colaborativo independente criado pela comunidade.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button type="button" onClick={exportar} className="botao botao-rodape">
              Exportar backup
            </button>
            {admin && (
              <label className="botao botao-rodape cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-blue-500">
                Importar backup
                <input type="file" accept=".json" onChange={(e) => void importar(e)} className="sr-only" />
              </label>
            )}
            {usuario && (
              <button type="button" onClick={alternarAdmin} className="botao botao-rodape">
                {admin ? "Sair do modo administradora" : "Modo administradora"}
              </button>
            )}
          </div>
        </div>
      </footer>

      {pedindoAdmin && (
        <JanelaAdmin
          aoFechar={() => setPedindoAdmin(false)}
          aoEnviar={async (codigo) => {
            try {
              const ok = await acesso.entrarAdmin(codigo);
              if (ok) {
                setPedindoAdmin(false);
                avisar("Modo administradora ligado: você pode alterar tudo.");
              }
              return ok;
            } catch (e) {
              tratarSessao(e);
              throw e;
            }
          }}
        />
      )}
      {alvo && (
        <FormularioRelato alvo={alvo} locais={locais ?? []} admin={!!admin} aoSalvar={salvar} aoFechar={() => setAlvo(null)} />
      )}
      {login && (
        <JanelaLogin
          motivo={login.motivo}
          googleClientId={acesso.googleClientId}
          aoEntrar={aoEntrar}
          aoFechar={() => setLogin(null)}
        />
      )}

      <div role="status" className="pointer-events-none fixed right-5 bottom-5 left-5 z-50 flex justify-end">
        {aviso && (
          <p className="flex animate-surgir items-center gap-2.5 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl sm:text-sm">
            <span className="size-2 shrink-0 rounded-full bg-blue-400" />
            {aviso}
          </p>
        )}
      </div>
    </div>
  );
}
