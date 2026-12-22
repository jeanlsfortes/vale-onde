import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BancoService } from "../src/banco/banco.service.js";
import {
  distanciaKm, FILTROS_VAZIOS, filtrarLocais, ordenarPorDistancia, type EntradaRelato, type Local,
} from "../src/locais/dominio.js";
import { EnderecoService, lerPerto, lerResultados, urlBusca } from "../src/locais/endereco.service.js";
import { esquemaEntrada } from "../src/locais/esquemas.js";
import { LocaisService } from "../src/locais/locais.service.js";

const ANA = "11111111-1111-4111-8111-111111111111";
const BETO = "22222222-2222-4222-8222-222222222222";
const entrada = (mais: Partial<EntradaRelato> = {}): EntradaRelato => ({
  name: "Padaria Sol", category: "Padaria", location: "Baú", tip: "",
  operator: "Pluxee", modality: "Refeição", payments: ["Cartão Físico"], status: "accepted", ...mais,
});

let pasta: string;
let banco: BancoService;
let s: LocaisService;
beforeEach(async () => {
  pasta = mkdtempSync(join(tmpdir(), "valeonde-"));
  process.env.CAMINHO_BANCO = join(pasta, "teste.sqlite");
  banco = new BancoService();
  await banco.preparar(async () => undefined);
  s = new LocaisService(banco);
});
afterEach(() => {
  banco.cliente.close();
  // No Windows o libsql segura o arquivo mesmo depois do close(); a pasta temporária fica para o sistema limpar.
  try {
    rmSync(pasta, { recursive: true, force: true, maxRetries: 5 });
  } catch {}
});
const unico = async (dono = ANA) => (await s.listar(dono))[0]!;

describe("relatar", () => {
  it("agrupa pelo nome sem deixar um colega alterar os dados do local", async () => {
    await s.relatar(entrada({ tip: "Caixa 1" }), ANA);
    await s.relatar(entrada({ name: " padaria SOL ", category: "Mercado", location: "Outro", tip: "Trocada" }), BETO);
    expect(await s.listar(ANA)).toHaveLength(1);
    expect(await unico()).toMatchObject({ name: "Padaria Sol", category: "Padaria", location: "Baú", tip: "Caixa 1" });
    expect((await unico()).reports.map((r) => r.mine)).toEqual([false, true]);
  });

  it("soma relatos iguais da mesma pessoa e une os pagamentos", async () => {
    await s.relatar(entrada(), ANA);
    await s.relatar(entrada({ payments: ["Voucher"] }), ANA);
    expect((await unico()).reports).toMatchObject([{ count: 2, payments: ["Cartão Físico", "Voucher"] }]);
  });
});

describe("permissões", () => {
  it("impede alterar relato alheio, mas libera a administradora", async () => {
    await s.relatar(entrada(), ANA);
    const { id, reports } = await unico();
    const r = reports[0]!.id;
    await expect(s.editarRelato(id, r, entrada(), { dono: BETO, admin: false })).rejects.toThrow("só pode alterar");
    await expect(s.excluirRelato(id, r, { dono: BETO, admin: false })).rejects.toThrow("só pode excluir");
    await expect(s.excluirLocal(id, { dono: BETO, admin: false })).rejects.toThrow("administradora");
    await s.editarRelato(id, r, entrada({ location: "Centro" }), { dono: BETO, admin: true });
    expect((await unico()).location).toBe("Centro");
  });

  it("não muda os dados do local quando há relatos de outros", async () => {
    await s.relatar(entrada(), ANA);
    await s.relatar(entrada(), BETO);
    const meu = (await unico()).reports.find((r) => r.mine)!;
    await s.editarRelato((await unico()).id, meu.id, entrada({ location: "Centro", status: "rejected" }), { dono: ANA, admin: false });
    expect((await unico()).location).toBe("Baú");
    expect((await unico()).reports.find((r) => r.mine)!.status).toBe("rejected");
  });

  it("desfaz tudo quando o novo nome já existe", async () => {
    await s.relatar(entrada({ name: "Outro" }), ANA);
    await s.relatar(entrada(), ANA);
    const l = (await s.listar(ANA)).find((x) => x.name === "Padaria Sol")!;
    await expect(
      s.editarRelato(l.id, l.reports[0]!.id, entrada({ name: "OUTRO", status: "rejected" }), { dono: ANA, admin: false }),
    ).rejects.toThrow("Já existe");
    expect((await s.listar(ANA)).find((x) => x.id === l.id)!.reports[0]!.status).toBe("accepted");
  });

  it("apaga o local junto com o último relato", async () => {
    await s.relatar(entrada(), ANA);
    await s.excluirRelato((await unico()).id, (await unico()).reports[0]!.id, { dono: ANA, admin: false });
    expect(await s.listar(ANA)).toEqual([]);
  });
});

