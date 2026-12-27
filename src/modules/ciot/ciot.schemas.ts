// ─────────────────────────────────────────────
// Schemas de validacao estrutural do CIOT (ANTT).
// ─────────────────────────────────────────────

import { z } from 'zod'

// Limite do campo ValorFrete no leiaute da ANTT (10,2).
const VALOR_MAXIMO = 99_999_999.99

export const schemaEmitirCiot = z.object({
  // 1 = carga lotacao (padrao), 2 = carga fracionada. O TAC-Agregado (3) da
  // ANTT tem leiaute e regras proprias e nao e simulado.
  tipoOperacao: z.union([z.literal(1), z.literal(2)]).default(1),
  contratante: z.object({
    documento: z.string().min(11), // CNPJ/CPF do contratante
    nome: z.string().trim().min(1),
  }),
  contratado: z.object({
    documento: z.string().min(11), // CPF/CNPJ do transportador
    nome: z.string().trim().min(1),
  }),
  veiculo: z.object({
    // Normaliza (maiusculas, sem hifen/espaco). Vazia -> rejeicao CIOT-103.
    placa: z.string().transform((p) => p.toUpperCase().replace(/[^A-Z0-9]/g, '')),
  }),
  carga: z.object({
    // Vazios -> rejeicao CIOT-104.
    origem: z.string().trim(),
    destino: z.string().trim(),
    pesoKg: z.number().nonnegative().optional(),
  }),
  frete: z.object({
    valor: z.number().nonnegative().max(VALOR_MAXIMO),
    formaPagamento: z.string().trim(), // ex.: TRANSFERENCIA, PIX, CARTAO (vazia -> CIOT-105)
    // Piso minimo da ANTT para a operacao (so vale para carga lotacao). Se informado e o valor do frete
    // ficar abaixo, a geracao do CIOT e BLOQUEADA (regra real da ANTT).
    pisoMinimo: z.number().nonnegative().optional(),
  }),
  inicioViagem: z.string().datetime({ offset: true }), // usado no prazo de cancelamento (24h antes)
  // Termino previsto: dispara o encerramento automatico apos o prazo. Sem ele,
  // o CIOT fica aberto ate ser encerrado.
  fimViagem: z.string().datetime({ offset: true }).optional(),
  numero: z.union([z.string(), z.number()]).optional(), // numero do documento/controle
  distanciaKm: z.number().positive().optional(),
  _simular: z.string().optional(),
})
export type DadosEmitirCiot = z.infer<typeof schemaEmitirCiot>

export const schemaCancelarCiot = z.object({
  ciot: z.string().min(1), // 12 digitos, ou 16 com o codigo verificador
  justificativa: z.string().max(500).optional(), // MotivoCancelamento da ANTT (sem ele -> CIOT-229)
  _simular: z.string().optional(),
})
export type DadosCancelarCiot = z.infer<typeof schemaCancelarCiot>

export const schemaEncerrarCiot = z.object({
  ciot: z.string().min(1), // 12 digitos, ou 16 com o codigo verificador
  // PesoCarga da ANTT: obrigatorio na lotacao (CIOT-239), vedado na fracionada (CIOT-274).
  pesoKg: z.number().nonnegative().optional(),
  _simular: z.string().optional(),
})
export type DadosEncerrarCiot = z.infer<typeof schemaEncerrarCiot>

export const schemaRetificarCiot = z.object({
  ciot: z.string().min(1),
  valorFrete: z.number().nonnegative().max(VALOR_MAXIMO).optional(),
  pesoKg: z.number().nonnegative().optional(),
  _simular: z.string().optional(),
})
export type DadosRetificarCiot = z.infer<typeof schemaRetificarCiot>
