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
- \`tpCTe\`: \`0\` Normal · \`1\` Complemento de Valores · \`3\` Substituto (\`2\` Anulacao foi extinto no leiaute 4.00 -> **215**)
- \`tpServico\`: \`0\` Normal · \`1\` Subcontratacao · \`2\` Redespacho · \`3\` Redespacho Intermediario · \`4\` Multimodal

**Validacoes reais aplicadas (MOC CT-e 4.00, Anexo I)** - rejeicao volta HTTP 200 com o cStat oficial:
- Emitente: CNPJ **207**, IE nao informada **229** / invalida pelo DV da UF **209**, municipio **713**/**712**
- Remetente/destinatario/expedidor/recebedor/tomador: CNPJ, CPF, IE e municipio (ex.: **415**, **416**, **419**, **418**, **532**, **208**, **237**, **210**, **428**, **437**, **444**, **448**)
- Participantes por tipo de servico **469**/**470**/**474**/**475**; tomador **460-463**, **481**, **482**, **617**, **799**
- Municipio de inicio/termino **541**/**456**/**542**/**414**
- Schema do XML **215**: CST do ICMS fora de 00/20/40/41/51/60/90/SN, CST 20 sem \`pRedBC\`, UF inexistente, tipos diferentes misturados em \`documentos\`
- CFOP: fora da relacao do MOC **676**, matriz 5/6/7 **519**, 5932/6932 **524**/**908**
- Valores: vRec > vTPrest **531**, limite **650**, ICMS != BC x aliquota **675**, valor da carga **581**
- Documentos: **693**, **694**, **521**, **651**, **747**, **601**, chave NF-e **843**, NF-e duplicada **527**, chave CT-e anterior **844**, CT-e anterior repetido **543**, emissor do CT-e anterior diferente do tomador **745**, NF-e/CT-e cancelado no sandbox **652**/**750**
- Modal rodoviario: RNTRC (ANTT) diferente de 8 digitos/ISENTO -> **580**
- Complemento (**849**, **267**, **655**, **491**, **269**, **800-803**, **811**, **812**, **835**, **520**, **657**, **804**, **805**) e Substituto (**847**, **568**, **569**, **570**, **571**, **659**, **510**, **553**, **563**, **511**, **512**, **550**, **551**, **559**, **560**, **834**, **552**, **738**, **734**)
- Serie reservada 890-899 **670**; numero ja usado **204**

**Detalhes**
- \`numero\` e opcional: sem ele, o sandbox atribui o proximo numero da serie (por CNPJ + serie).
- \`icms.cst\`: \`00\`, \`20\` (com \`pRedBC\`), \`40\`, \`41\`, \`51\`, \`60\`, \`90\` ou \`SN\` (Simples Nacional). Sem \`vICMS\`, o valor e calculado.
- Em subcontratacao/redespacho, o CT-e anterior vai em \`documentos\` com \`tipo: "CTE"\` e o tomador deve ser quem o emitiu.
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
- Justificativa obrigatoria, de **15 a 255 caracteres** -> rejeicao **630** (falha no schema do evento)
- Chave invalida ou de outro modelo -> rejeicao **236** · CT-e inexistente -> rejeicao **217** · ja cancelado -> rejeicao **218**
- CT-e Substituto -> rejeicao **574** · com CT-e Substituto associado -> **576** · com CT-e Complementar autorizado -> **660**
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
