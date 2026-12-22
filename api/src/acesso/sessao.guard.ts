import { CanActivate, createParamDecorator, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import type { Visitante } from "../locais/locais.service.js";
import { AcessoService, type Usuario } from "./acesso.service.js";

export const COOKIE_SESSAO = "valeonde_sessao";
export type Pedido = Request & { usuario?: Usuario; admin?: boolean };

export function lerSessao(req: Request): string | undefined {
  for (const par of (req.headers.cookie ?? "").split(";")) {
    const [nome, valor] = par.trim().split("=");
    if (nome === COOKIE_SESSAO) return valor;
  }
  return undefined;
}

/** Bloqueia quem não entrou. As rotas de leitura não usam este guard. */
@Injectable()
export class LoginGuard implements CanActivate {
  constructor(private readonly acesso: AcessoService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Pedido>();
    const usuario = await this.acesso.usuarioDaSessao(lerSessao(req));
    if (!usuario) throw new UnauthorizedException("Entre na sua conta para continuar.");
    req.usuario = usuario;

    // Cabeçalhos HTTP só aceitam ASCII; o site envia a senha com encodeURIComponent.
    let senha = "";
    try {
      senha = decodeURIComponent(req.header("x-admin") ?? "");
    } catch {
      // Valor malformado equivale a não enviar.
    }
    req.admin = !!senha && (await this.acesso.adminValido(senha, req.ip ?? ""));
    return true;
  }
}

/** Só existe em rotas protegidas por LoginGuard. */
export const Quem = createParamDecorator((_: unknown, ctx: ExecutionContext): Visitante => {
  const { usuario, admin } = ctx.switchToHttp().getRequest<Pedido>();
  return { dono: usuario!.id, admin: !!admin };
});
