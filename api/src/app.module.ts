import { Module } from "@nestjs/common";
import { AcessoController } from "./acesso/acesso.controller.js";
import { AcessoService } from "./acesso/acesso.service.js";
import { GoogleService } from "./acesso/google.service.js";
import { BancoService } from "./banco/banco.service.js";
import { EnderecoService } from "./locais/endereco.service.js";
import { LocaisController } from "./locais/locais.controller.js";
import { LocaisService } from "./locais/locais.service.js";

@Module({
  controllers: [AcessoController, LocaisController],
  providers: [BancoService, GoogleService, AcessoService, LocaisService, EnderecoService],
})
export class AppModule {}
