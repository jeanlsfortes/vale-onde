import { Body, Controller, Get, HttpCode, Ip, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { validar } from "../locais/esquemas.js";
import { AcessoService, DURACAO_SESSAO_MS, type Usuario } from "./acesso.service.js";
import { GoogleService } from "./google.service.js";
import { COOKIE_SESSAO, lerSessao, LoginGuard } from "./sessao.guard.js";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const esquemaCadastro = z.object({
  nome: z.string().trim().min(2).max(80),
  email,
  senha: z.string().min(8).max(128),
});
const esquemaEntrar = z.object({ email, senha: z.string().min(1).max(128) });
const esquemaGoogle = z.object({ credencial: z.string().min(1).max(8192) });
const esquemaAdmin = z.object({ codigo: z.string().trim().min(1).max(100) });

@Controller("acesso")
export class AcessoController {
  constructor(
    private readonly acesso: AcessoService,
    private readonly google: GoogleService,
  ) {}

  @Get("eu")
  async eu(@Req() req: Request) {
    return { usuario: await this.acesso.usuarioDaSessao(lerSessao(req)), googleClientId: this.google.clientId };
  }

  @Post("cadastro")
  async cadastro(@Body() corpo: unknown, @Ip() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.iniciar(await this.acesso.cadastrar(validar(esquemaCadastro, corpo), ip), req, res);
  }

  @Post("entrar")
  @HttpCode(200)
  async entrar(@Body() corpo: unknown, @Ip() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const d = validar(esquemaEntrar, corpo);
    return this.iniciar(await this.acesso.entrar(d.email, d.senha, ip), req, res);
  }

  @Post("google")
  @HttpCode(200)
  async comGoogle(@Body() corpo: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.iniciar(await this.acesso.entrarComGoogle(validar(esquemaGoogle, corpo).credencial), req, res);
  }

  @Post("sair")
  @HttpCode(200)
  async sair(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.acesso.fecharSessao(lerSessao(req));
    res.clearCookie(COOKIE_SESSAO, { path: "/" });
    return { ok: true };
  }

  @Post("admin")
  @HttpCode(200)
  @UseGuards(LoginGuard)
  async admin(@Body() corpo: unknown, @Ip() ip: string) {
    return { ok: await this.acesso.adminValido(validar(esquemaAdmin, corpo).codigo, ip) };
  }

  /** O cookie não é legível por JavaScript e não acompanha envios vindos de outros sites. */
  private async iniciar(usuario: Usuario, req: Request, res: Response) {
    await this.acesso.fecharSessao(lerSessao(req));
    res.cookie(COOKIE_SESSAO, await this.acesso.abrirSessao(usuario.id), {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure,
      maxAge: DURACAO_SESSAO_MS,
      path: "/",
    });
    return { usuario };
  }
}
