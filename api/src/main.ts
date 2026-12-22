import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { AppModule } from "./app.module.js";

const RAIZ = resolve(import.meta.dirname, "../..");

async function iniciar() {
  const env = resolve(RAIZ, ".env");
  if (existsSync(env)) process.loadEnvFile(env);
  const naVercel = !!process.env.VERCEL;
  if (naVercel && process.env.CODIGO_ADMIN === "ADMIN-LOCAL")
    throw new Error("Troque CODIGO_ADMIN no painel da Vercel: este é o valor de desenvolvimento.");
  if (!process.env.CODIGO_ADMIN) throw new Error("Defina CODIGO_ADMIN no arquivo .env (veja .env.example).");

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix("api");
  app.useBodyParser("json", { limit: "5mb" });
  app.enableShutdownHooks();
  // Na Vercel o endereço do visitante chega por um cabeçalho que ela mesma preenche.
  if (naVercel) app.set("trust proxy", 1);

  // Fora da Vercel, depois de "npm run build", a própria API entrega o site.
  const site = resolve(RAIZ, "web/dist");
  if (existsSync(site))
    app.useStaticAssets(site, {
      // O botão do Google precisa disto em http://localhost. Em HTTPS o padrão do navegador já serve.
      setHeaders: (res) => {
        if (process.env.NODE_ENV !== "production") res.setHeader("Referrer-Policy", "no-referrer-when-downgrade");
      },
    });

  const porta = Number(process.env.PORT || process.env.PORTA) || 3000;
  await app.listen(porta);
  const log = new Logger("ValeOnde");
  log.log(`API em http://localhost:${porta}/api`);
  if (!process.env.GOOGLE_CLIENT_ID) log.warn("Login com Google desligado: falta GOOGLE_CLIENT_ID no .env.");
}

void iniciar().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
