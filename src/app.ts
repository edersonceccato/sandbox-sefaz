// ─────────────────────────────────────────────
// Montagem da aplicacao Fastify: plugins, tratamento de erros
// e registro de todas as rotas dos documentos.
// ─────────────────────────────────────────────

import Fastify, { FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import { ZodError } from 'zod'
import { ErroHttp } from './shared/erros/erros-http'

import { rotasNfe } from './modules/nfe/nfe.routes'
import { rotasCte } from './modules/cte/cte.routes'
import { rotasMdfe } from './modules/mdfe/mdfe.routes'
import { rotasNfse } from './modules/nfse/nfse.routes'
import { rotasCiot } from './modules/ciot/ciot.routes'
import { rotasValePedagio } from './modules/valepedagio/valepedagio.routes'
import { rotasConsulta } from './modules/consulta/consulta.routes'
import { rotasArquivos } from './modules/arquivos/arquivos.routes'

export async function montarApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: true, bodyLimit: 5 * 1024 * 1024 })

  await app.register(cors, { origin: true })
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' })

  // ── Tratamento centralizado de erros ──
  app.setErrorHandler((erro, _request, reply) => {
    // Erro estrutural de schema (Zod) -> 400 com a lista de campos.
    if (erro instanceof ZodError) {
      return reply.status(400).send({
        message: 'Dados invalidos',
        errors: erro.errors.map((e) => ({ campo: e.path.join('.'), mensagem: e.message })),
      })
    }
    // Erros HTTP conhecidos (BadRequest, NaoEncontrado).
    if (erro instanceof ErroHttp) {
      const corpo: Record<string, unknown> = { message: erro.message }
      const detalhes = (erro as unknown as { errors?: unknown }).errors
      if (detalhes) corpo.errors = detalhes
      return reply.status(erro.statusCode).send(corpo)
    }
    // Rate limit do plugin.
    if ((erro as { statusCode?: number }).statusCode === 429) {
      return reply.status(429).send({ message: 'Muitas requisicoes, aguarde um momento' })
    }
    // Qualquer outro erro -> 500 sem vazar detalhes internos.
    app.log.error(erro)
    return reply.status(500).send({ message: 'Erro interno no sandbox' })
  })

  // ── Health check / raiz ──
  app.get('/', async () => ({
    servico: 'Sandbox SEFAZ/ANTT - AMBIENTE DE TREINAMENTO',
    aviso: 'SEM VALOR FISCAL. Nao se comunica com SEFAZ, ANTT, prefeituras ou webservices oficiais.',
    documentos: ['NF-e', 'CT-e', 'MDF-e', 'NFS-e', 'CIOT', 'Vale-Pedagio'],
    status: 'ok',
  }))

  // ── Rotas dos documentos ──
  await app.register(rotasNfe)
  await app.register(rotasCte)
  await app.register(rotasMdfe)
  await app.register(rotasNfse)
  await app.register(rotasCiot)
  await app.register(rotasValePedagio)
  await app.register(rotasConsulta)
  await app.register(rotasArquivos)

  return app
}
