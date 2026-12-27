// ─────────────────────────────────────────────
// Rotas de consulta e apoio ao treinamento.
//   GET /documentos            -> lista documentos (filtro por ?tipo=)
//   GET /documentos/:chave     -> consulta um documento pela chave/id
//   GET /catalogos             -> lista os catalogos disponiveis
//   GET /catalogos/:tipo       -> mostra todos os codigos de um documento
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { eventosRepo } from '../../shared/repositorio/eventos.repository'
import { encerrarCiotVencido } from '../ciot/ciot.service'
import { NaoEncontrado } from '../../shared/erros/erros-http'
import { schemaDocumento, schemaEvento, schemaCodigoCatalogo, schemaErro } from '../../shared/schemas/respostas'
import { Catalogo } from '../../catalogos/tipos'
import { CATALOGO_NFE } from '../../catalogos/nfe'
import { CATALOGO_CTE } from '../../catalogos/cte'
import { CATALOGO_MDFE } from '../../catalogos/mdfe'
import { CATALOGO_NFSE } from '../../catalogos/nfse'
import { CATALOGO_CIOT } from '../../catalogos/ciot'
import { CATALOGO_VP } from '../../catalogos/valepedagio'

const CATALOGOS: Record<string, Catalogo> = {
  nfe: CATALOGO_NFE,
  nfce: CATALOGO_NFE,
  cte: CATALOGO_CTE,
  cteos: CATALOGO_CTE,
  mdfe: CATALOGO_MDFE,
  nfse: CATALOGO_NFSE,
  ciot: CATALOGO_CIOT,
  'vale-pedagio': CATALOGO_VP,
}

// Aceita o tipo em qualquer caixa (?tipo=cte ou ?tipo=CTE) e normaliza.
const schemaTipoDocumento = z.preprocess(
  (valor) => (typeof valor === 'string' ? valor.toUpperCase() : valor),
  z.enum(['NFE', 'NFCE', 'CTE', 'CTEOS', 'MDFE', 'NFSE', 'CIOT', 'VALEPEDAGIO']).optional(),
)

