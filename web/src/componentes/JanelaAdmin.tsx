import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { textoErro } from "../lib/api";
import { Janela } from "./Janela";

interface Props {
  aoEnviar: (codigo: string) => Promise<boolean>;
  aoFechar: () => void;
}

export function JanelaAdmin({ aoEnviar, aoFechar }: Props) {
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!codigo.trim() || enviando) return;
    setEnviando(true);
    setErro("");
    try {
      if (await aoEnviar(codigo.trim())) return;
      setErro("Senha de administradora inválida.");
    } catch (e) {
      setErro(textoErro(e));
    }
    setEnviando(false);
  };

  return (
    <Janela titulo="Modo administradora" largura="max-w-md" aoFechar={aoFechar}>
      <div className="text-center">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-linear-to-br from-blue-500 to-blue-600 text-white shadow-marca">
          <Lock className="size-7" />
        </div>
        <h2 className="text-2xl font-extrabold">Modo administradora</h2>
        <p className="mt-1.5 text-sm text-slate-500">Permite editar e excluir qualquer relato ou local e importar backup.</p>
      </div>
      <form onSubmit={enviar} className="mt-6 space-y-3">
        <label className="block">
          <span className="rotulo">Senha da administradora</span>
          <input
            type="password"
            autoComplete="off"
            autoFocus
            maxLength={100}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            className="campo py-3 text-center"
          />
        </label>
        {erro && (
          <p role="alert" className="text-center text-xs font-semibold text-red-600">
            {erro}
          </p>
        )}
        <button type="submit" disabled={enviando} className="botao botao-principal w-full py-3">
          {enviando ? "Verificando..." : "Ativar"}
        </button>
        <button type="button" onClick={aoFechar} className="botao w-full text-slate-600 hover:bg-slate-100">
          Cancelar
        </button>
      </form>
    </Janela>
  );
}
