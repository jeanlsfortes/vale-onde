import { Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { OAuth2Client } from "google-auth-library";

export interface ContaGoogle {
  sub: string;
  email: string;
  nome: string;
}

@Injectable()
export class GoogleService {
  private readonly cliente = new OAuth2Client();

  get clientId(): string | null {
    return process.env.GOOGLE_CLIENT_ID?.trim() || null;
  }

  /** Confere assinatura, validade e destinatário da credencial enviada pelo botão do Google. */
  async verificar(credencial: string): Promise<ContaGoogle> {
    if (!this.clientId) throw new ServiceUnavailableException("O login com Google ainda não foi configurado.");
    const dados = await this.cliente
      .verifyIdToken({ idToken: credencial, audience: this.clientId })
      .then((t) => t.getPayload())
      .catch(() => undefined);
    if (!dados?.email || !dados.email_verified)
      throw new UnauthorizedException("Não foi possível confirmar sua conta do Google. Tente novamente.");
    return { sub: dados.sub, email: dados.email, nome: dados.name || dados.email.split("@")[0]! };
  }
}
