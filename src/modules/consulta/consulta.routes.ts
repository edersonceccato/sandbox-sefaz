// ─────────────────────────────────────────────
// Rotas de consulta e apoio ao treinamento.
//   GET /documentos            -> lista documentos (filtro por ?tipo=)
//   GET /documentos/:chave     -> consulta um documento pela chave/id
//   GET /catalogos             -> lista os catalogos disponiveis
//   GET /catalogos/:tipo       -> mostra todos os codigos de um documento
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { NaoEncontrado } from '../../shared/erros/erros-http'
import { Catalogo } from '../../catalogos/tipos'
import { CATALOGO_NFE } from '../../catalogos/nfe'
import { CATALOGO_CTE } from '../../catalogos/cte'
import { CATALOGO_MDFE } from '../../catalogos/mdfe'
import { CATALOGO_NFSE } from '../../catalogos/nfse'
import { CATALOGO_CIOT } from '../../catalogos/ciot'
import { CATALOGO_VP } from '../../catalogos/valepedagio'

const CATALOGOS: Record<string, Catalogo> = {
  nfe: CATALOGO_NFE,
  cte: CATALOGO_CTE,
  mdfe: CATALOGO_MDFE,
  nfse: CATALOGO_NFSE,
  ciot: CATALOGO_CIOT,
  'vale-pedagio': CATALOGO_VP,
}

export async function rotasConsulta(app: FastifyInstance) {
  // Lista documentos (opcionalmente por tipo).
  app.get('/documentos', async (request) => {
    const { tipo } = request.query as { tipo?: string }
    const documentos = await documentosRepo.listar(tipo?.toUpperCase())
    return { total: documentos.length, documentos }
  })

  // Consulta um documento pela chave/identificador.
  app.get('/documentos/:chave', async (request) => {
    const { chave } = request.params as { chave: string }
    const documento = await documentosRepo.buscarPorChave(chave)
    if (!documento) throw new NaoEncontrado('Documento nao encontrado na base do sandbox')
    return documento
  })

  // Lista os catalogos disponiveis.
  app.get('/catalogos', async () => {
    return {
      catalogos: Object.keys(CATALOGOS),
      dica: 'Use GET /catalogos/:tipo para ver todos os codigos. Ex.: /catalogos/cte',
    }
  })

  // Mostra os codigos de um catalogo (util para o campo _simular).
  app.get('/catalogos/:tipo', async (request) => {
    const { tipo } = request.params as { tipo: string }
    const catalogo = CATALOGOS[tipo.toLowerCase()]
    if (!catalogo) throw new NaoEncontrado(`Catalogo '${tipo}' nao existe`)
    return { tipo, total: Object.keys(catalogo).length, codigos: catalogo }
  })
}
