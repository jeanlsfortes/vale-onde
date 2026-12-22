import { Component, type ReactNode } from "react";

interface Props {
  /** Classes do quadro de erro, para ocupar o mesmo espaço do que falhou. */
  className?: string;
  children: ReactNode;
}

/**
 * Segura falhas de carregamento dos pedaços lazy (o mapa). Depois de um deploy novo,
 * uma aba antiga pede arquivos que não existem mais; sem isto, a página inteira some.
 */
export class LimiteErro extends Component<Props, { falhou: boolean }> {
  state = { falhou: false };

  static getDerivedStateFromError() {
    return { falhou: true };
  }

  render() {
    if (!this.state.falhou) return this.props.children;
    return (
      <div
        role="alert"
        className={`grid place-items-center rounded-xl bg-slate-100 p-4 text-center text-xs text-slate-600 ${this.props.className ?? ""}`}
      >
        <div>
          <p className="font-semibold">Não foi possível carregar o mapa.</p>
          <p className="mt-1">O site pode ter sido atualizado ou a conexão caiu.</p>
          <button type="button" onClick={() => window.location.reload()} className="botao botao-neutro mt-3">
            Recarregar a página
          </button>
        </div>
      </div>
    );
  }
}