export const rotasConsulta: FastifyPluginAsyncZod = async (app) => {
  // Lista documentos (opcionalmente por tipo).
  app.get(
    '/documentos',
    {
      schema: {
        tags: ['Consulta'],
        summary: 'Listar documentos emitidos no sandbox',
        description: `
Lista os documentos gravados no sandbox, **mais recentes primeiro** (limite de 200).
Filtre por tipo com \`?tipo=CTE\`.

Cada item traz o XML e o PDF em base64 — para so baixar o arquivo, use as rotas de
**Arquivos** (\`/documentos/{chave}/pdf\`, \`/documentos/{chave}/xml\`).
        `.trim(),
        querystring: z.object({
          tipo: schemaTipoDocumento.describe('Filtra por tipo de documento (opcional). Aceita maiusculas ou minusculas'),
        }),
        response: {
          200: z.object({
            total: z.number().int().describe('Quantidade de documentos retornados'),
            documentos: z.array(schemaDocumento),
          }),
        },
      },
    },
    async (request) => {
      const { tipo } = request.query
      const documentos = await documentosRepo.listar(tipo)
      return { total: documentos.length, documentos }
    },
  )

  // Consulta um documento pela chave/identificador.
  app.get(
    '/documentos/:chave',
    {
      schema: {
        tags: ['Consulta'],
        summary: 'Consultar um documento pela chave',
        description: `
Devolve o documento completo: status atual, cStat, protocolo, XML, PDF em base64,
XML do evento (se houver), payload original e os documentos vinculados (no caso do MDF-e).
        `.trim(),
        params: z.object({
          chave: z
            .string()
            .describe('Chave de acesso de 44 digitos (NF-e/CT-e/MDF-e) ou identificador proprio (CIOT, codigo do Vale-Pedagio, chave da NFS-e)'),
        }),
        response: {
          200: schemaDocumento,
          404: schemaErro.describe('Documento nao encontrado na base do sandbox'),
        },
      },
    },
    async (request) => {
      const { chave } = request.params
      await encerrarCiotVencido(chave) // CIOT fora do prazo ja aparece ENCERRADO
      const documento = await documentosRepo.buscarPorChave(chave)
      if (!documento) throw new NaoEncontrado('Documento nao encontrado na base do sandbox')
      return documento
    },
  )

  // Lista os eventos registrados no documento.
  app.get(
    '/documentos/:chave/eventos',
    {
      schema: {
        tags: ['Consulta'],
        summary: 'Listar os eventos de um documento',
        description: 'Carta de correcao, comprovante de entrega, inclusao de condutor etc., do mais antigo ao mais novo. O cancelamento e o encerramento do MDF-e ficam em `GET /documentos/{chave}/evento`.',
        params: z.object({ chave: z.string().describe('Chave de acesso ou identificador proprio') }),
        response: {
          200: z.object({ total: z.number().int(), eventos: z.array(schemaEvento) }),
          404: schemaErro.describe('Documento nao encontrado na base do sandbox'),
        },
      },
    },
    async (request) => {
      const { chave } = request.params
      await encerrarCiotVencido(chave)
      const documento = await documentosRepo.buscarPorChave(chave)
      if (!documento) throw new NaoEncontrado('Documento nao encontrado na base do sandbox')
      const eventos = await eventosRepo.listar(documento.id)
      return { total: eventos.length, eventos }
    },
  )

  // Lista os catalogos disponiveis.
  app.get(
    '/catalogos',
    {
      schema: {
        tags: ['Consulta'],
        summary: 'Listar os catalogos de codigos disponiveis',
        description: 'Mostra quais catalogos existem. Cada catalogo tem os codigos reais (cStat) daquele documento.',
        response: {
          200: z.object({
            catalogos: z.array(z.string()).describe('Tipos aceitos em GET /catalogos/{tipo}'),
            dica: z.string(),
          }),
        },
      },
    },
    async () => {
      return {
        catalogos: Object.keys(CATALOGOS),
        dica: 'Use GET /catalogos/:tipo para ver todos os codigos. Ex.: /catalogos/cte',
      }
    },
  )

  // Mostra os codigos de um catalogo (util para o campo _simular).
  app.get(
    '/catalogos/:tipo',
    {
      schema: {
        tags: ['Consulta'],
        summary: 'Listar todos os codigos de um documento',
        description: `
Devolve **todos os codigos reais** daquele documento (cStat da SEFAZ, E-code da NFS-e,
CIOT-xxx, VP-xxx) com a mensagem oficial e se e sucesso ou rejeicao.

E daqui que sai o valor do campo \`_simular\` das rotas de emissao/cancelamento.
        `.trim(),
        params: z.object({
          // Aceita em qualquer caixa (/catalogos/CTE tambem funciona).
          tipo: z
            .preprocess(
              (valor) => (typeof valor === 'string' ? valor.toLowerCase() : valor),
              z.enum(['nfe', 'nfce', 'cte', 'cteos', 'mdfe', 'nfse', 'ciot', 'vale-pedagio']),
            )
            .describe('Documento cujo catalogo sera listado'),
        }),
        response: {
          200: z.object({
            tipo: z.string(),
            total: z.number().int().describe('Quantidade de codigos no catalogo'),
            codigos: z.record(z.string(), schemaCodigoCatalogo).describe('Mapa codigo -> { cstat, mensagem, sucesso }'),
          }),
          404: schemaErro.describe('Catalogo inexistente'),
        },
      },
    },
    async (request) => {
      const { tipo } = request.params
      const catalogo = CATALOGOS[tipo.toLowerCase()]
      if (!catalogo) throw new NaoEncontrado(`Catalogo '${tipo}' nao existe`)
      return { tipo, total: Object.keys(catalogo).length, codigos: catalogo }
    },
  )
}
