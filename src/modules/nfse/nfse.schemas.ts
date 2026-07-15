// ─────────────────────────────────────────────
// Schemas de validacao estrutural da NFS-e (padrao ABRASF).
// ─────────────────────────────────────────────

import { z } from 'zod'

export const schemaEmitirNfse = z.object({
  prestador: z.object({
    cnpj: z.string().min(11),
    nome: z.string().min(1),
    inscricaoMunicipal: z.string().optional(),
  }),
  tomador: z.object({
    documento: z.string().min(11), // CPF ou CNPJ
    nome: z.string().min(1),
  }),
  itemListaServico: z.string().min(1), // codigo do servico (LC 116)
  discriminacao: z.string().min(1),
  aliquota: z.number().nonnegative().default(0),
  valorTotal: z.number(),
  codigoMunicipio: z.string().min(1), // codigo IBGE do municipio
  _simular: z.string().optional(),
})
export type DadosEmitirNfse = z.infer<typeof schemaEmitirNfse>

export const schemaCancelarNfse = z.object({
  // Identificador da NFS-e: "numero-codigoVerificacao" (retornado na emissao).
  chaveAcesso: z.string().min(1),
  justificativa: z.string().optional(),
  _simular: z.string().optional(),
})
export type DadosCancelarNfse = z.infer<typeof schemaCancelarNfse>
