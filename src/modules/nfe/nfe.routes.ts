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

**Rejeicoes reais aplicadas** (MOC 7.0 Anexo I e NT 2025.002)
- Emitente: CNPJ **207**, CPF **401**, serie **244**/**495**/**503**, municipio **272**/**273**, IE **229**/**209**/**554**
- Destinatario: CNPJ **208**, CPF **237**, nome **724**, endereco **726**, municipio **274**/**275**, IE **210**/**805**
- Itens: NCM **777**/**471**, CFOP **770**/**518**/**519**/**731**/**732**/**733**, valor x quantidade **629**
- Total diferente da soma dos itens (tolerancia de R$ 0,50) -> **610**
- Complementar (\`finNFe=2\`): sem \`chaveReferenciada\` **254**, outro emitente **269**, nota inexistente **267** ou cancelada **686**
- Devolucao (\`finNFe=4\`): sem referencia **321**, CFOP que nao e de devolucao **327**, valor maior que o original **545**
- Numero ja usado **204** (ou **218**, se a nota foi cancelada)

**Detalhes**
- \`numero\` e opcional: sem ele, o sandbox atribui o proximo numero da serie (por CNPJ + serie).
- \`itens\` e opcional: sem itens, e criado um item unico com o \`valorTotal\`.
- \`cfop\` e opcional: sem ele, sai pela operacao (ex.: 5102 interna, 6102 interestadual, 5202 devolucao).
- \`idDest\` e opcional: sem ele, e deduzido das UFs do emitente e do destinatario.
- Endereco completo do emitente e do destinatario e obrigatorio no schema XML: campo ausente volta **400**.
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
- Prazo de **24 horas** a partir da autorizacao -> fora do prazo, rejeicao **501**
- Justificativa obrigatoria, de **15 a 255 caracteres** -> rejeicao **493** (schema do evento)
- NF-e ja cancelada -> rejeicao **573** (duplicidade de evento)
- Chave inexistente **494**, com DV errado **236** ou de outro modelo **618**
- NF-e com CT-e ou MDF-e nao cancelado -> rejeicao **690**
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
