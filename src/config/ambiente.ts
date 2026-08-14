// ─────────────────────────────────────────────
// Leitura e validacao das variaveis de ambiente.
// Falha rapido no boot se faltar algo obrigatorio.
// ─────────────────────────────────────────────

import 'dotenv/config'

function obrigatoria(chave: string): string {
  const valor = process.env[chave]
  if (!valor) throw new Error(`Variavel de ambiente obrigatoria nao definida: ${chave}`)
  return valor
}

function numero(chave: string, padrao: number): number {
  const valor = process.env[chave]
  if (!valor) return padrao
  const n = Number(valor)
  if (Number.isNaN(n)) throw new Error(`Variavel de ambiente ${chave} deve ser numerica`)
  return n
}

export const ambiente = {
  DATABASE_URL: obrigatoria('DATABASE_URL'),
  PORT: numero('PORT', 3333),
  HOST: process.env.HOST ?? '0.0.0.0',

  // URL publica do sandbox (ex.: https://sandbox.exemplo.com.br). Quando
  // definida, e usada nos links de arquivos das respostas e no servidor
  // exibido no Swagger. Sem ela, os links saem em caminho relativo.
  URL_PUBLICA: (process.env.URL_PUBLICA ?? '').replace(/\/+$/, ''),

  // Ambiente fiscal: 2 = homologacao/treinamento (nunca 1 = producao)
  TP_AMB: process.env.TP_AMB ?? '2',

  // Prazos configuraveis (com o padrao legal como fallback)
  PRAZO_CANCELAMENTO_NFE_HORAS: numero('PRAZO_CANCELAMENTO_NFE_HORAS', 24),
  PRAZO_CANCELAMENTO_CTE_HORAS: numero('PRAZO_CANCELAMENTO_CTE_HORAS', 168), // 7 dias
  PRAZO_CANCELAMENTO_MDFE_HORAS: numero('PRAZO_CANCELAMENTO_MDFE_HORAS', 24),
  PRAZO_CANCELAMENTO_NFSE_HORAS: numero('PRAZO_CANCELAMENTO_NFSE_HORAS', 720), // 30 dias
  PRAZO_ENCERRAMENTO_CIOT_DIAS: numero('PRAZO_ENCERRAMENTO_CIOT_DIAS', 5),
}
