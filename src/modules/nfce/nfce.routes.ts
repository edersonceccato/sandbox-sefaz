// ─────────────────────────────────────────────
// Rotas da NFC-e (modelo 65).
//   POST /nfce/emitir     -> emite (autoriza ou rejeita com cStat real)
//   POST /nfce/cancelar   -> cancela (prazo de 30 minutos)
//   GET  /nfce/status     -> status do servico (107, 108, 109)
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaErro, schemaRespostaCancelamento, schemaRespostaEmissao } from '../../shared/schemas/respostas'
import { schemaCancelarNfe, schemaConsultaStatusNfe, schemaRespostaStatusNfe } from '../nfe/nfe.schemas'
import { consultarStatusNfe } from '../nfe/nfe.eventos'
import { schemaEmitirNfce } from './nfce.schemas'
import { cancelarNfce, emitirNfce } from './nfce.service'
import { EXEMPLO_EMITIR_NFCE, EXEMPLO_CANCELAR_NFCE } from '../../docs/exemplos'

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
