import { useEffect, useRef, useState } from "react";

interface GoogleId {
  initialize(o: { client_id: string; callback: (r: { credential: string }) => void }): void;
  renderButton(onde: HTMLElement, o: Record<string, string | number>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const ENDERECO = "https://accounts.google.com/gsi/client";
let carregando: Promise<void> | undefined;

function carregarGoogle(): Promise<void> {
  carregando ??= new Promise<void>((ok, erro) => {
    const s = document.createElement("script");
    s.src = ENDERECO;
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => {
      s.remove();
      carregando = undefined;
      erro(new Error("Falha ao carregar o Google"));
    };
    document.head.append(s);
  });
  return carregando;
}

/** Botão oficial, desenhado pelo próprio Google. Devolve uma credencial que a API confere. */
export function BotaoGoogle({ clientId, aoEntrar }: { clientId: string; aoEntrar: (credencial: string) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const [falhou, setFalhou] = useState(false);
  const retorno = useRef(aoEntrar);
  useEffect(() => {
    retorno.current = aoEntrar;
  });

  useEffect(() => {
    let ativo = true;
    carregarGoogle()
      .then(() => {
        if (!ativo || !area.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (r) => ativo && retorno.current(r.credential),
        });
        area.current.replaceChildren();
        window.google.accounts.id.renderButton(area.current, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          locale: "pt-BR",
          width: Math.min(area.current.clientWidth, 400),
        });
      })
      .catch(() => ativo && setFalhou(true));
    return () => {
      ativo = false;
    };
  }, [clientId]);

  if (falhou)
    return (
      <p className="text-center text-xs text-slate-500">
        O botão do Google não carregou. Verifique sua conexão ou use e-mail e senha.
      </p>
    );
  return <div ref={area} className="flex min-h-11 justify-center" />;
}
