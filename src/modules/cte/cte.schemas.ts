// ─────────────────────────────────────────────
// Schemas de validacao estrutural do CT-e (Zod).
// tpCTe e tpServico cobrem TODOS os tipos exigidos.
// ─────────────────────────────────────────────

import { z } from 'zod'

// tpCTe: 0=Normal 1=Complemento de Valores 2=Anulacao 3=Substituto
const TP_CTE = ['0', '1', '2', '3'] as const
// tpServico: 0=Normal 1=Subcontratacao 2=Redespacho 3=Redespacho Intermediario 4=Multimodal
const TP_SERVICO = ['0', '1', '2', '3', '4'] as const

export const schemaEmitirCte = z
  .object({
    emitente: z.object({
      cnpj: z.string().min(11),
      nome: z.string().min(1),
      uf: z.string().length(2).optional(),
    }),
    remetente: z.object({
      documento: z.string().min(11),
      nome: z.string().min(1),
    }),
    destinatario: z.object({
      documento: z.string().min(11),
      nome: z.string().min(1),
    }),
    tomador: z.string().optional(), // texto livre: remetente/destinatario/expedidor/recebedor/outros
    tpCTe: z.enum(TP_CTE).default('0'),
    tpServico: z.enum(TP_SERVICO).default('0'),
    serie: z.union([z.string(), z.number()]).default('1'),
    numero: z.union([z.string(), z.number()]),
    valorTotal: z.number().nonnegative(),
    // Obrigatoria para Complemento (1), Anulacao (2) e Substituto (3).
    chaveReferenciada: z.string().optional(),
    _simular: z.union([z.string(), z.number()]).optional(),
  })
  .refine((d) => d.tpCTe === '0' || (d.chaveReferenciada && d.chaveReferenciada.length === 44), {
    message: 'CT-e do tipo Complemento/Anulacao/Substituto exige chaveReferenciada de 44 digitos',
    path: ['chaveReferenciada'],
  })

export type DadosEmitirCte = z.infer<typeof schemaEmitirCte>

export const schemaCancelarCte = z.object({
  chaveAcesso: z.string().length(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export type DadosCancelarCte = z.infer<typeof schemaCancelarCte>
