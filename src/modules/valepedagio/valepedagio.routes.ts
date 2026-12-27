// ─────────────────────────────────────────────
// Rotas do Vale-Pedagio Obrigatorio (ANTT).
//   POST /vale-pedagio/emitir     -> emite (bloqueia pagamento em especie)
//   POST /vale-pedagio/cancelar   -> cancela
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirVp, schemaCancelarVp } from './valepedagio.schemas'
import { emitirValePedagio, cancelarValePedagio } from './valepedagio.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_VP, EXEMPLO_CANCELAR_VP } from '../../docs/exemplos'

export const rotasValePedagio: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/vale-pedagio/emitir',
    {
      schema: {
        tags: ['Vale-Pedagio'],
        summary: 'Emitir Vale-Pedagio Obrigatorio (ANTT)',
        description: `
Emite um Vale-Pedagio Obrigatorio simulado. O campo \`xml\` da resposta traz o **JSON de
integracao no formato real da integradora ANTT**; o \`pdfBase64\` traz o **comprovante do VPO**.

O codigo do vale vem em \`chaveAcesso\` — e ele que se informa em \`valePedagioRef\`
na emissao do MDF-e.

**Validacoes reais aplicadas**
- \`formaPagamento\` so aceita os modelos habilitados pela ANTT: **TAG**, **OCR** ou **LEITURA DE PLACA**.
  Especie, cartao e cupom (extintos em 31/12/2024) -> rejeicao **VP-103**
- Deve ser fornecido **ate o embarque**: se \`dataEmbarque\` ja passou -> rejeicao **VP-102**
- CNPJ do contratante -> **VP-100** · documento do transportador -> **VP-101**
- Veiculo/eixos -> **VP-104** · rota -> **VP-105** · valor -> **VP-106**

Os codigos \`VP-xxx\` sao **proprios deste sandbox** (nao ha tabela oficial conhecida).
Use \`_simular\` com qualquer codigo de \`GET /catalogos/vale-pedagio\`.
        `.trim(),
        body: schemaEmitirVp,
        exemplo: EXEMPLO_EMITIR_VP,
        response: {
          200: schemaRespostaEmissao.describe('Vale-Pedagio emitido (VP-000) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await emitirValePedagio(request.body)
      return reply.status(200).send(resposta)
    },
  )

  app.post(
    '/vale-pedagio/cancelar',
    {
      schema: {
        tags: ['Vale-Pedagio'],
        summary: 'Cancelar Vale-Pedagio',
        description: `
Cancela o Vale-Pedagio pelo codigo informado na emissao.

**Regras**
- Vale ja cancelado -> rejeicao **VP-108** · inexistente -> rejeicao **VP-107**
- Justificativa e opcional
        `.trim(),
        body: schemaCancelarVp,
        exemplo: EXEMPLO_CANCELAR_VP,
        response: {
          200: schemaRespostaCancelamento.describe('Cancelamento efetuado (VP-001) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await cancelarValePedagio(request.body)
      return reply.status(200).send(resposta)
    },
  )
}
