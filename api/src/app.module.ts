import { Module } from "@nestjs/common";
import { AcessoController } from "./acesso/acesso.controller";
import { AcessoService } from "./acesso/acesso.service";
import { GoogleService } from "./acesso/google.service";
import { BancoService } from "./banco/banco.service";
import { EnderecoService } from "./locais/endereco.service";
import { LocaisController } from "./locais/locais.controller";
import { LocaisService } from "./locais/locais.service";

@Module({
  controllers: [AcessoController, LocaisController],
  providers: [BancoService, GoogleService, AcessoService, LocaisService, EnderecoService],
})
export class AppModule {}