it("importa os válidos e conta repetidos e inválidos", async () => {
  const { operator, modality, payments, status, ...local } = entrada();
  const item = { ...local, reports: [{ operator, modality, payments, status, count: 3, mine: true }] };
  expect(await s.importar([item, item, { name: "quebrado" }])).toEqual({ added: 1, skipped: 1, invalid: 1 });
  expect((await unico()).reports[0]).toMatchObject({ count: 3, mine: false });
});

it("busca sem acento e exige filtros no mesmo relato", async () => {
  await s.relatar(entrada({ operator: "Pluxee", modality: "Refeição" }), ANA);
  await s.relatar(entrada({ operator: "Alelo", modality: "Alimentação" }), ANA);
  const achar = async (f: object) => filtrarLocais((await s.listar(ANA)), { ...FILTROS_VAZIOS, ...f }, Date.now()).length;
  expect(await achar({ busca: "bau" })).toBe(1);
  expect(await achar({ operadora: "Alelo", modalidade: "Alimentação" })).toBe(1);
  expect(await achar({ operadora: "Alelo", modalidade: "Refeição" })).toBe(0);
});

it("aguenta relatos simultâneos sem perder nenhum", async () => {
  await Promise.all(Array.from({ length: 20 }, () => s.relatar(entrada(), ANA)));
  expect((await unico()).reports).toMatchObject([{ count: 20 }]);
});

it("não duplica os locais iniciais quando duas instâncias sobem juntas", async () => {
  process.env.CAMINHO_BANCO = join(pasta, "novo.sqlite");
  const outro = new BancoService();
  const a = new LocaisService(outro);
  await Promise.all([a.onModuleInit(), a.onModuleInit()]);
  await a.onModuleInit();
  expect(await a.listar(null)).toHaveLength(8);
  expect((await a.listar(null))[0]!.name).toBe("Browns Doceria");
  outro.cliente.close();
});

it("filtro de cartão ignora relatos de recusa", async () => {
  await s.relatar(entrada({ name: "Recusa", operator: "Pluxee", status: "rejected" }), ANA);
  await s.relatar(entrada({ name: "Recusa", operator: "Alelo", status: "accepted" }), ANA);
  await s.relatar(entrada({ name: "Aceita", operator: "Pluxee", status: "accepted" }), ANA);
  const lista = await s.listar(ANA);
  const achar = (f: object) => filtrarLocais(lista, { ...FILTROS_VAZIOS, ...f }, Date.now()).map((l) => l.name);
  expect(achar({ operadora: "Pluxee" })).toEqual(["Aceita"]);
  expect(achar({ operadora: "Alelo" })).toEqual(["Recusa"]);
});

