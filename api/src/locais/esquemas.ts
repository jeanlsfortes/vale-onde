import { BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { CATEGORIAS, MODALIDADES, OPERADORAS, PAGAMENTOS, RESULTADOS } from "./dominio.js";

const texto = (max: number) => z.string().trim().min(1).max(max);
const pagamentos = z.array(z.enum(PAGAMENTOS)).transform((lista) => [...new Set(lista)]);

const dadosLocal = {
  name: texto(120),
  category: z.enum(CATEGORIAS),
  location: texto(160),
  tip: z.string().trim().max(280).default(""),
  // Opcionais e nulos para aceitar backups antigos, que não têm posição.
  lat: z.number().min(-90).max(90).nullable().default(null),
  lng: z.number().min(-180).max(180).nullable().default(null),
};

/** Latitude e longitude andam juntas: ou as duas, ou nenhuma. */
const pontoCompleto = (d: { lat?: number | null; lng?: number | null }) => (d.lat == null) === (d.lng == null);
const avisoPonto = { message: "Informe latitude e longitude juntas.", path: ["lat"] };
const dadosRelato = {
  operator: z.enum(OPERADORAS),
  modality: z.enum(MODALIDADES),
  status: z.enum(RESULTADOS),
};

export const esquemaEntrada = z.object({
  ...dadosLocal,
  // Ausentes (site antigo, ainda aberto durante uma publicação) significam "não mexer"; null limpa o ponto.
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  ...dadosRelato,
  payments: pagamentos.refine((p) => p.length > 0),
}).refine(pontoCompleto, avisoPonto);

/** Um local dentro de um arquivo de backup. */
export const esquemaLocalImportado = z.object({
  ...dadosLocal,
  updatedAt: z.number().int().min(0).max(8.64e15).optional(),
  reports: z
    .array(z.object({ ...dadosRelato, payments: pagamentos, count: z.number().int().min(1).max(100_000).default(1) }))
    .min(1)
    .max(50),
}).refine(pontoCompleto, avisoPonto);
export type LocalImportado = z.infer<typeof esquemaLocalImportado>;

export const esquemaImportacao = z.object({ places: z.array(z.unknown()).max(500) });

export function validar<T extends z.ZodType>(esquema: T, valor: unknown): z.output<T> {
  const r = esquema.safeParse(valor);
  if (!r.success) {
    const campos = [...new Set(r.error.issues.map((i) => i.path.join(".")))].filter(Boolean).join(", ");
    throw new BadRequestException(campos ? `Confira os campos: ${campos}.` : "Dados inválidos.");
  }
  return r.data;
}

export const esquemaBuscaEndereco = z.object({
  q: z.string().trim().min(3).max(200),
  perto: z
    .string()
    .regex(/^-?\d{1,2}(\.\d+)?,-?\d{1,3}(\.\d+)?$/)
    .optional(),
});
