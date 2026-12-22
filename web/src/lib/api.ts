import type { EntradaRelato, Local, Ponto, ResultadoEndereco } from "@dominio";

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
}
export interface Sessao {
  usuario: Usuario | null;
  googleClientId: string | null;
}

/** A sessão vai no cookie; só a senha de administradora precisa de cabeçalho. */
async function pedir<T>(metodo: string, caminho: string, corpo?: unknown, admin?: string | null): Promise<T> {
  const headers: Record<string, string> = {};
  if (corpo !== undefined) headers["content-type"] = "application/json";
  if (admin) headers["x-admin"] = encodeURIComponent(admin);

  let resposta: Response;
  try {
    resposta = await fetch(`/api${caminho}`, { method: metodo, headers, body: JSON.stringify(corpo) });
  } catch {
    throw new ErroApi(0, "Sem conexão com o servidor. Tente novamente.");
  }
  const dados: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const mensagem = (dados as { message?: unknown } | null)?.message;
    // 503 é usado pela busca de endereço com uma mensagem útil ("marque o ponto no mapa").
    const conhecida = (resposta.status < 500 || resposta.status === 503) && typeof mensagem === "string";
    throw new ErroApi(resposta.status, conhecida ? mensagem : "Não foi possível concluir. Tente novamente.");
  }
  return dados as T;
}

type Mensagem = { message: string };
type Entrada = { usuario: Usuario };
type Admin = string | null;

export const api = {
  sessao: () => pedir<Sessao>("GET", "/acesso/eu"),
  cadastrar: (d: { nome: string; email: string; senha: string }) => pedir<Entrada>("POST", "/acesso/cadastro", d),
  entrar: (d: { email: string; senha: string }) => pedir<Entrada>("POST", "/acesso/entrar", d),
  entrarComGoogle: (credencial: string) => pedir<Entrada>("POST", "/acesso/google", { credencial }),
  sair: () => pedir<{ ok: true }>("POST", "/acesso/sair"),
  conferirAdmin: (codigo: string) => pedir<{ ok: boolean }>("POST", "/acesso/admin", { codigo }),

  listar: () => pedir<Local[]>("GET", "/locais"),
  relatar: (e: EntradaRelato) => pedir<Mensagem>("POST", "/locais/relatos", e),
  editar: (admin: Admin, local: string, relato: string, e: EntradaRelato) =>
    pedir<Mensagem>("PUT", `/locais/${local}/relatos/${relato}`, e, admin),
  excluirRelato: (admin: Admin, local: string, relato: string) =>
    pedir<Mensagem>("DELETE", `/locais/${local}/relatos/${relato}`, undefined, admin),
  excluirLocal: (admin: Admin, local: string) => pedir<Mensagem>("DELETE", `/locais/${local}`, undefined, admin),
  importar: (admin: Admin, places: unknown[]) =>
    pedir<{ added: number; skipped: number; invalid: number }>("POST", "/locais/importar", { places }, admin),

  /**
   * `perto` só desempata resultados: o servidor prefere os mais próximos dele.
   * Vai com 2 casas (~1 km), a mesma precisão que o servidor usa, para a posição exata não chegar aos logs.
   */
  buscarEndereco: (q: string, perto?: Ponto | null) => {
    const busca = new URLSearchParams({ q });
    if (perto) busca.set("perto", `${perto.lat.toFixed(2)},${perto.lng.toFixed(2)}`);
    return pedir<{ resultados: ResultadoEndereco[] }>("GET", `/locais/endereco?${busca}`);
  },
};

export const textoErro = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "Não foi possível concluir. Tente novamente.";
