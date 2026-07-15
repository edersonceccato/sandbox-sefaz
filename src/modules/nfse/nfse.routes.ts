// ─────────────────────────────────────────────
// Rotas da NFS-e (padrao ABRASF).
//   POST /nfse/emitir     -> emite (gera numero + codigo de verificacao)
//   POST /nfse/cancelar   -> cancela (prazo 30 dias, configuravel)
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { validar } from '../../shared/utils/validar'
import { schemaEmitirNfse, schemaCancelarNfse } from './nfse.schemas'
import { emitirNfse, cancelarNfse } from './nfse.service'

export async function rotasNfse(app: FastifyInstance) {
  app.post('/nfse/emitir', async (request, reply) => {
    const dados = validar(schemaEmitirNfse, request.body)
    const resposta = await emitirNfse(dados)
    return reply.status(200).send(resposta)
  })

  app.post('/nfse/cancelar', async (request, reply) => {
    const dados = validar(schemaCancelarNfse, request.body)
    const resposta = await cancelarNfse(dados)
    return reply.status(200).send(resposta)
  })
}
