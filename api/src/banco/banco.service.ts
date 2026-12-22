import { Injectable, OnApplicationShutdown } from "@nestjs/common";
import { createClient, type Client, type InStatement, type InValue, type Transaction } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Aceito tanto fora quanto dentro de uma transação. */
export type Executor = Pick<Client | Transaction, "execute">;

const VERSAO = "1";
const TABELAS = [
  `CREATE TABLE IF NOT EXISTS configuracao (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS usuarios (
     id         TEXT PRIMARY KEY,
     nome       TEXT NOT NULL,
     email      TEXT NOT NULL UNIQUE,
     senha_hash TEXT,
     google_sub TEXT UNIQUE,
     criado_em  INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS sessoes (
     token_hash TEXT PRIMARY KEY,
     usuario_id TEXT NOT NULL REFERENCES usuarios(id),
     expira_em  INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS sessoes_por_usuario ON sessoes(usuario_id)`,
  `CREATE TABLE IF NOT EXISTS locais (
     id            TEXT PRIMARY KEY,
     nome          TEXT NOT NULL,
     chave_nome    TEXT NOT NULL UNIQUE,
     categoria     TEXT NOT NULL,
     localizacao   TEXT NOT NULL,
     dica          TEXT NOT NULL DEFAULT '',
     latitude      REAL,
     longitude     REAL,
     criado_em     INTEGER NOT NULL,
     atualizado_em INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS relatos (
     ordem      INTEGER PRIMARY KEY AUTOINCREMENT,
     id         TEXT NOT NULL UNIQUE,
     local_id   TEXT NOT NULL REFERENCES locais(id),
     operadora  TEXT NOT NULL,
     modalidade TEXT NOT NULL,
     pagamentos TEXT NOT NULL,
     resultado  TEXT NOT NULL,
     contagem   INTEGER NOT NULL DEFAULT 1,
     dono       TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS relatos_por_local ON relatos(local_id)`,
  `CREATE TABLE IF NOT EXISTS tentativas (
     chave     TEXT PRIMARY KEY,
     total     INTEGER NOT NULL,
     expira_em INTEGER NOT NULL
   )`,
];

/** Colunas que entraram depois da versão 1. Bancos novos já nascem com elas pelo CREATE TABLE. */
const COLUNAS_NOVAS: { tabela: string; coluna: string; tipo: string }[] = [
  { tabela: "locais", coluna: "latitude", tipo: "REAL" },
  { tabela: "locais", coluna: "longitude", tipo: "REAL" },
];

/** Turso quando TURSO_DATABASE_URL existe; caso contrário, um arquivo SQLite local. */
@Injectable()
export class BancoService implements OnApplicationShutdown {
  readonly cliente: Client;
  private readonly local: boolean;
  private fila: Promise<unknown> = Promise.resolve();

  constructor() {
    const url = process.env.TURSO_DATABASE_URL?.trim();
    this.local = !url;
    if (url) {
      this.cliente = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() });
    } else {
      if (process.env.VERCEL) throw new Error("Defina TURSO_DATABASE_URL e TURSO_AUTH_TOKEN no painel da Vercel.");
      const arquivo = resolve(process.env.CAMINHO_BANCO || resolve(import.meta.dirname, "../../dados/valeonde.sqlite"));
      mkdirSync(resolve(arquivo, ".."), { recursive: true });
      this.cliente = createClient({ url: pathToFileURL(arquivo).href });
    }
  }

  /** Cria as tabelas e os dados iniciais uma única vez, mesmo com duas instâncias subindo juntas. */
  async preparar(semear: (tx: Transaction) => Promise<unknown>): Promise<void> {
    if (await this.pronto()) return this.migrar();
    await this.cliente.batch(TABELAS, "write");
    await this.migrar();
    await this.transacao(async (tx) => {
      const marca = await tx.execute({
        sql: "INSERT INTO configuracao (chave, valor) VALUES ('versao', ?) ON CONFLICT DO NOTHING",
        args: [VERSAO],
      });
      if (marca.rowsAffected === 1) await semear(tx);
    });
  }

  /**
   * Acrescenta as colunas que faltam em bancos antigos (inclusive o Turso de produção).
   * Roda a cada subida: quando nada falta, custa uma consulta por tabela.
   */
  private async migrar(): Promise<void> {
    for (const tabela of new Set(COLUNAS_NOVAS.map((c) => c.tabela))) {
      const existentes = new Set((await this.cliente.execute(`SELECT * FROM ${tabela} LIMIT 0`)).columns);
      for (const c of COLUNAS_NOVAS.filter((c) => c.tabela === tabela && !existentes.has(c.coluna))) {
        try {
          await this.cliente.execute(`ALTER TABLE ${c.tabela} ADD COLUMN ${c.coluna} ${c.tipo}`);
        } catch (e) {
          // Outra instância subindo ao mesmo tempo pode ter criado a coluna primeiro.
          if (!(e instanceof Error && e.message.includes("duplicate column"))) throw e;
        }
      }
    }
  }

  private async pronto(): Promise<boolean> {
    try {
      const r = await this.cliente.execute("SELECT 1 FROM configuracao WHERE chave = 'versao'");
      return r.rows.length > 0;
    } catch (e) {
      if (e instanceof Error && e.message.includes("no such table")) return false;
      throw e;
    }
  }

  async linhas<T>(sql: string, args: InValue[] = [], em: Executor = this.cliente): Promise<T[]> {
    return (await em.execute({ sql, args })).rows as unknown as T[];
  }

  async linha<T>(sql: string, args: InValue[] = [], em: Executor = this.cliente): Promise<T | undefined> {
    return (await this.linhas<T>(sql, args, em))[0];
  }

  /** Devolve quantas linhas mudaram. */
  async executar(sql: string, args: InValue[] = [], em: Executor = this.cliente): Promise<number> {
    return (await em.execute({ sql, args })).rowsAffected;
  }

  lerJuntos(consultas: InStatement[]) {
    return this.cliente.batch(consultas, "read");
  }

  /** O arquivo local aceita um escritor por vez, então as transações esperam na fila. O Turso cuida disso sozinho. */
  transacao<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    const rodar = async () => {
      const tx = await this.cliente.transaction("write");
      try {
        const r = await fn(tx);
        await tx.commit();
        return r;
      } finally {
        tx.close(); // Sem commit, desfaz tudo.
      }
    };
    if (!this.local) return rodar();
    const vez = this.fila.then(rodar);
    this.fila = vez.catch(() => undefined);
    return vez;
  }

  onApplicationShutdown() {
    this.cliente.close();
  }
}
