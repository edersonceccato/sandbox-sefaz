// ─────────────────────────────────────────────
// Rotas do CIOT (ANTT).
//   POST /ciot/emitir     -> gera o CIOT (bloqueia se frete < piso minimo)
//   POST /ciot/cancelar   -> cancela (ate 24h antes do inicio do transporte)
//   POST /ciot/encerrar   -> encerra (ate 5 dias do termino previsto)
//   POST /ciot/retificar  -> retifica (so carga fracionada, ate o encerramento)
//   GET  /ciot/piso-minimo -> calcula o piso minimo de frete pela tabela da ANTT
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirCiot, schemaCancelarCiot, schemaEncerrarCiot, schemaRetificarCiot, schemaPisoMinimo, schemaRespostaPisoMinimo } from './ciot.schemas'
import { calcularPisoMinimo } from './ciot.piso'
import { emitirCiot, cancelarCiot, encerrarCiot, retificarCiot } from './ciot.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaRespostaEvento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_CIOT, EXEMPLO_CANCELAR_CIOT, EXEMPLO_ENCERRAR_CIOT, EXEMPLO_RETIFICAR_CIOT } from '../../docs/exemplos'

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
- **Frete abaixo do piso minimo** **bloqueia a geracao** -> rejeicao **CIOT-102**. O piso e calculado pela tabela da ANTT com
  \`distanciaKm\`, \`veiculo.eixos\` e \`carga.tipoCarga\` (e volta em \`dados.pisoMinimo\`); sem esses tres, vale o \`frete.pisoMinimo\` informado.
  So na carga lotacao (\`tipoOperacao\` 1, o padrao); a fracionada (2) nao passa por essa validacao
- Veiculo nao informado -> **CIOT-103** · placa fora do padrao antigo/Mercosul -> **CIOT-205**
- Rota (origem/destino) vazia -> **CIOT-104** · forma de pagamento vazia -> **CIOT-105**
- Dinheiro, cheque ou "outros" para contratado TAC (CPF) -> **CIOT-204**
- Inicio da viagem antes de hoje -> **CIOT-208** · mais de 30 dias a frente -> **CIOT-271**
- Com \`fimViagem\` (termino previsto, opcional): antes do inicio -> **CIOT-270** · mais de 90 dias depois dele -> **CIOT-234**
- Peso zerado -> **CIOT-226** · frete zerado -> **CIOT-319**

\`inicioViagem\` (ISO 8601, em UTC ou com fuso, ex.: \`-03:00\`) tambem define o prazo de cancelamento.

**Sobre os codigos**: \`CIOT-000\` a \`CIOT-110\` sao **proprios deste sandbox**; os \`CIOT-2xx/3xx\` trazem o
**codigo oficial da ANTT** depois do prefixo (DCS do web service PEF v1.2).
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
- CIOT ja cancelado -> rejeicao **CIOT-108** · ja encerrado -> **CIOT-109** · inexistente -> rejeicao **CIOT-106**
- Motivo (\`justificativa\`, ate 500 caracteres) e obrigatorio -> sem ele, rejeicao **CIOT-229** (nao ha o minimo de 15 caracteres da SEFAZ)
- \`ciot\` aceita os 12 digitos ou os 16 do leiaute da ANTT (CIOT + verificador)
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

  app.post(
    '/ciot/encerrar',
    {
      schema: {
        tags: ['CIOT'],
        summary: 'Encerrar CIOT',
        description: `
Declara que a operacao de transporte terminou. O CIOT passa a **ENCERRADO** e nao pode mais ser cancelado nem retificado.

**Regras** (Portaria SUROC 6/2026 e DCS da ANTT)
- Prazo: ate **5 dias** depois do \`fimViagem\` informado na emissao. Passado o prazo, o CIOT e **encerrado
  automaticamente** e a chamada volta **CIOT-109**. Sem \`fimViagem\`, nao ha prazo no sandbox
- Antes do dia de inicio da viagem -> **CIOT-263**
- \`pesoKg\` (peso transportado) e obrigatorio na carga lotacao -> **CIOT-239** · e vedado na fracionada -> **CIOT-274** · zerado -> **CIOT-226**
- Ja encerrado -> **CIOT-109** · cancelado -> **CIOT-108** · inexistente -> **CIOT-106**

O campo \`xml\` traz o **JSON de retorno** no leiaute da ANTT.
        `.trim(),
        body: schemaEncerrarCiot,
        exemplo: EXEMPLO_ENCERRAR_CIOT,
        response: {
          200: schemaRespostaEvento.describe('Encerramento efetuado (CIOT-002) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await encerrarCiot(request.body)),
  )

  app.post(
    '/ciot/retificar',
    {
      schema: {
        tags: ['CIOT'],
        summary: 'Retificar CIOT de carga fracionada',
        description: `
Corrige o **valor do frete** e/ou o **peso da carga** de um CIOT ja gerado. O comprovante em PDF e refeito.

**Regras** (Portaria SUROC 6/2026 e DCS da ANTT)
- So carga **fracionada** (\`tipoOperacao\` 2) -> na lotacao, rejeicao **CIOT-320**
- Ate o encerramento da operacao -> depois, **CIOT-109** · cancelado -> **CIOT-108** · inexistente -> **CIOT-106**
- Frete zerado -> **CIOT-319** · peso zerado -> **CIOT-226**
- Trocar o veiculo exige um CIOT novo

O campo \`xml\` traz o **JSON de retorno** no leiaute da ANTT.
        `.trim(),
        body: schemaRetificarCiot,
        exemplo: EXEMPLO_RETIFICAR_CIOT,
        response: {
          200: schemaRespostaEvento.describe('Retificacao efetuada (CIOT-003) ou rejeitada (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await retificarCiot(request.body)),
  )

  app.get(
    '/ciot/piso-minimo',
    {
      schema: {
        tags: ['CIOT'],
        summary: 'Calcular o piso minimo de frete (ANTT)',
        description: `
Aplica a Resolucao ANTT 5.867/2020 com os coeficientes da **Portaria SUROC 22/2026**: \`distancia x CCD + CC\`.

- \`tipoCarga\`: 1 granel solido, 2 granel liquido, 3 frigorificada, 4 conteinerizada, 5 carga geral, 6 neogranel, 7 a 11 perigosas (granel solido, granel liquido, frigorificada, conteinerizada, carga geral), 12 granel pressurizada
- \`altoDesempenho\` e \`apenasTracao\` escolhem a tabela (A, B, C ou D)
- Quantidade de eixos sem coeficiente usa a imediatamente inferior (ou a superior, se nao houver)
- \`retornoVazioKm\` soma 92% do CCD por quilometro. Pedagio, lucro e tributos nao entram no piso
        `.trim(),
        querystring: schemaPisoMinimo,
        response: { 200: schemaRespostaPisoMinimo, 400: schemaErro },
      },
    },
    async (request) => calcularPisoMinimo(request.query),
  )
}
