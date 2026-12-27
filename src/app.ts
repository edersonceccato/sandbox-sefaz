// ─────────────────────────────────────────────
// Montagem da aplicacao Fastify: plugins, tratamento de erros
// e registro de todas as rotas dos documentos.
// ─────────────────────────────────────────────

import Fastify, { FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import { z, ZodError } from 'zod'
import { validatorCompiler, hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod'
import { BadRequest, ErroHttp } from './shared/erros/erros-http'
import { registrarDocumentacao } from './docs/openapi'

import { rotasNfe } from './modules/nfe/nfe.routes'
import { rotasNfce } from './modules/nfce/nfce.routes'
import { rotasCteos } from './modules/cteos/cteos.routes'
import { rotasCte } from './modules/cte/cte.routes'
import { rotasMdfe } from './modules/mdfe/mdfe.routes'
import { rotasNfse } from './modules/nfse/nfse.routes'
import { rotasCiot } from './modules/ciot/ciot.routes'
import { rotasValePedagio } from './modules/valepedagio/valepedagio.routes'
import { rotasConsulta } from './modules/consulta/consulta.routes'
import { rotasArquivos } from './modules/arquivos/arquivos.routes'

// Mensagens padrao de validacao em portugues.
z.config({
  ...z.locales.pt(),
  customError: (falha) => (falha.code === 'invalid_type' && falha.input === undefined ? 'Campo obrigatorio' : undefined),
})

export async function montarApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: true, bodyLimit: 5 * 1024 * 1024 })

  // ── Validacao das requisicoes pelos schemas Zod das rotas ──
  // O mesmo schema declarado na rota valida o payload E vira a documentacao
  // no Swagger (ver src/docs/openapi.ts).
  app.setValidatorCompiler(validatorCompiler)

  // ── Serializer "documental" ──
  // Os schemas de RESPOSTA existem so para documentar o contrato no OpenAPI.
  // Serializamos com JSON.stringify puro de proposito: assim nada e removido
  // nem quebra a resposta (ex.: Decimal do Prisma, campos extras em `dados`).
  app.setSerializerCompiler(() => (dados) => JSON.stringify(dados))

  await app.register(cors, { origin: true })
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' })

  // ── Documentacao (Swagger UI em /docs) ──
  // Registrada antes das rotas para conseguir enxergar todas elas.
  await registrarDocumentacao(app)

  // Caractere nulo (U+0000) e recusado pelo PostgreSQL: responde 400 em vez de 500.
  app.addHook('preValidation', async (request) => {
    const nulo = (v: unknown): boolean =>
      typeof v === 'string' ? v.includes('\0') : v !== null && typeof v === 'object' && Object.values(v).some(nulo)
    if (nulo(request.params) || nulo(request.body)) throw new BadRequest('Caractere nulo (U+0000) nao e permitido')
  })

  // ── Tratamento centralizado de erros ──
  app.setErrorHandler((erro, _request, reply) => {
    // Falha de validacao dos schemas Zod das rotas -> 400 com a lista de campos.
    if (hasZodFastifySchemaValidationErrors(erro)) {
      return reply.status(400).send({
        message: 'Dados invalidos',
        errors: erro.validation.map((falha) => ({
          campo: falha.instancePath.slice(1).replaceAll('/', '.') || '(raiz)',
          mensagem: falha.message,
        })),
      })
    }
    // Erro estrutural de schema (Zod) lancado fora das rotas -> 400.
    if (erro instanceof ZodError) {
      return reply.status(400).send({
        message: 'Dados invalidos',
        errors: erro.issues.map((e) => ({ campo: e.path.join('.'), mensagem: e.message })),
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
    // Erros 4xx do proprio Fastify (JSON malformado, Content-Type nao suportado,
    // corpo acima do limite) sao culpa da requisicao, nao do sandbox.
    const { statusCode } = erro as { statusCode?: number }
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.status(statusCode).send({ message: (erro as Error).message })
    }
    // Qualquer outro erro -> 500 sem vazar detalhes internos.
    app.log.error(erro)
    return reply.status(500).send({ message: 'Erro interno no sandbox' })
  })

  // ── Health check / raiz ──
  app.get(
    '/',
    {
      schema: {
        tags: ['Sandbox'],
        summary: 'Health check do sandbox',
        description: 'Confirma que a API esta no ar e lembra que o ambiente e de treinamento. Use para monitoramento.',
        response: {
          200: z.object({
            servico: z.string().describe('Nome do servico'),
            aviso: z.string().describe('Aviso de ambiente de treinamento'),
            documentos: z.array(z.string()).describe('Documentos suportados pelo sandbox'),
            documentacao: z.string().describe('Caminho do Swagger UI'),
            status: z.literal('ok').describe('Sempre "ok" quando a API responde'),
          }),
        },
      },
    },
    async () => ({
      servico: 'Sandbox SEFAZ/ANTT - AMBIENTE DE TREINAMENTO',
      aviso: 'SEM VALOR FISCAL. Nao se comunica com SEFAZ, ANTT, prefeituras ou webservices oficiais.',
      documentos: ['NF-e', 'NFC-e', 'CT-e', 'CT-e OS', 'MDF-e', 'NFS-e', 'CIOT', 'Vale-Pedagio'],
      documentacao: '/docs',
      status: 'ok' as const,
    }),
  )

  // ── Rotas dos documentos ──
  await app.register(rotasNfe)
  await app.register(rotasNfce)
  await app.register(rotasCte)
  await app.register(rotasCteos)
  await app.register(rotasMdfe)
  await app.register(rotasNfse)
  await app.register(rotasCiot)
  await app.register(rotasValePedagio)
  await app.register(rotasConsulta)
  await app.register(rotasArquivos)

  return app
}
