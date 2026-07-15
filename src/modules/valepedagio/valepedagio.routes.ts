// ─────────────────────────────────────────────
// Rotas do Vale-Pedagio Obrigatorio (ANTT).
//   POST /vale-pedagio/emitir     -> emite (bloqueia pagamento em especie)
//   POST /vale-pedagio/cancelar   -> cancela
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { validar } from '../../shared/utils/validar'
import { schemaEmitirVp, schemaCancelarVp } from './valepedagio.schemas'
import { emitirValePedagio, cancelarValePedagio } from './valepedagio.service'

export async function rotasValePedagio(app: FastifyInstance) {
  app.post('/vale-pedagio/emitir', async (request, reply) => {
    const dados = validar(schemaEmitirVp, request.body)
    const resposta = await emitirValePedagio(dados)
    return reply.status(200).send(resposta)
  })

  app.post('/vale-pedagio/cancelar', async (request, reply) => {
    const dados = validar(schemaCancelarVp, request.body)
    const resposta = await cancelarValePedagio(dados)
    return reply.status(200).send(resposta)
  })
}
