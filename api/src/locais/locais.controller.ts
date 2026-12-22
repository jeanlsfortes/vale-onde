import {
  Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { AcessoService } from "../acesso/acesso.service.js";
import { lerSessao, LoginGuard, Quem } from "../acesso/sessao.guard.js";
import { EnderecoService } from "./endereco.service.js";
import { esquemaBuscaEndereco, esquemaEntrada, esquemaImportacao, validar } from "./esquemas.js";
import { LocaisService, type Visitante } from "./locais.service.js";

@Controller("locais")
export class LocaisController {
  constructor(
    private readonly locais: LocaisService,
    private readonly acesso: AcessoService,
    private readonly endereco: EnderecoService,
  ) {}

  /** Aberta a todos. Com login, marca quais relatos são do usuário. */
  @Get()
  async listar(@Req() req: Request) {
    return this.locais.listar((await this.acesso.usuarioDaSessao(lerSessao(req)))?.id ?? null);
  }

  /**
   * Sugestões de ponto para um endereço ou cidade. Aberta a todos porque quem não libera a localização
   * digita a cidade no mapa; sem login o limite é por IP e mais apertado.
   */
  @Get("endereco")
  async buscarEndereco(@Query() consulta: unknown, @Req() req: Request) {
    const { q, perto } = validar(esquemaBuscaEndereco, consulta);
    const usuario = (await this.acesso.usuarioDaSessao(lerSessao(req)))?.id ?? null;
    return this.endereco.buscar(q, perto, { usuario, ip: req.ip ?? "" });
  }

  @Post("relatos")
  @UseGuards(LoginGuard)
  relatar(@Body() corpo: unknown, @Quem() quem: Visitante) {
    return this.locais.relatar(validar(esquemaEntrada, corpo), quem.dono);
  }

  @Post("importar")
  @HttpCode(200)
  @UseGuards(LoginGuard)
  importar(@Body() corpo: unknown, @Quem() quem: Visitante) {
    if (!quem.admin) throw new ForbiddenException("Só a administradora pode importar.");
    return this.locais.importar(validar(esquemaImportacao, corpo).places);
  }

  @Put(":id/relatos/:relatoId")
  @UseGuards(LoginGuard)
  editar(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("relatoId", ParseUUIDPipe) relatoId: string,
    @Body() corpo: unknown,
    @Quem() quem: Visitante,
  ) {
    return this.locais.editarRelato(id, relatoId, validar(esquemaEntrada, corpo), quem);
  }

  @Delete(":id/relatos/:relatoId")
  @UseGuards(LoginGuard)
  excluirRelato(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("relatoId", ParseUUIDPipe) relatoId: string,
    @Quem() quem: Visitante,
  ) {
    return this.locais.excluirRelato(id, relatoId, quem);
  }

  @Delete(":id")
  @UseGuards(LoginGuard)
  excluirLocal(@Param("id", ParseUUIDPipe) id: string, @Quem() quem: Visitante) {
    return this.locais.excluirLocal(id, quem);
  }
}
