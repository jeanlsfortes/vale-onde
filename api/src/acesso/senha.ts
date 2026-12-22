import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const TAMANHO = 64;
const derivar = (senha: string, sal: Buffer) =>
  new Promise<Buffer>((ok, erro) =>
    scrypt(senha.normalize("NFKC"), sal, TAMANHO, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (e, chave) =>
      e ? erro(e) : ok(chave),
    ),
  );

export async function gerarHash(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString("base64")}:${(await derivar(senha, sal)).toString("base64")}`;
}

/** Sem hash salvo, faz a mesma conta e recusa: o tempo de resposta não revela se a conta existe. */
export async function conferirSenha(senha: string, salvo: string | null | undefined): Promise<boolean> {
  const [sal, hash] = salvo?.split(":") ?? [];
  const chave = await derivar(senha, sal ? Buffer.from(sal, "base64") : Buffer.alloc(16));
  return !!hash && timingSafeEqual(chave, Buffer.from(hash, "base64"));
}
