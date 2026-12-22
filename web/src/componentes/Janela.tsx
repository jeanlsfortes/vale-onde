import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  titulo: string;
  largura?: string;
  /** Sem isto, a janela não pode ser fechada (tela de acesso). */
  aoFechar?: () => void;
  children: ReactNode;
}

/** Usa <dialog> nativo: prende o foco, trata a tecla Esc e devolve o foco ao fechar. */
export function Janela({ titulo, largura = "max-w-lg", aoFechar, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const janela = ref.current!;
    janela.showModal();
    return () => janela.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={titulo}
      className={`janela ${largura}`}
      onCancel={(e) => {
        e.preventDefault();
        aoFechar?.();
      }}
      // O navegador ignora o preventDefault em um segundo Esc seguido.
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        aoFechar?.();
      }}
    >
      {children}
    </dialog>
  );
}
