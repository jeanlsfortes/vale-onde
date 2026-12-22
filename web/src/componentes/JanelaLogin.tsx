import { X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, textoErro, type Usuario } from "../lib/api";
import { BotaoGoogle } from "./BotaoGoogle";
import { Janela } from "./Janela";
import { Logo } from "./Logo";

interface Props {
  motivo?: string;
  googleClientId: string | null;
  aoEntrar: (u: Usuario) => void;
  aoFechar: () => void;
}

export function JanelaLogin({ motivo, googleClientId, aoEntrar, aoFechar }: Props) {
  const [criando, setCriando] = useState(false);
  const [form, setForm] = useState({ nome: "", email: "", senha: "" });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const mudar = (parte: Partial<typeof form>) => setForm((f) => ({ ...f, ...parte }));

  const executar = async (acao: () => Promise<{ usuario: Usuario }>) => {
    if (enviando) return;
    setEnviando(true);
    setErro("");
    try {
      aoEntrar((await acao()).usuario);
    } catch (e) {
      setErro(textoErro(e));
      setEnviando(false);
    }
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (criando && form.nome.trim().length < 2) return setErro("Preencha seu nome.");
    void executar(() => (criando ? api.cadastrar(form) : api.entrar(form)));
  };

  return (
    <Janela titulo={criando ? "Criar conta" : "Entrar"} largura="max-w-md" aoFechar={aoFechar}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <span className="text-sm">
            <Logo />
          </span>
          <h2 className="text-2xl font-extrabold">{criando ? "Criar conta" : "Entrar"}</h2>
          {motivo && <p className="mt-1 text-sm text-slate-500">{motivo}</p>}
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

      <div className="mt-6">
        {googleClientId ? (
          <BotaoGoogle clientId={googleClientId} aoEntrar={(c) => void executar(() => api.entrarComGoogle(c))} />
        ) : (
          import.meta.env.DEV && (
            <p className="rounded-xl border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">
              O botão do Google aparece aqui depois que você preencher <code>GOOGLE_CLIENT_ID</code> no <code>.env</code>.
            </p>
          )
        )}
        {(googleClientId || import.meta.env.DEV) && (
          <div className="my-5 flex items-center gap-3 text-xs text-slate-500 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
            ou com e-mail
          </div>
        )}
      </div>

      <form onSubmit={enviar} className="space-y-3">
        {criando && (
          <label className="block">
            <span className="rotulo">Nome</span>
            <input
              required
              autoFocus
              maxLength={80}
              autoComplete="name"
              value={form.nome}
              onChange={(e) => mudar({ nome: e.target.value })}
              className="campo"
            />
          </label>
        )}
        <label className="block">
          <span className="rotulo">E-mail</span>
          <input
            required
            type="email"
            maxLength={254}
            autoComplete="email"
            value={form.email}
            onChange={(e) => mudar({ email: e.target.value })}
            className="campo"
          />
        </label>
        <label className="block">
          <span className="rotulo">Senha</span>
          <input
            required
            type="password"
            minLength={criando ? 8 : undefined}
            maxLength={128}
            autoComplete={criando ? "new-password" : "current-password"}
            value={form.senha}
            onChange={(e) => mudar({ senha: e.target.value })}
            className="campo"
          />
          {criando && <span className="mt-1 block text-xs text-slate-500">Pelo menos 8 caracteres.</span>}
        </label>
        {erro && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">
            {erro}
          </p>
        )}
        <button type="submit" disabled={enviando} className="botao botao-principal w-full py-3">
          {enviando ? "Aguarde..." : criando ? "Criar conta" : "Entrar"}
        </button>
      </form>

      <p className="mt-4 text-center text-xs text-slate-500">
        {criando ? "Já tem conta?" : "Ainda não tem conta?"}{" "}
        <button
          type="button"
          onClick={() => {
            setCriando(!criando);
            setErro("");
          }}
          className="font-semibold text-marca hover:text-marca-forte"
        >
          {criando ? "Entrar" : "Criar conta"}
        </button>
      </p>
    </Janela>
  );
}
