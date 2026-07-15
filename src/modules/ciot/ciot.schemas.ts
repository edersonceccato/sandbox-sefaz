// ─────────────────────────────────────────────
// Schemas de validacao estrutural do CIOT (ANTT).
// ─────────────────────────────────────────────

import { z } from 'zod'

export const schemaEmitirCiot = z.object({
  contratante: z.object({
    documento: z.string().min(11), // CNPJ/CPF do contratante
    nome: z.string().min(1),
  }),
  contratado: z.object({
    documento: z.string().min(11), // CPF/CNPJ do transportador
    nome: z.string().min(1),
  }),
  veiculo: z.object({
    placa: z.string().min(1),
  }),
  carga: z.object({
    origem: z.string().min(1),
    destino: z.string().min(1),
    pesoKg: z.number().nonnegative().optional(),
  }),
  frete: z.object({
    valor: z.number().nonnegative(),
    formaPagamento: z.string().min(1), // ex.: TRANSFERENCIA, PIX, CARTAO
    // Piso minimo da ANTT para a operacao. Se informado e o valor do frete
    // ficar abaixo, a geracao do CIOT e BLOQUEADA (regra real da ANTT).
    pisoMinimo: z.number().nonnegative().optional(),
  }),
  inicioViagem: z.string().datetime(), // usado no prazo de cancelamento (24h antes)
  numero: z.union([z.string(), z.number()]).optional(), // numero do documento/controle
  distanciaKm: z.number().optional(),
  _simular: z.string().optional(),
})
export type DadosEmitirCiot = z.infer<typeof schemaEmitirCiot>

export const schemaCancelarCiot = z.object({
  ciot: z.string().min(1),
  justificativa: z.string().optional(),
  _simular: z.string().optional(),
})
export type DadosCancelarCiot = z.infer<typeof schemaCancelarCiot>
