// ─────────────────────────────────────────────
// Rotas da NFC-e (modelo 65).
//   POST /nfce/emitir     -> emite (autoriza ou rejeita com cStat real)
//   POST /nfce/cancelar   -> cancela (prazo de 30 minutos)
//   POST /nfce/cancelar-substituicao -> cancela a nota trocada por outra emitida em contingencia
//   POST /nfce/inutilizar -> inutiliza uma faixa de numeracao
//   GET  /nfce/status     -> status do servico (107, 108, 109)
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaErro, schemaRespostaCancelamento, schemaRespostaEmissao } from '../../shared/schemas/respostas'
import { schemaCancelarNfe, schemaConsultaStatusNfe, schemaInutilizar, schemaRespostaInutilizacao, schemaRespostaStatusNfe } from '../nfe/nfe.schemas'
import { inutilizarNumeracao } from '../nfe/nfe.inutilizacao'
import { consultarStatusNfe } from '../nfe/nfe.eventos'
import { schemaCancelarSubstituicaoNfce, schemaEmitirNfce } from './nfce.schemas'
import { cancelarNfce, cancelarNfcePorSubstituicao, emitirNfce } from './nfce.service'
import { EXEMPLO_EMITIR_NFCE, EXEMPLO_CANCELAR_NFCE, EXEMPLO_CANCELAR_SUBSTITUICAO_NFCE, EXEMPLO_INUTILIZAR } from '../../docs/exemplos'

