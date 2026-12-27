// ─────────────────────────────────────────────
// Schemas de validacao estrutural da NF-e (Zod) - formato rico.
// Aceita itens (produtos); se nao vierem, o service cria 1 item com o total.
// Os limites de tamanho sao os do schema XML oficial (leiaute 4.00).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'

const texto = (max: number) => z.string().trim().min(1).max(max)
// 11 inteiros: limite do valor unitario (11v10), que tambem recebe o total quando so ele e informado.
const valor = z.number().nonnegative().max(99999999999)

export const schemaEmitirNfe = z.object({
  emitente: schemaParticipante,
  destinatario: schemaParticipante,
  naturezaOperacao: texto(60).default('VENDA DE MERCADORIA'),
  serie: z.union([z.string().regex(/^\d{1,3}$/), z.number().int().min(0).max(999)]).default('1'),
  // Opcional: se nao informado, o servidor atribui o proximo numero (auto-incremento).
  numero: z.union([z.string().regex(/^(0*[1-9]\d{0,8})?$/), z.number().int().min(1).max(999999999)]).optional(),
  finNFe: z.enum(['1', '2', '3', '4']).default('1'), // 1=Normal 2=Complementar 3=Ajuste 4=Devolucao
  tpNF: z.enum(['0', '1']).default('1'), // 0=Entrada 1=Saida
  // 1=Interna 2=Interestadual. Sem ele, sai da UF do emitente x destinatario.
  idDest: z.enum(['1', '2']).optional(),
  itens: z
    .array(
      z.object({
        codigo: texto(60).optional(),
        descricao: texto(120),
        ncm: z.string().optional(),
        cfop: z.string().regex(/^\d\.?\d{3}$/).optional(),
        unidade: texto(6).optional(),
        quantidade: z.number().nonnegative().max(99999999999).optional(),
        valorUnitario: z.number().nonnegative().max(99999999999).optional(),
        valorTotal: valor.optional(),
      }),
    )
    .max(990)
    .optional(),
  valorTotal: valor,
  chaveReferenciada: z.string().optional(),
  informacoesComplementares: z.string().max(5000).optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export type DadosEmitirNfe = z.infer<typeof schemaEmitirNfe>

export const schemaCancelarNfe = z.object({
  chaveAcesso: z.string().min(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosCancelarNfe = z.infer<typeof schemaCancelarNfe>
