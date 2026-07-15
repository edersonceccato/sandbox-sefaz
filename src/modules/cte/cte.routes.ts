// ─────────────────────────────────────────────
// Rotas do CT-e (modelo 57).
//   POST /cte/emitir     -> emite (todos os tpCTe/tpServico)
//   POST /cte/cancelar   -> cancela (prazo 7 dias + bloqueio por MDF-e ativo)
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { validar } from '../../shared/utils/validar'
import { schemaEmitirCte, schemaCancelarCte } from './cte.schemas'
import { emitirCte, cancelarCte } from './cte.service'

export async function rotasCte(app: FastifyInstance) {
  app.post('/cte/emitir', async (request, reply) => {
    const dados = validar(schemaEmitirCte, request.body)
    const resposta = await emitirCte(dados)
    return reply.status(200).send(resposta)
  })

  app.post('/cte/cancelar', async (request, reply) => {
    const dados = validar(schemaCancelarCte, request.body)
    const resposta = await cancelarCte(dados)
    return reply.status(200).send(resposta)
  })
}