export const rotasNfce: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/nfce/emitir',
    {
      schema: {
        tags: ['NFC-e'],
        summary: 'Emitir NFC-e (modelo 65)',
        description: `
Emite uma NFC-e simulada e devolve o **XML no layout oficial** (\`nfeProc\`, com \`infNFeSupl\`), o **DANFE NFC-e**
em bobina de 80 mm e os links de download. O QR Code usa a **versao 3** (NT 2025.001), que dispensa o CSC.

As regras de emitente, itens, impostos e totais sao as da NF-e (\`POST /nfe/emitir\`). Alem delas:
- So venda presencial, interna e a consumidor final: **706**, **707**, **715**, **716**, **717**, **785** e sem nota referenciada **708**
- Consumidor: igual ao emitente **220**, com inscricao estadual **789**; acima de R$ 10.000,00, sem CPF/CNPJ **750**, nome **751** ou endereco **752**
- Total acima de R$ 200.000,00 -> **780**. Com frete -> **753**
- CFOP que a NFC-e nao aceita **725**/**374**; CST **766**/**382**/**381**; CSOSN **383**/**386**/**385**; com IPI **742**; com DIFAL **807**
- Pagamento: duplicata **857**, sem pagamento **899**, outros **436**, cartao ou PIX sem o grupo \`cartao\` **391**, integrado sem CNPJ e
  autorizacao **392**, CNPJ invalido **437**, pago a menos **865**, a mais sem troco **866**, troco errado **869**

\`contingencia\` emite em **contingencia off-line** (\`tpEmis\` 9, com \`dhCont\` e \`xJust\`): entrada no futuro **558**, ha mais de 30 dias **569**.
O QR Code off-line leva um hash no lugar da assinatura digital, porque o sandbox nao tem certificado.

\`destinatario\` e opcional: sem ele, o cupom sai como consumidor nao identificado.

> Rejeicao volta com **HTTP 200** e \`sucesso: false\`.
        `.trim(),
        body: schemaEmitirNfce,
        exemplo: EXEMPLO_EMITIR_NFCE,
        response: {
          200: schemaRespostaEmissao.describe('NFC-e autorizada (cStat 100) ou rejeitada (sucesso=false)'),
          400: schemaErro.describe('Payload invalido ou codigo _simular inexistente no catalogo'),
        },
      },
    },
    async (request, reply) => reply.status(200).send(await emitirNfce(request.body)),
  )

  app.post(
    '/nfce/cancelar',
    {
      schema: {
        tags: ['NFC-e'],
        summary: 'Cancelar NFC-e (evento 110111)',
        description: `
**Regras**
- Prazo de **30 minutos** a partir da autorizacao (Ajuste SINIEF 19/16; cada UF pode reduzir) -> fora do prazo, rejeicao **501**
- Justificativa de **15 a 255 caracteres** -> rejeicao **493** (schema do evento)
- NFC-e ja cancelada -> rejeicao **573**. Chave inexistente **494**, com DV errado **236** ou de outro modelo **618**
- A NFC-e nao aceita carta de correcao (**784**).
        `.trim(),
        body: schemaCancelarNfe,
        exemplo: EXEMPLO_CANCELAR_NFCE,
        response: { 200: schemaRespostaCancelamento.describe('Cancelamento homologado (101) ou rejeitado (sucesso=false)'), 400: schemaErro },
      },
    },
    async (request, reply) => reply.status(200).send(await cancelarNfce(request.body)),
  )

  app.post(
    '/nfce/cancelar-substituicao',
    {
      schema: {
        tags: ['NFC-e'],
        summary: 'Cancelar NFC-e por substituicao (evento 110112)',
        description: `
Para quando a NFC-e ficou sem resposta, a loja emitiu outra em **contingencia** para a mesma venda e depois descobriu que a
primeira tinha sido autorizada. Informe a primeira em \`chaveAcesso\` e a emitida em contingencia em \`chaveSubstituta\`.

**Regras**
- Prazo de **168 horas** (7 dias) -> **501**. Justificativa de 15 a 255 caracteres -> **493**. NFC-e ja cancelada -> **580**
- A nota a cancelar precisa ser de emissao normal (**920**) e a substituta, de contingencia (**921**)
- Chave da substituta invalida **910**, incorreta **911**, inexistente **912** ou cancelada **913**
- Substituta emitida mais de 2 horas depois **914**
- As duas notas precisam ter o mesmo total **915**, ICMS **916**, consumidor **917**, quantidade de itens **918** e itens **919**
        `.trim(),
        body: schemaCancelarSubstituicaoNfce,
        exemplo: EXEMPLO_CANCELAR_SUBSTITUICAO_NFCE,
        response: { 200: schemaRespostaCancelamento.describe('Cancelamento homologado (101) ou rejeitado (sucesso=false)'), 400: schemaErro },
      },
    },
    async (request, reply) => reply.status(200).send(await cancelarNfcePorSubstituicao(request.body)),
  )

  app.post(
    '/nfce/inutilizar',
    {
      schema: {
        tags: ['NFC-e'],
        summary: 'Inutilizar numeracao da NFC-e',
        description: `
Avisa a SEFAZ que uma faixa de numeros nao sera usada (falha na sequencia). Devolve o XML \`ProcInutNFe\`.

**Regras**
- Numero ja emitido na faixa, mesmo cancelado -> **241**. Faixa identica a um pedido anterior **563**; com algum numero ja inutilizado **256**
- Faixa inicial maior que a final **224**. Mais de 10.000 numeros **201**
- Ano maior que o atual **453** ou menor que 2006 **454**. Serie 910 a 969, de pessoa fisica **266**
- CNPJ invalido **207**. Justificativa fora de 15 a 255 caracteres **215**

Depois disso, emitir com um numero da faixa da **206**, e a numeracao automatica pula a faixa.
        `.trim(),
        body: schemaInutilizar,
        exemplo: EXEMPLO_INUTILIZAR,
        response: { 200: schemaRespostaInutilizacao.describe('Inutilizacao homologada (102) ou rejeitada (sucesso=false)'), 400: schemaErro },
      },
    },
    async (request, reply) => reply.status(200).send(await inutilizarNumeracao(request.body, '65')),
  )

  app.get(
    '/nfce/status',
    {
      schema: {
        tags: ['NFC-e'],
        summary: 'Consultar o status do servico da NFC-e',
        description: 'Mesmo servico da NF-e (`NFeStatusServico4`): devolve **107**, ou **108**/**109** com `?_simular=`.',
        querystring: schemaConsultaStatusNfe,
        response: { 200: schemaRespostaStatusNfe, 400: schemaErro },
      },
    },
    async (request) => consultarStatusNfe(request.query),
  )
}
