// ─────────────────────────────────────────────
// Schemas de validacao estrutural da NF-e (Zod) - formato rico.
// Aceita itens (produtos); se nao vierem, o service cria 1 item com o total.
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'

export const schemaEmitirNfe = z
  .object({
    emitente: schemaParticipante,
    destinatario: schemaParticipante,
    naturezaOperacao: z.string().default('VENDA DE MERCADORIA'),
    serie: z.union([z.string(), z.number()]).default('1'),
    // Opcional: se nao informado, o servidor atribui o proximo numero (auto-incremento).
    numero: z.union([z.string(), z.number()]).optional(),
    finNFe: z.enum(['1', '2', '3', '4']).default('1'), // 1=Normal 2=Complementar 3=Ajuste 4=Devolucao
    itens: z
      .array(
        z.object({
          codigo: z.string().optional(),
          descricao: z.string().min(1),
          ncm: z.string().optional(),
          cfop: z.string().optional(),
          unidade: z.string().optional(),
          quantidade: z.number().optional(),
          valorUnitario: z.number().optional(),
          valorTotal: z.number().optional(),
        }),
      )
      .optional(),
    valorTotal: z.number().nonnegative(),
    chaveReferenciada: z.string().optional(),
    informacoesComplementares: z.string().optional(),
    _simular: z.union([z.string(), z.number()]).optional(),
  })
  .refine((d) => d.finNFe !== '2' || (d.chaveReferenciada && d.chaveReferenciada.replace(/\D/g, '').length === 44), {
    message: 'NF-e Complementar (finNFe=2) exige chaveReferenciada de 44 digitos',
    path: ['chaveReferenciada'],
  })

export type DadosEmitirNfe = z.infer<typeof schemaEmitirNfe>

export const schemaCancelarNfe = z.object({
  chaveAcesso: z.string().min(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosCancelarNfe = z.infer<typeof schemaCancelarNfe>
