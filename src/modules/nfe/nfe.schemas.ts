// ─────────────────────────────────────────────
// Schemas de validacao ESTRUTURAL da NF-e (Zod).
// Aqui so validamos o formato do payload. As regras fiscais
// (CNPJ modulo 11, prazo, etc.) ficam no service e viram cStat.
// ─────────────────────────────────────────────

import { z } from 'zod'

export const schemaEmitirNfe = z
  .object({
    emitente: z.object({
      cnpj: z.string().min(11),
      nome: z.string().min(1),
      uf: z.string().length(2).optional(),
    }),
    destinatario: z.object({
      documento: z.string().min(11), // CPF ou CNPJ
      nome: z.string().min(1),
    }),
    naturezaOperacao: z.string().min(1).default('Venda de mercadoria'),
    serie: z.union([z.string(), z.number()]).default('1'),
    numero: z.union([z.string(), z.number()]),
    // finNFe: 1=Normal 2=Complementar 3=Ajuste 4=Devolucao
    finNFe: z.enum(['1', '2', '3', '4']).default('1'),
    valorTotal: z.number().nonnegative(),
    // Obrigatoria quando finNFe = 2 (Complementar): chave da NF-e referenciada.
    chaveReferenciada: z.string().optional(),
    // Forca qualquer codigo do catalogo da NF-e (treinamento).
    _simular: z.union([z.string(), z.number()]).optional(),
  })
  .refine((d) => d.finNFe !== '2' || (d.chaveReferenciada && d.chaveReferenciada.length === 44), {
    message: 'NF-e Complementar (finNFe=2) exige chaveReferenciada de 44 digitos',
    path: ['chaveReferenciada'],
  })

export type DadosEmitirNfe = z.infer<typeof schemaEmitirNfe>

export const schemaCancelarNfe = z.object({
  chaveAcesso: z.string().length(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export type DadosCancelarNfe = z.infer<typeof schemaCancelarNfe>
