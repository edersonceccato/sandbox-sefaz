// ─────────────────────────────────────────────
// Rotas do MDF-e (modelo 58).
//   POST /mdfe/emitir     -> emite e vincula CT-e/NF-e transportados
//   POST /mdfe/encerrar   -> evento de encerramento (cStat 132)
//   POST /mdfe/cancelar   -> cancela (prazo 24h)
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { validar } from '../../shared/utils/validar'
import { schemaEmitirMdfe, schemaCancelarMdfe, schemaEncerrarMdfe } from './mdfe.schemas'
import { emitirMdfe, cancelarMdfe, encerrarMdfe } from './mdfe.service'

export async function rotasMdfe(app: FastifyInstance) {
  app.post('/mdfe/emitir', async (request, reply) => {
    const dados = validar(schemaEmitirMdfe, request.body)
    const resposta = await emitirMdfe(dados)
    return reply.status(200).send(resposta)
  })

  app.post('/mdfe/encerrar', async (request, reply) => {
    const dados = validar(schemaEncerrarMdfe, request.body)
    const resposta = await encerrarMdfe(dados)
    return reply.status(200).send(resposta)
  })

  app.post('/mdfe/cancelar', async (request, reply) => {
    const dados = validar(schemaCancelarMdfe, request.body)
    const resposta = await cancelarMdfe(dados)
    return reply.status(200).send(resposta)
  })
}
