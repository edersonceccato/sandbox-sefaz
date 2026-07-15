// ─────────────────────────────────────────────
// Schemas de validacao estrutural do MDF-e (Zod).
// O MDF-e vincula os CT-e/NF-e transportados (tabela de relacionamento).
// ─────────────────────────────────────────────

import { z } from 'zod'

export const schemaEmitirMdfe = z.object({
  emitente: z.object({
    cnpj: z.string().min(11),
    nome: z.string().min(1),
    uf: z.string().length(2).optional(),
  }),
  serie: z.union([z.string(), z.number()]).default('1'),
  numero: z.union([z.string(), z.number()]),
  modal: z.enum(['1', '2', '3', '4']).default('1'), // 1=Rodoviario 2=Aereo 3=Aquaviario 4=Ferroviario
  ufInicio: z.string().length(2),
  ufFim: z.string().length(2),
  // Documentos transportados (pelo menos 1). tipo: CTE ou NFE.
  documentos: z
    .array(
      z.object({
        tipo: z.enum(['CTE', 'NFE']),
        chave: z.string().length(44),
      }),
    )
    .default([]),
  inicioViagem: z.string().datetime().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export type DadosEmitirMdfe = z.infer<typeof schemaEmitirMdfe>

export const schemaCancelarMdfe = z.object({
  chaveAcesso: z.string().length(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosCancelarMdfe = z.infer<typeof schemaCancelarMdfe>

export const schemaEncerrarMdfe = z.object({
  chaveAcesso: z.string().length(44),
  ufEncerramento: z.string().length(2).optional(),
  municipioEncerramento: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosEncerrarMdfe = z.infer<typeof schemaEncerrarMdfe>
