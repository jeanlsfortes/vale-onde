import { ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from "@nestjs/common";
import type { InStatement, Transaction } from "@libsql/client";
import { randomUUID } from "node:crypto";
import { BancoService, type Executor } from "../banco/banco.service.js";
import { chaveNome, podeEditarLocal, type EntradaRelato, type Local, type Relato } from "./dominio.js";
import { esquemaLocalImportado, type LocalImportado } from "./esquemas.js";
import locaisIniciais from "./locais-iniciais.json" with { type: "json" };

/** Quem está pedindo: o usuário logado e se está no modo administradora. */
export interface Visitante {
  dono: string;
  admin: boolean;
}

interface LinhaLocal {
  id: string;
  nome: string;
  categoria: string;
  localizacao: string;
  dica: string;
  latitude: number | null;
  longitude: number | null;
  atualizado_em: number;
}
interface LinhaRelato {
  id: string;
  local_id: string;
  operadora: string;
  modalidade: string;
  pagamentos: string;
  resultado: string;
  contagem: number;
  dono: string | null;
}

@Injectable()
export class LocaisService implements OnModuleInit {
  constructor(private readonly banco: BancoService) {}

  onModuleInit() {
    return this.banco.preparar((tx) => this.importarEm(tx, locaisIniciais));
  }

  async listar(dono: string | null): Promise<Local[]> {
    const [locais, relatos] = await this.banco.lerJuntos([
      "SELECT * FROM locais ORDER BY atualizado_em DESC",
      "SELECT * FROM relatos ORDER BY ordem DESC",
    ]);
    const porLocal = Map.groupBy(relatos!.rows as unknown as LinhaRelato[], (r) => r.local_id);
    return (locais!.rows as unknown as LinhaLocal[]).map((l) => this.paraLocal(l, porLocal.get(l.id) ?? [], dono));
  }

  relatar(entrada: EntradaRelato, dono: string): Promise<{ message: string }> {
    return this.banco.transacao(async (tx) => {
      const agora = Date.now();
      const existente = await this.banco.linha<LinhaLocal>(
        "SELECT * FROM locais WHERE chave_nome = ?",
        [chaveNome(entrada.name)],
        tx,
      );
      if (!existente) {
        const id = randomUUID();
        await tx.batch([inserirLocal(id, entrada, agora), inserirRelato(id, { ...entrada, count: 1 }, dono)]);
        return { message: `"${entrada.name}" cadastrado com sucesso!` };
      }

      // Um relato novo não altera nome, categoria nem bairro: isso é papel da edição.
      // A dica e o ponto no mapa só entram se o local ainda não tiver.
      await this.banco.executar(
        "UPDATE locais SET atualizado_em = ?, dica = CASE WHEN dica = '' THEN ? ELSE dica END WHERE id = ?",
        [agora, entrada.tip, existente.id],
        tx,
      );
      if (existente.latitude === null && entrada.lat != null && entrada.lng != null)
        await this.banco.executar(
          "UPDATE locais SET latitude = ?, longitude = ? WHERE id = ?",
          [entrada.lat, entrada.lng, existente.id],
          tx,
        );
      const igual = await this.banco.linha<LinhaRelato>(
        "SELECT * FROM relatos WHERE local_id = ? AND operadora = ? AND modalidade = ? AND resultado = ? AND dono = ?",
        [existente.id, entrada.operator, entrada.modality, entrada.status, dono],
        tx,
      );
      if (igual) {
        const unidos = new Set([...(JSON.parse(igual.pagamentos) as string[]), ...entrada.payments]);
        await this.banco.executar(
          "UPDATE relatos SET contagem = contagem + 1, pagamentos = ? WHERE id = ?",
          [JSON.stringify([...unidos]), igual.id],
          tx,
        );
      } else {
        await tx.execute(inserirRelato(existente.id, { ...entrada, count: 1 }, dono));
      }
      return { message: `Relato adicionado ao card "${existente.nome}"!` };
    });
  }

  editarRelato(localId: string, relatoId: string, entrada: EntradaRelato, quem: Visitante): Promise<{ message: string }> {
    return this.banco.transacao(async (tx) => {
      const local = await this.buscar(localId, quem.dono, tx);
      this.exigirRelato(local, relatoId, quem, "Você só pode alterar o que você cadastrou.");

      await this.banco.executar(
        "UPDATE relatos SET operadora = ?, modalidade = ?, pagamentos = ?, resultado = ? WHERE id = ?",
        [entrada.operator, entrada.modality, JSON.stringify(entrada.payments), entrada.status, relatoId],
        tx,
      );
      await this.banco.executar("UPDATE locais SET atualizado_em = ? WHERE id = ?", [Date.now(), localId], tx);

      if (podeEditarLocal(local, quem.admin)) {
        const chave = chaveNome(entrada.name);
        // Sem lat/lng no corpo (site de antes do mapa), o ponto atual fica como está.
        const manterPonto = entrada.lat === undefined && entrada.lng === undefined;
        const lat = manterPonto ? local.lat : (entrada.lat ?? null);
        const lng = manterPonto ? local.lng : (entrada.lng ?? null);
        if (await this.banco.linha("SELECT 1 FROM locais WHERE chave_nome = ? AND id <> ?", [chave, localId], tx))
          throw new ConflictException("Já existe outro estabelecimento com esse nome.");
        await this.banco.executar(
          // Ponto nulo limpa a marcação no mapa.
          "UPDATE locais SET nome = ?, chave_nome = ?, categoria = ?, localizacao = ?, dica = ?, latitude = ?, longitude = ? WHERE id = ?",
          [entrada.name, chave, entrada.category, entrada.location, entrada.tip, lat, lng, localId],
          tx,
        );
      }
      return { message: "Relato atualizado!" };
    });
  }

  excluirRelato(localId: string, relatoId: string, quem: Visitante): Promise<{ message: string }> {
    return this.banco.transacao(async (tx) => {
      const local = await this.buscar(localId, quem.dono, tx);
      this.exigirRelato(local, relatoId, quem, "Você só pode excluir o que você cadastrou.");
      if (local.reports.length === 1) {
        await this.apagarLocal(localId, tx);
        return { message: `"${local.name}" excluído.` };
      }
      await this.banco.executar("DELETE FROM relatos WHERE id = ?", [relatoId], tx);
      return { message: "Relato excluído." };
    });
  }

  excluirLocal(localId: string, quem: Visitante): Promise<{ message: string }> {
    return this.banco.transacao(async (tx) => {
      const local = await this.buscar(localId, quem.dono, tx);
      if (!podeEditarLocal(local, quem.admin))
        throw new ForbiddenException("Só a administradora pode excluir este estabelecimento.");
      await this.apagarLocal(localId, tx);
      return { message: `"${local.name}" excluído.` };
    });
  }

  importar(itens: unknown[]) {
    return this.banco.transacao((tx) => this.importarEm(tx, itens));
  }

  /**
   * Itens inválidos são contados e ignorados, sem derrubar o resto do arquivo.
   * Grava tudo em um envio só, porque o Turso encerra transações que demoram.
   */
  private async importarEm(tx: Transaction, itens: unknown[]) {
    const total = { added: 0, skipped: 0, invalid: 0 };
    const nomes = await this.banco.linhas<{ chave_nome: string }>("SELECT chave_nome FROM locais", [], tx);
    const existentes = new Set(nomes.map((l) => l.chave_nome));
    const gravar: InStatement[] = [];

    for (const item of itens) {
      const lido = esquemaLocalImportado.safeParse(item);
      if (!lido.success) {
        total.invalid++;
        continue;
      }
      const chave = chaveNome(lido.data.name);
      if (existentes.has(chave)) {
        total.skipped++;
        continue;
      }
      existentes.add(chave);
      const id = randomUUID();
      gravar.push(inserirLocal(id, lido.data, lido.data.updatedAt ?? Date.now()));
      // A listagem mostra o relato mais novo primeiro, então insere de trás para a frente.
      for (const r of lido.data.reports.toReversed()) gravar.push(inserirRelato(id, r, null));
      total.added++;
    }
    if (gravar.length) await tx.batch(gravar);
    return total;
  }

  private async apagarLocal(id: string, tx: Transaction): Promise<void> {
    await this.banco.executar("DELETE FROM relatos WHERE local_id = ?", [id], tx);
    await this.banco.executar("DELETE FROM locais WHERE id = ?", [id], tx);
  }

  private async buscar(id: string, dono: string, em: Executor): Promise<Local> {
    const linha = await this.banco.linha<LinhaLocal>("SELECT * FROM locais WHERE id = ?", [id], em);
    if (!linha) throw new NotFoundException("Estabelecimento não encontrado.");
    const relatos = await this.banco.linhas<LinhaRelato>(
      "SELECT * FROM relatos WHERE local_id = ? ORDER BY ordem DESC",
      [id],
      em,
    );
    return this.paraLocal(linha, relatos, dono);
  }

  private exigirRelato(local: Local, relatoId: string, quem: Visitante, recusa: string): void {
    const relato = local.reports.find((r) => r.id === relatoId);
    if (!relato) throw new NotFoundException("Relato não encontrado.");
    if (!relato.mine && !quem.admin) throw new ForbiddenException(recusa);
  }

  /** O id do usuário nunca sai daqui: vira apenas `mine`. */
  private paraLocal(l: LinhaLocal, relatos: LinhaRelato[], dono: string | null): Local {
    return {
      id: l.id,
      name: l.nome,
      category: l.categoria as Local["category"],
      location: l.localizacao,
      tip: l.dica,
      lat: l.latitude ?? null,
      lng: l.longitude ?? null,
      updatedAt: l.atualizado_em,
      reports: relatos.map((r) => ({
        id: r.id,
        operator: r.operadora as Relato["operator"],
        modality: r.modalidade as Relato["modality"],
        payments: JSON.parse(r.pagamentos) as Relato["payments"],
        status: r.resultado as Relato["status"],
        count: r.contagem,
        mine: r.dono !== null && r.dono === dono,
      })),
    };
  }
}

function inserirLocal(
  id: string,
  l: Pick<EntradaRelato, "name" | "category" | "location" | "tip" | "lat" | "lng">,
  quando: number,
): InStatement {
  return {
    sql: "INSERT INTO locais (id, nome, chave_nome, categoria, localizacao, dica, latitude, longitude, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    args: [id, l.name, chaveNome(l.name), l.category, l.location, l.tip, l.lat ?? null, l.lng ?? null, Date.now(), quando],
  };
}

function inserirRelato(localId: string, r: LocalImportado["reports"][number], dono: string | null): InStatement {
  return {
    sql: "INSERT INTO relatos (id, local_id, operadora, modalidade, pagamentos, resultado, contagem, dono) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    args: [randomUUID(), localId, r.operator, r.modality, JSON.stringify(r.payments), r.status, r.count, dono],
  };
}
