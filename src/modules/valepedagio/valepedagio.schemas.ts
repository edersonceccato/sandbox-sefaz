// ─────────────────────────────────────────────
// Schemas de validacao estrutural do Vale-Pedagio Obrigatorio (ANTT).
// ─────────────────────────────────────────────

import { z } from 'zod'

export const schemaEmitirVp = z.object({
  contratante: z.object({
    cnpj: z.string().min(11), // embarcador/contratante
    nome: z.string().min(1),
  }),
  transportador: z.object({
    documento: z.string().min(11),
    nome: z.string().min(1),
  }),
  veiculo: z.object({
    placa: z.string().min(1),
    eixos: z.number().int().positive(),
  }),
  rota: z.object({
    origem: z.string().min(1),
    destino: z.string().min(1),
  }),
  valor: z.number().nonnegative(),
  // Regra: nada em especie/dinheiro (apenas modelos habilitados pela ANTT).
  formaPagamento: z.string().min(1),
  cnpjFornecedor: z.string().optional(), // fornecedor habilitado (ex.: Sem Parar)
  // Deve ser fornecido ate o embarque. Se informado e ja passou -> rejeita.
  dataEmbarque: z.string().datetime().optional(),
  _simular: z.string().optional(),
})
export type DadosEmitirVp = z.infer<typeof schemaEmitirVp>

export const schemaCancelarVp = z.object({
  codigo: z.string().min(1),
  justificativa: z.string().optional(),
  _simular: z.string().optional(),
})
export type DadosCancelarVp = z.infer<typeof schemaCancelarVp>