describe("ponto no mapa", () => {
  const ponto = { lat: -23.55, lng: -46.63 };
  const outro = { lat: -22.9, lng: -43.2 };

  it("grava as coordenadas no cadastro e devolve nulas quando não há", async () => {
    await s.relatar(entrada({ ...ponto }), ANA);
    await s.relatar(entrada({ name: "Sem ponto" }), ANA);
    const locais = await s.listar(ANA);
    expect(locais.find((l) => l.name === "Padaria Sol")).toMatchObject(ponto);
    expect(locais.find((l) => l.name === "Sem ponto")).toMatchObject({ lat: null, lng: null });
  });

  it("relato preenche o ponto que falta, mas não troca o que já existe", async () => {
    await s.relatar(entrada(), ANA);
    await s.relatar(entrada({ ...ponto }), BETO);
    expect(await unico()).toMatchObject(ponto);
    await s.relatar(entrada({ ...outro }), BETO);
    expect(await unico()).toMatchObject(ponto);
  });

  it("edição grava e limpa o ponto", async () => {
    await s.relatar(entrada(), ANA);
    const { id, reports } = await unico();
    await s.editarRelato(id, reports[0]!.id, entrada({ ...ponto }), { dono: ANA, admin: false });
    expect(await unico()).toMatchObject(ponto);
    await s.editarRelato(id, reports[0]!.id, entrada({ lat: null, lng: null }), { dono: ANA, admin: false });
    expect(await unico()).toMatchObject({ lat: null, lng: null });
  });

  it("edição sem lat/lng no corpo (site antigo) mantém o ponto", async () => {
    await s.relatar(entrada({ ...ponto }), ANA);
    const { id, reports } = await unico();
    const semPonto = esquemaEntrada.parse({ ...entrada(), status: "rejected" });
    expect(semPonto.lat).toBeUndefined();
    await s.editarRelato(id, reports[0]!.id, semPonto, { dono: ANA, admin: false });
    expect(await unico()).toMatchObject(ponto);
  });

  it("importa backups com e sem coordenadas", async () => {
    const { operator, modality, payments, status, ...local } = entrada();
    const reports = [{ operator, modality, payments, status }];
    expect(await s.importar([{ ...local, ...ponto, reports }, { ...local, name: "Antigo", reports }])).toEqual({
      added: 2, skipped: 0, invalid: 0,
    });
    const locais = await s.listar(ANA);
    expect(locais.find((l) => l.name === "Padaria Sol")).toMatchObject(ponto);
    expect(locais.find((l) => l.name === "Antigo")).toMatchObject({ lat: null, lng: null });
    // Só uma das coordenadas: inválido.
    expect(await s.importar([{ ...local, name: "Meio", lat: 1, reports }])).toMatchObject({ invalid: 1 });
  });

  it("recusa entrada só com latitude", () => {
    expect(esquemaEntrada.safeParse({ ...entrada(), lat: -23.5 }).success).toBe(false);
    expect(esquemaEntrada.safeParse({ ...entrada(), ...ponto }).success).toBe(true);
    expect(esquemaEntrada.safeParse(entrada()).success).toBe(true);
  });

  it("calcula a distância entre dois pontos", () => {
    // Praça da Sé (SP) até a Cinelândia (RJ): cerca de 360 km em linha reta.
    expect(distanciaKm({ lat: -23.5503, lng: -46.6339 }, { lat: -22.9111, lng: -43.1758 })).toBeCloseTo(360, -1);
    expect(distanciaKm(ponto, ponto)).toBe(0);
  });

  it("ordena por distância e deixa os sem ponto no fim, na ordem original", () => {
    const local = (name: string, p: { lat: number; lng: number } | null): Local => ({
      id: name, name, category: "Padaria", location: "", tip: "", lat: p?.lat ?? null, lng: p?.lng ?? null,
      updatedAt: 0, reports: [],
    });
    const lista = [
      local("Sem 1", null), local("Rio", outro), local("Sem 2", null), local("Longe", { lat: 0, lng: 0 }), local("Aqui", ponto),
    ];
    expect(ordenarPorDistancia(lista, ponto).map((l) => l.name)).toEqual(["Aqui", "Rio", "Longe", "Sem 1", "Sem 2"]);
    expect(lista[0]!.name).toBe("Sem 1");
  });

  it("exporta e reimporta o backup com as coordenadas", async () => {
    await s.relatar(entrada({ ...ponto, tip: "Caixa 1" }), ANA);
    await s.relatar(entrada({ name: "Sem ponto", status: "rejected" }), BETO);
    // O mesmo que o botão "Exportar backup" faz com a lista.
    const backup: unknown[] = JSON.parse(JSON.stringify(await s.listar(ANA)));

    process.env.CAMINHO_BANCO = join(pasta, "restaurado.sqlite");
    const outroBanco = new BancoService();
    await outroBanco.preparar(async () => undefined);
    const restaurado = new LocaisService(outroBanco);
    expect(await restaurado.importar(backup)).toEqual({ added: 2, skipped: 0, invalid: 0 });
    const locais = await restaurado.listar(null);
    expect(locais.find((l) => l.name === "Padaria Sol")).toMatchObject({ ...ponto, tip: "Caixa 1" });
    expect(locais.find((l) => l.name === "Sem ponto")).toMatchObject({ lat: null, lng: null });
    outroBanco.cliente.close();
  });
});

it("migração acrescenta as colunas a um banco no formato antigo", async () => {
  const arquivo = join(pasta, "antigo.sqlite");
  const antigo = createClient({ url: pathToFileURL(arquivo).href });
  await antigo.batch([
    "CREATE TABLE configuracao (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)",
    "INSERT INTO configuracao VALUES ('versao', '1')",
    `CREATE TABLE locais (id TEXT PRIMARY KEY, nome TEXT NOT NULL, chave_nome TEXT NOT NULL UNIQUE,
       categoria TEXT NOT NULL, localizacao TEXT NOT NULL, dica TEXT NOT NULL DEFAULT '',
       criado_em INTEGER NOT NULL, atualizado_em INTEGER NOT NULL)`,
    `CREATE TABLE relatos (ordem INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, local_id TEXT NOT NULL,
       operadora TEXT NOT NULL, modalidade TEXT NOT NULL, pagamentos TEXT NOT NULL, resultado TEXT NOT NULL,
       contagem INTEGER NOT NULL DEFAULT 1, dono TEXT)`,
    "INSERT INTO locais VALUES ('l1', 'Velho', 'velho', 'Padaria', 'Baú', '', 1, 1)",
    `INSERT INTO relatos (id, local_id, operadora, modalidade, pagamentos, resultado) VALUES ('r1', 'l1', 'Pluxee', 'Refeição', '[]', 'accepted')`,
  ], "write");
  antigo.close();

  process.env.CAMINHO_BANCO = arquivo;
  const migrado = new BancoService();
  // Duas subidas juntas e mais uma depois: nenhuma pode falhar com coluna duplicada.
  await Promise.all([migrado.preparar(async () => undefined), migrado.preparar(async () => undefined)]);
  await migrado.preparar(async () => undefined);
  const m = new LocaisService(migrado);
  expect(await m.listar(null)).toMatchObject([{ name: "Velho", lat: null, lng: null }]);
  await m.relatar(entrada({ name: "Velho", lat: -23.5, lng: -46.6 }), ANA);
  expect((await m.listar(null))[0]).toMatchObject({ lat: -23.5, lng: -46.6 });
  migrado.cliente.close();
});

