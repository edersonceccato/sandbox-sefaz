// ─────────────────────────────────────────────
// Rotas da NF-e (modelo 55).
//   POST /nfe/emitir     -> emite (autoriza ou rejeita com cStat real)
//   POST /nfe/cancelar   -> cancela (valida prazo de 24h)
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { validar } from '../../shared/utils/validar'
import { schemaEmitirNfe, schemaCancelarNfe } from './nfe.schemas'
import { emitirNfe, cancelarNfe } from './nfe.service'

export async function rotasNfe(app: FastifyInstance) {
  // Emissao de NF-e
  app.post('/nfe/emitir', async (request, reply) => {
    const dados = validar(schemaEmitirNfe, request.body)
    const resposta = await emitirNfe(dados)
    return reply.status(200).send(resposta)
  })

  // Cancelamento de NF-e
  app.post('/nfe/cancelar', async (request, reply) => {
    const dados = validar(schemaCancelarNfe, request.body)
    const resposta = await cancelarNfe(dados)
    return reply.status(200).send(resposta)
  })
}
