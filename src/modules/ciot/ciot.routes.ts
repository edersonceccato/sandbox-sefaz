// ─────────────────────────────────────────────
// Rotas do CIOT (ANTT).
//   POST /ciot/emitir     -> gera o CIOT (bloqueia se frete < piso minimo)
//   POST /ciot/cancelar   -> cancela (ate 24h antes do inicio do transporte)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirCiot, schemaCancelarCiot } from './ciot.schemas'
import { emitirCiot, cancelarCiot } from './ciot.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_CIOT, EXEMPLO_CANCELAR_CIOT } from '../../docs/exemplos'

export const rotasCiot: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/ciot/emitir',
    {
      schema: {
        tags: ['CIOT'],
        summary: 'Gerar CIOT (ANTT)',
        description: `
Gera um CIOT simulado. Diferente dos documentos fiscais, o campo \`xml\` da resposta traz o
**JSON de integracao no formato real da integradora ANTT** (e nao um XML); o \`pdfBase64\`
traz o **comprovante de operacao de transporte**.

Em \`dados\` voltam o **verificador** e a **senha** do CIOT.
O numero do CIOT vem em \`chaveAcesso\` — e ele que se informa em \`ciotRef\` na emissao do MDF-e.

**Validacoes reais aplicadas**
- CNPJ/CPF do contratante -> rejeicao **CIOT-100** · do contratado -> **CIOT-101**
- **Frete abaixo do piso minimo** (\`frete.pisoMinimo\`) **bloqueia a geracao** -> rejeicao **CIOT-102**
- Veiculo -> **CIOT-103** · rota (origem/destino) -> **CIOT-104** · forma de pagamento -> **CIOT-105**

\`inicioViagem\` (ISO 8601) e o que define o prazo de cancelamento.
Use \`_simular\` com qualquer codigo de \`GET /catalogos/ciot\`.
        `.trim(),
        body: schemaEmitirCiot,
        exemplo: EXEMPLO_EMITIR_CIOT,
        response: {
          200: schemaRespostaEmissao.describe('CIOT gerado (CIOT-000) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await emitirCiot(request.body)
      return reply.status(200).send(resposta)
    },
  )

  app.post(
    '/ciot/cancelar',
    {
      schema: {
        tags: ['CIOT'],
        summary: 'Cancelar CIOT',
        description: `
Cancela o CIOT informado.

**Regras**
- So pode ser cancelado **ate 24 horas antes do inicio da viagem** -> depois disso, rejeicao **CIOT-107**
- CIOT ja cancelado -> rejeicao **CIOT-108** · inexistente -> rejeicao **CIOT-106**
- Justificativa e opcional aqui (a ANTT nao exige o texto de 15 caracteres da SEFAZ)
        `.trim(),
        body: schemaCancelarCiot,
        exemplo: EXEMPLO_CANCELAR_CIOT,
        response: {
          200: schemaRespostaCancelamento.describe('Cancelamento efetuado (CIOT-001) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await cancelarCiot(request.body)
      return reply.status(200).send(resposta)
    },
  )
}
