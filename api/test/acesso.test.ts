import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AcessoService } from "../src/acesso/acesso.service.js";
import { GoogleService, type ContaGoogle } from "../src/acesso/google.service.js";
import { BancoService } from "../src/banco/banco.service.js";

const ANA = { nome: "Ana", email: "ana@exemplo.com", senha: "senha-da-ana" };
let conta: ContaGoogle;
let pasta: string;
let banco: BancoService;
let a: AcessoService;

beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "valeonde-"));
  process.env.CAMINHO_BANCO = join(pasta, "teste.sqlite");
  conta = { sub: "g1", email: "Ana@exemplo.com", nome: "Ana G" };
  banco = new BancoService();
  await banco.preparar(async () => undefined);
  a = new AcessoService(banco, { verificar: async () => conta } as unknown as GoogleService);
});
afterEach(() => {
  banco.cliente.close();
  // No Windows o libsql segura o arquivo mesmo depois do close(); a pasta temporária fica para o sistema limpar.
  try {
    rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
  } catch {}
});
const totalUsuarios = async () => (await banco.linhas("SELECT * FROM usuarios")).length;

describe("senha", () => {
  it("cadastra, entra e nunca guarda a senha em texto", async () => {
    const u = await a.cadastrar(ANA, "ip");
    expect(await a.entrar(ANA.email, ANA.senha, "ip")).toEqual(u);
    expect(JSON.stringify(await banco.linhas("SELECT * FROM usuarios"))).not.toContain(ANA.senha);
    await expect(a.cadastrar(ANA, "ip")).rejects.toThrow("Já existe");
  });

  it("dá o mesmo erro para senha errada e conta inexistente, e limita tentativas", async () => {
    await a.cadastrar(ANA, "ip");
    await expect(a.entrar("nao@existe.com", "x", "ip")).rejects.toThrow("incorretos");
    for (let i = 0; i < 10; i++) await expect(a.entrar(ANA.email, "x", "ip")).rejects.toThrow("incorretos");
    await expect(a.entrar(ANA.email, ANA.senha, "ip")).rejects.toThrow("Muitas tentativas");
    await expect(a.entrar(ANA.email, ANA.senha, "outro")).resolves.toBeTruthy();
  });
});

describe("google", () => {
  it("cria o usuário no primeiro acesso e reconhece nos próximos", async () => {
    const u = await a.entrarComGoogle("t");
    expect(u).toMatchObject({ nome: "Ana G", email: "ana@exemplo.com" });
    conta.email = "novo@exemplo.com";
    expect((await a.entrarComGoogle("t")).id).toBe(u.id);
    expect(await totalUsuarios()).toBe(1);
    await expect(a.entrar("ana@exemplo.com", "", "ip")).rejects.toThrow("incorretos");
  });

  it("assume a conta de mesmo e-mail e derruba a senha e as sessões antigas", async () => {
    const u = await a.cadastrar(ANA, "ip");
    const antiga = await a.abrirSessao(u.id);
    expect((await a.entrarComGoogle("t")).id).toBe(u.id);
    expect(await a.usuarioDaSessao(antiga)).toBeNull();
    await expect(a.entrar(ANA.email, ANA.senha, "ip")).rejects.toThrow("incorretos");
    conta = { ...conta, sub: "g2" };
    await expect(a.entrarComGoogle("t")).rejects.toThrow("outra conta");
  });

  it("recusa credencial falsa e avisa quando falta configurar", async () => {
    const g = new GoogleService();
    delete process.env.GOOGLE_CLIENT_ID;
    await expect(g.verificar("x")).rejects.toThrow("não foi configurado");
    process.env.GOOGLE_CLIENT_ID = "id";
    await expect(g.verificar("x.y.z")).rejects.toThrow("confirmar sua conta");
    delete process.env.GOOGLE_CLIENT_ID;
  });
});

it("abre, reconhece, encerra e expira sessões", async () => {
  const u = await a.cadastrar(ANA, "ip");
  const t = await a.abrirSessao(u.id);
  expect(await a.usuarioDaSessao(t)).toEqual(u);
  await a.fecharSessao(t);
  expect(await a.usuarioDaSessao(t)).toBeNull();
  const t2 = await a.abrirSessao(u.id);
  await banco.executar("UPDATE sessoes SET expira_em = 1");
  expect(await a.usuarioDaSessao(t2)).toBeNull();
});
