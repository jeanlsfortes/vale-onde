import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { BancoService, type Executor } from "../banco/banco.service.js";
import { GoogleService } from "./google.service.js";
import { Limitador } from "./limitador.js";
import { conferirSenha, gerarHash } from "./senha.js";

export const DURACAO_SESSAO_MS = 30 * 24 * 60 * 60 * 1000;
const DEZ_MINUTOS = 10 * 60_000;

export interface Usuario {
  id: string;
  nome: string;
  email: string;
}
interface LinhaUsuario extends Usuario {
  senha_hash: string | null;
  google_sub: string | null;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest();

@Injectable()
export class AcessoService {
  // O limite por IP é folgado porque colegas do mesmo escritório costumam dividir o endereço.
  private readonly errosPorConta: Limitador;
  private readonly errosPorIp: Limitador;
  private readonly errosAdmin: Limitador;
  private readonly cadastrosPorIp: Limitador;

  constructor(
    private readonly banco: BancoService,
    private readonly google: GoogleService,
  ) {
    this.errosPorConta = new Limitador(banco, "conta", 10, DEZ_MINUTOS);
    this.errosPorIp = new Limitador(banco, "ip", 50, DEZ_MINUTOS);
    this.errosAdmin = new Limitador(banco, "admin", 10, DEZ_MINUTOS);
    this.cadastrosPorIp = new Limitador(banco, "cadastro", 30, 60 * 60_000);
  }

  async cadastrar(dados: { nome: string; email: string; senha: string }, ip: string): Promise<Usuario> {
    await this.cadastrosPorIp.exigirLivre(ip);
    await this.cadastrosPorIp.registrar(ip);
    const usuario = await this.criar(dados.nome, dados.email, await gerarHash(dados.senha), null);
    if (!usuario) throw new ConflictException("Já existe uma conta com este e-mail. Entre nela.");
    return usuario;
  }

  async entrar(email: string, senha: string, ip: string): Promise<Usuario> {
    const conta = `${ip} ${email}`;
    await Promise.all([this.errosPorConta.exigirLivre(conta), this.errosPorIp.exigirLivre(ip)]);
    const usuario = await this.porEmail(email);
    // Confere mesmo sem usuário, para o tempo de resposta não revelar se a conta existe.
    if ((await conferirSenha(senha, usuario?.senha_hash)) && usuario) return this.publico(usuario);
    await this.errosPorConta.registrar(conta);
    await this.errosPorIp.registrar(ip);
    throw new UnauthorizedException("E-mail ou senha incorretos. Se você usa o Google, entre pelo botão dele.");
  }

  /** Entra com o Google e cria o usuário na primeira vez. */
  async entrarComGoogle(credencial: string): Promise<Usuario> {
    const conta = await this.google.verificar(credencial);
    const email = conta.email.toLowerCase();
    const nome = conta.nome.slice(0, 80);
    const vinculado = await this.porGoogle(conta.sub);
    if (vinculado) return this.publico(vinculado);

    return this.banco.transacao(async (tx) => {
      // Repete a busca: outro pedido pode ter criado a conta neste instante.
      const recente = await this.porGoogle(conta.sub, tx);
      if (recente) return this.publico(recente);
      const existente = await this.porEmail(email, tx);
      if (!existente) return (await this.criar(nome, email, null, conta.sub, tx))!;
      if (existente.google_sub) throw new ConflictException("Este e-mail já está ligado a outra conta do Google.");

      // O cadastro por senha não confirma o e-mail, então a conta pode ter sido criada por outra pessoa.
      // O Google confirma: a conta passa a ser só dele, e a senha e as sessões antigas deixam de valer.
      await this.banco.executar(
        "UPDATE usuarios SET google_sub = ?, nome = ?, senha_hash = NULL WHERE id = ?",
        [conta.sub, nome, existente.id],
        tx,
      );
      await this.banco.executar("DELETE FROM sessoes WHERE usuario_id = ?", [existente.id], tx);
      return this.publico({ ...existente, nome });
    });
  }

  /** O banco guarda só o resumo do código da sessão. */
  async abrirSessao(usuarioId: string): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const agora = Date.now();
    await this.banco.executar("DELETE FROM sessoes WHERE expira_em <= ?", [agora]);
    await this.banco.executar("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)", [
      sha256(token).toString("hex"),
      usuarioId,
      agora + DURACAO_SESSAO_MS,
    ]);
    return token;
  }

  async usuarioDaSessao(token: string | undefined): Promise<Usuario | null> {
    if (!token) return null;
    const linha = await this.banco.linha<LinhaUsuario>(
      "SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ? AND s.expira_em > ?",
      [sha256(token).toString("hex"), Date.now()],
    );
    return linha ? this.publico(linha) : null;
  }

  async fecharSessao(token: string | undefined): Promise<void> {
    if (token) await this.banco.executar("DELETE FROM sessoes WHERE token_hash = ?", [sha256(token).toString("hex")]);
  }

  async adminValido(codigo: string, ip: string): Promise<boolean> {
    await this.errosAdmin.exigirLivre(ip);
    const esperado = process.env.CODIGO_ADMIN?.trim();
    if (esperado && timingSafeEqual(sha256(codigo.trim()), sha256(esperado))) return true;
    await this.errosAdmin.registrar(ip);
    return false;
  }

  private porEmail(email: string, em?: Executor) {
    return this.banco.linha<LinhaUsuario>("SELECT * FROM usuarios WHERE email = ?", [email], em);
  }

  private porGoogle(sub: string, em?: Executor) {
    return this.banco.linha<LinhaUsuario>("SELECT * FROM usuarios WHERE google_sub = ?", [sub], em);
  }

  /** Devolve null se o e-mail já tiver conta. */
  private async criar(nome: string, email: string, hash: string | null, sub: string | null, em?: Executor) {
    const id = randomUUID();
    const criados = await this.banco.executar(
      "INSERT INTO usuarios (id, nome, email, senha_hash, google_sub, criado_em) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
      [id, nome, email, hash, sub, Date.now()],
      em,
    );
    return criados ? { id, nome, email } : null;
  }

  private publico({ id, nome, email }: LinhaUsuario): Usuario {
    return { id, nome, email };
  }
}
