// ─────────────────────────────────────────────
// Rotas do CT-e OS (modelo 67).
//   POST /cteos/emitir   -> emite (pessoas, valores e excesso de bagagem)
//   POST /cteos/cancelar -> cancela (prazo 7 dias)
//   GET  /cteos/status   -> status do servico (107)
// Carta de correcao e desacordo: as mesmas rotas do CT-e (/cte/...).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { schemaCancelarCte, schemaConsultaStatusCte, schemaRespostaStatusCte } from '../cte/cte.schemas'
import { cancelarCte } from '../cte/cte.service'
import { consultarStatusCte } from '../cte/cte.eventos'
import { schemaEmitirCteos } from './cteos.schemas'
import { emitirCteos } from './cteos.service'
import { EXEMPLO_EMITIR_CTEOS_PESSOAS, EXEMPLO_CANCELAR_CTEOS } from '../../docs/exemplos'

export const rotasCteos: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/cteos/emitir',
    {
      schema: {
        tags: ['CT-e OS'],
        summary: 'Emitir CT-e OS (modelo 67)',
        description: `
Conhecimento de Transporte para **Outros Servicos**. Devolve o XML \`cteOSProc\` e o DACTE OS.

- \`tpServico\`: \`6\` Transporte de Pessoas · \`7\` Transporte de Valores · \`8\` Excesso de Bagagem
- \`tpCTe\`: \`0\` Normal · \`1\` Complemento de Valores · \`3\` Substituicao

**Regras proprias** (MOC CT-e 4.00, Anexo I, item 2.2)
- Pessoas: UF **751** e municipio **752** de inicio e fim, percurso com divisas **753**, tomador **757**, fretamento **841** com data no eventual **837** e posterior a emissao **838**, registro estadual na prestacao interna **839**, TAF na interestadual **840**, INSS com tomador pessoa juridica **760**
- Valores: termino **380**, tomador **757**, sem grupo do modal **829**, GTV-e **881**, **882**, **886**, **887**, **898**, **899**
- Excesso de bagagem: documentos referenciados **754**, BP-e **891**/**897**
- Modal ausente **798** ou fora do schema **580** · servico nao informado **458**
- \`chaveCteCancelado\`: **815**, **856**, **824**, **826**, **827**, **830**
- Substituicao: exige **evento de desacordo** do tomador (**739**), alem de **858**, **568-571**, **659**, **510**, **552**, **553**, **559**, **560**, **563** e **834**
- Complemento: **859**, **267**, **655**, **491**, **269**, **657**, **520**, **804**, **805**, **811**, **812**, **835**
- Emitente, tomador, valores e numeracao: as mesmas do CT-e

Use \`_simular\` com qualquer cStat de \`GET /catalogos/cte\`. Carta de correcao e desacordo usam as rotas do CT-e.
        `.trim(),
        body: schemaEmitirCteos,
        exemplo: EXEMPLO_EMITIR_CTEOS_PESSOAS,
        response: {
          200: schemaRespostaEmissao.describe('CT-e OS autorizado (cStat 100) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await emitirCteos(request.body)),
  )

  app.post(
    '/cteos/cancelar',
    {
      schema: {
        tags: ['CT-e OS'],
        summary: 'Cancelar CT-e OS (evento 110111)',
        description: `
Prazo de **7 dias (168h)** -> **220**. Justificativa de 15 a 255 caracteres -> **630**.

Chave invalida **236** · inexistente **217** · ja cancelado **218** · Substituto **574** · com Substituto **576** ·
com Complementar **660** · com Carta de Correcao **523**.
        `.trim(),
        body: schemaCancelarCte,
        exemplo: EXEMPLO_CANCELAR_CTEOS,
        response: {
          200: schemaRespostaCancelamento.describe('Cancelamento homologado (101) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await cancelarCte(request.body, 'CTEOS')),
  )

  app.get(
    '/cteos/status',
    {
      schema: {
        tags: ['CT-e OS'],
        summary: 'Consultar o status do servico do CT-e OS',
        description: 'O CT-e OS usa o mesmo servico do CT-e (`CTeStatusServicoV4`): **107**, ou **108**/**109** com `?_simular=`.',
        querystring: schemaConsultaStatusCte,
        response: { 200: schemaRespostaStatusCte, 400: schemaErro },
      },
    },
    async (request) => consultarStatusCte(request.query),
  )
}
