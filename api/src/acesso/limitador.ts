import { HttpException, HttpStatus } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { BancoService } from "../banco/banco.service.js";

/**
 * Conta ocorrências por chave dentro de uma janela de tempo. Fica no banco porque, na Vercel,
 * várias instâncias atendem ao mesmo tempo e nenhuma guarda memória. As chaves são gravadas embaralhadas.
 */
export class Limitador {
  constructor(
    private readonly banco: BancoService,
    private readonly nome: string,
    private readonly maximo: number,
    private readonly janelaMs: number,
  ) {}

  async exigirLivre(chave: string): Promise<void> {
    const atual = await this.banco.linha<{ total: number }>(
      "SELECT total FROM tentativas WHERE chave = ? AND expira_em > ?",
      [this.resumo(chave), Date.now()],
    );
    if ((atual?.total ?? 0) >= this.maximo)
      throw new HttpException("Muitas tentativas. Aguarde alguns minutos.", HttpStatus.TOO_MANY_REQUESTS);
  }

  async registrar(chave: string): Promise<void> {
    const agora = Date.now();
    await this.banco.executar("DELETE FROM tentativas WHERE expira_em <= ?", [agora]);
    await this.banco.executar(
      "INSERT INTO tentativas (chave, total, expira_em) VALUES (?, 1, ?) ON CONFLICT(chave) DO UPDATE SET total = total + 1",
      [this.resumo(chave), agora + this.janelaMs],
    );
  }

  private resumo(chave: string): string {
    return createHash("sha256").update(`${this.nome} ${chave}`).digest("hex");
  }
}