describe("busca de endereço", () => {
  it("monta a consulta ao Nominatim", () => {
    const url = urlBusca("https://nominatim.openstreetmap.org", "Rua Augusta, 100", { lat: -23.55, lng: -46.63 });
    expect(url.origin + url.pathname).toBe("https://nominatim.openstreetmap.org/search");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "Rua Augusta, 100", format: "jsonv2", countrycodes: "br", limit: "5", addressdetails: "0",
      "accept-language": "pt-BR", viewbox: "-47.13,-23.05,-46.13,-24.05", bounded: "0",
    });
    const semPerto = urlBusca("http://localhost:8080/nominatim/", "Centro");
    expect(semPerto.href).toMatch(/^http:\/\/localhost:8080\/nominatim\/search\?/);
    expect(semPerto.searchParams.has("viewbox")).toBe(false);
  });

  it("converte a resposta e descarta itens quebrados", () => {
    expect(
      lerResultados([
        { display_name: "Rua Augusta, São Paulo", lat: "-23.5534", lon: "-46.6546", place_id: 1 },
        { display_name: "Sem coordenada", lat: "x", lon: "1" },
        { lat: "1", lon: "1" },
      ]),
    ).toEqual([{ nome: "Rua Augusta, São Paulo", lat: -23.5534, lng: -46.6546 }]);
    expect(() => lerResultados({ error: "x" })).toThrow();
  });

  it("arredonda o ponto de referência", () => {
    expect(lerPerto("-23.55678,-46.63321")).toEqual({ lat: -23.56, lng: -46.63 });
    expect(lerPerto(undefined)).toBeUndefined();
  });
});

describe("busca de endereço", () => {
  const respostaNominatim = () =>
    new Response(JSON.stringify([{ display_name: "Cuiabá, MT", lat: "-15.6", lon: "-56.1" }]), { status: 200 });
  afterEach(() => vi.unstubAllGlobals());

  it("espaça as consultas em 1 s pela vez gravada no banco, mesmo entre instâncias", async () => {
    const horas: number[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => (horas.push(Date.now()), respostaNominatim())));
    // Duas instâncias do serviço dividindo o mesmo banco, como na Vercel.
    const a = new EnderecoService(banco);
    const b = new EnderecoService(banco);
    await Promise.all([a.buscar("rua um", undefined, { usuario: ANA, ip: "1" }), b.buscar("rua dois", undefined, { usuario: BETO, ip: "2" })]);
    expect(horas).toHaveLength(2);
    expect(Math.abs(horas[1]! - horas[0]!)).toBeGreaterThanOrEqual(950);
  });

  it("recusa na hora quando a fila enche, em vez de prender a requisição", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaNominatim()));
    const e = new EnderecoService(banco);
    const buscas = Array.from({ length: 8 }, (_, i) => e.buscar(`rua ${i}`, undefined, { usuario: ANA, ip: "1" }));
    const resultados = await Promise.allSettled(buscas);
    const recusas = resultados.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason));
    expect(recusas.length).toBeGreaterThan(0);
    expect(recusas.every((m) => m.includes("Muitas buscas"))).toBe(true);
  }, 15_000);

  it("sem login, limita por IP", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respostaNominatim()));
    const e = new EnderecoService(banco);
    // Mesma consulta: depois da primeira vem do cache, então o teste não espera a vez.
    for (let i = 0; i < 15; i++) await e.buscar("cuiaba", undefined, { usuario: null, ip: "9.9.9.9" });
    await expect(e.buscar("cuiaba", undefined, { usuario: null, ip: "9.9.9.9" })).rejects.toThrow("Muitas tentativas");
    await expect(e.buscar("cuiaba", undefined, { usuario: null, ip: "8.8.8.8" })).resolves.toMatchObject({ resultados: [{ nome: "Cuiabá, MT" }] });
  });
});
