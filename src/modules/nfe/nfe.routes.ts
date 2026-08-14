// ─────────────────────────────────────────────
// Rotas da NF-e (modelo 55).
//   POST /nfe/emitir     -> emite (autoriza ou rejeita com cStat real)
//   POST /nfe/cancelar   -> cancela (valida prazo de 24h)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirNfe, schemaCancelarNfe } from './nfe.schemas'
import { emitirNfe, cancelarNfe } from './nfe.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_NFE, EXEMPLO_CANCELAR_NFE } from '../../docs/exemplos'

export const rotasNfe: FastifyPluginAsyncZod = async (app) => {
  // Emissao de NF-e
  app.post(
    '/nfe/emitir',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Emitir NF-e (modelo 55)',
        description: `
Emite uma NF-e simulada e devolve o **XML no layout oficial** (\`nfeProc\`), o **DANFE em PDF**
(base64) e os links de download em \`arquivos\`.

**Validacoes reais aplicadas**
- CNPJ do emitente (modulo 11) -> rejeicao **207**
- CNPJ/CPF do destinatario -> rejeicao **208** / **237**
- NF-e Complementar (\`finNFe=2\`) exige \`chaveReferenciada\` -> rejeicao **254**

**Detalhes**
- \`numero\` e opcional: sem ele, o sandbox atribui o proximo numero da serie (por CNPJ + serie).
- \`itens\` e opcional: sem itens, e criado um item unico com o \`valorTotal\`.
- Use \`_simular\` com qualquer cStat de \`GET /catalogos/nfe\` para forcar o retorno (ex.: \`"301"\` Uso Denegado).

> Rejeicao volta com **HTTP 200** e \`sucesso: false\`.
        `.trim(),
        body: schemaEmitirNfe,
        exemplo: EXEMPLO_EMITIR_NFE,
        response: {
          200: schemaRespostaEmissao.describe('NF-e autorizada (cStat 100) ou rejeitada (sucesso=false)'),
          400: schemaErro.describe('Payload invalido ou codigo _simular inexistente no catalogo'),
        },
      },
    },
    async (request, reply) => {
      const resposta = await emitirNfe(request.body)
      return reply.status(200).send(resposta)
    },
  )

  // Cancelamento de NF-e
  app.post(
    '/nfe/cancelar',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Cancelar NF-e (evento 110111)',
        description: `
Registra o evento de cancelamento e guarda o XML \`procEventoNFe\`
(baixe em \`GET /documentos/{chave}/evento\`).

**Regras**
- Prazo de **24 horas** a partir da emissao -> fora do prazo, rejeicao **220**
- Justificativa obrigatoria, de **15 a 255 caracteres** -> rejeicao **595**
- NF-e ja cancelada -> rejeicao **218** · NF-e inexistente -> rejeicao **217**
        `.trim(),
        body: schemaCancelarNfe,
        exemplo: EXEMPLO_CANCELAR_NFE,
        response: {
          200: schemaRespostaCancelamento.describe('Cancelamento homologado (101) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await cancelarNfe(request.body)
      return reply.status(200).send(resposta)
    },
  )
}
