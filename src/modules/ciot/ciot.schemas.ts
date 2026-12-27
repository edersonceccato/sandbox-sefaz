// ─────────────────────────────────────────────
// Schemas de validacao estrutural do CIOT (ANTT).
// ─────────────────────────────────────────────

import { z } from 'zod'

// Limite do campo ValorFrete no leiaute da ANTT (10,2).
const VALOR_MAXIMO = 99_999_999.99

const tipoCarga = z.number().int().min(1).max(12).describe('CodigoTipoCarga da ANTT: 1 granel solido, 2 granel liquido, 3 frigorificada, 4 conteinerizada, 5 carga geral, 6 neogranel, 7 a 11 perigosas, 12 granel pressurizada')
const eixos = z.number().int().min(2).max(20).describe('Total de eixos da composicao, suspensos ou nao')
const distancia = z.number().positive().max(99999)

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
    eixos: eixos.optional(),
  }),
  carga: z.object({
    // Vazios -> rejeicao CIOT-104.
    origem: z.string().trim(),
    destino: z.string().trim(),
    pesoKg: z.number().nonnegative().optional(),
    tipoCarga: tipoCarga.optional(),
  }),
  frete: z.object({
    valor: z.number().nonnegative().max(VALOR_MAXIMO),
    formaPagamento: z.string().trim(), // ex.: TRANSFERENCIA, PIX, CARTAO (vazia -> CIOT-105)
    // Frete abaixo do piso minimo da ANTT BLOQUEIA a geracao do CIOT (so na carga lotacao).
    pisoMinimo: z.number().nonnegative().optional().describe('So e usado quando faltam os dados do calculo: distanciaKm, veiculo.eixos e carga.tipoCarga'),
  }),
  altoDesempenho: z.boolean().optional().describe('IndAltoDesempenho: usa as tabelas C e D da ANTT'),
  apenasTracao: z.boolean().optional().describe('Contratada so a unidade de tracao: usa as tabelas B e D da ANTT'),
  retornoVazioKm: distancia.optional().describe('Distancia do retorno vazio, quando o pagamento dele e obrigatorio (ex.: conteiner)'),
  inicioViagem: z.string().datetime({ offset: true }), // usado no prazo de cancelamento (24h antes)
  // Termino previsto: dispara o encerramento automatico apos o prazo. Sem ele,
  // o CIOT fica aberto ate ser encerrado.
  fimViagem: z.string().datetime({ offset: true }).optional(),
  numero: z.union([z.string(), z.number()]).optional(), // numero do documento/controle
  distanciaKm: distancia.optional(),
  _simular: z.string().optional(),
})
export type DadosEmitirCiot = z.infer<typeof schemaEmitirCiot>

// ── Consulta do piso minimo ── (vem na URL: numeros e booleanos chegam como texto)
const simNao = z.enum(['true', 'false']).default('false').transform((v) => v === 'true')
export const schemaPisoMinimo = z.object({
  distanciaKm: z.coerce.number().pipe(distancia),
  eixos: z.coerce.number().pipe(eixos),
  tipoCarga: z.coerce.number().pipe(tipoCarga),
  altoDesempenho: simNao,
  apenasTracao: simNao,
  retornoVazioKm: z.coerce.number().pipe(distancia).optional(),
})
export type DadosPisoMinimo = z.infer<typeof schemaPisoMinimo>
export const schemaRespostaPisoMinimo = z.object({
  pisoMinimo: z.number().describe('distancia x CCD + CC, mais 92% do CCD x retorno vazio'),
  tabela: z.string().describe('A, B, C ou D do Anexo II da Resolucao ANTT 5.867/2020'),
  tipoCarga: z.string(),
  eixosConsiderados: z.number().describe('Eixos da coluna usada: sem coeficiente, vale a quantidade inferior'),
  ccd: z.number().describe('Coeficiente de deslocamento, em R$/km'),
  cc: z.number().describe('Coeficiente de carga e descarga, em R$'),
  fonte: z.string(),
})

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
