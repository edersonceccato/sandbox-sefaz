// ─────────────────────────────────────────────
// Rotas do CT-e (modelo 57).
//   POST /cte/emitir     -> emite (todos os tpCTe/tpServico)
//   POST /cte/cancelar   -> cancela (prazo 7 dias + bloqueio por MDF-e ativo)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirCte, schemaCancelarCte } from './cte.schemas'
import { emitirCte, cancelarCte } from './cte.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_CTE, EXEMPLO_CANCELAR_CTE } from '../../docs/exemplos'

export const rotasCte: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/cte/emitir',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Emitir CT-e (modelo 57)',
        description: `
Emite um CT-e simulado e devolve o **XML no layout oficial** (\`cteProc\`), o **DACTE em PDF**
(base64) e os links de download em \`arquivos\`.

**Tipos suportados**
- \`tpCTe\`: \`0\` Normal · \`1\` Complemento de Valores · \`2\` Anulacao · \`3\` Substituto
- \`tpServico\`: \`0\` Normal · \`1\` Subcontratacao · \`2\` Redespacho · \`3\` Redespacho Intermediario · \`4\` Multimodal

**Validacoes reais aplicadas**
- CNPJ do emitente (modulo 11) -> rejeicao **207**
- \`tpCTe\` 1/2/3 exigem \`chaveReferenciada\` de um CT-e **existente no sandbox** ->
  rejeicoes **320** (complemento), **321** (anulacao), **319** (substituto), **494** (referencia inexistente)

**Detalhes**
- \`numero\` e opcional: sem ele, o sandbox atribui o proximo numero da serie (por CNPJ + serie).
- Em \`documentos\` da para informar containers (\`infUnidCarga\`) e unidade de transporte com lacres.
- Use \`_simular\` com qualquer cStat de \`GET /catalogos/cte\`.

> Rejeicao volta com **HTTP 200** e \`sucesso: false\`.
        `.trim(),
        body: schemaEmitirCte,
        exemplo: EXEMPLO_EMITIR_CTE,
        response: {
          200: schemaRespostaEmissao.describe('CT-e autorizado (cStat 100) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await emitirCte(request.body)
      return reply.status(200).send(resposta)
    },
  )

  app.post(
    '/cte/cancelar',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Cancelar CT-e (evento 110111)',
        description: `
Registra o evento de cancelamento e guarda o XML \`procEventoCTe\`
(baixe em \`GET /documentos/{chave}/evento\`).

**Regra critica: CT-e x MDF-e**
Se existir um **MDF-e AUTORIZADO** transportando este CT-e, o cancelamento e **bloqueado**
com a rejeicao **528**. So libera depois de **encerrar o MDF-e** (\`POST /mdfe/encerrar\`, evento 132).

**Demais regras**
- Prazo de **7 dias (168h)** a partir da emissao -> fora do prazo, rejeicao **220**
- Justificativa obrigatoria, de **15 a 255 caracteres** -> rejeicao **595**
- CT-e ja cancelado -> rejeicao **218** · CT-e inexistente -> rejeicao **217**
        `.trim(),
        body: schemaCancelarCte,
        exemplo: EXEMPLO_CANCELAR_CTE,
        response: {
          200: schemaRespostaCancelamento.describe('Cancelamento homologado (101), bloqueado por MDF-e ativo (528) ou outra rejeicao'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await cancelarCte(request.body)
      return reply.status(200).send(resposta)
    },
  )
}
