// ─────────────────────────────────────────────
// Rotas do CIOT (ANTT).
//   POST /ciot/emitir     -> gera o CIOT (bloqueia se frete < piso minimo)
//   POST /ciot/cancelar   -> cancela (ate 24h antes do inicio do transporte)
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { validar } from '../../shared/utils/validar'
import { schemaEmitirCiot, schemaCancelarCiot } from './ciot.schemas'
import { emitirCiot, cancelarCiot } from './ciot.service'

export async function rotasCiot(app: FastifyInstance) {
  app.post('/ciot/emitir', async (request, reply) => {
    const dados = validar(schemaEmitirCiot, request.body)
    const resposta = await emitirCiot(dados)
    return reply.status(200).send(resposta)
  })

  app.post('/ciot/cancelar', async (request, reply) => {
    const dados = validar(schemaCancelarCiot, request.body)
    const resposta = await cancelarCiot(dados)
    return reply.status(200).send(resposta)
  })
}
