// ─────────────────────────────────────────────
// Rotas do CT-e (modelo 57).
//   POST /cte/emitir     -> emite (todos os tpCTe/tpServico)
//   POST /cte/simplificado/emitir -> CT-e Simplificado (tpCTe 5 e 6)
//   POST /cte/cancelar   -> cancela (prazo 7 dias + bloqueio por MDF-e ativo)
//   POST /cte/carta-correcao                -> evento 110110
//   POST /cte/comprovante-entrega[/cancelar] -> eventos 110180 e 110181
//   POST /cte/desacordo[/cancelar]          -> eventos 610110 e 610111
//   GET  /cte/status     -> status do servico (107)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import {
  schemaEmitirCte,
  schemaCancelarCte,
  schemaEmitirCteSimplificado,
  schemaCartaCorrecao,
  schemaComprovanteEntrega,
  schemaCancelarComprovante,
  schemaDesacordo,
  schemaCancelarDesacordo,
  schemaConsultaStatusCte,
  schemaRespostaStatusCte,
} from './cte.schemas'
import { emitirCte, cancelarCte } from './cte.service'
import { emitirCteSimplificado } from './cte.simplificado'
import {
  registrarCartaCorrecao,
  registrarComprovanteEntrega,
  cancelarComprovanteEntrega,
  registrarDesacordo,
  cancelarDesacordo,
  consultarStatusCte,
} from './cte.eventos'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaRespostaEvento, schemaErro } from '../../shared/schemas/respostas'
import {
  EXEMPLO_EMITIR_CTE,
  EXEMPLO_CANCELAR_CTE,
  EXEMPLO_EMITIR_CTE_SIMPLIFICADO,
  EXEMPLO_CARTA_CORRECAO_CTE,
  EXEMPLO_COMPROVANTE_ENTREGA_CTE,
  EXEMPLO_CANCELAR_COMPROVANTE_CTE,
  EXEMPLO_DESACORDO_CTE,
  EXEMPLO_CANCELAR_DESACORDO_CTE,
} from '../../docs/exemplos'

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
- O Substituto exige **evento de desacordo** do tomador no original (\`/cte/desacordo\`) -> **739**. Para trocar o tomador, envie \`alteraTomador: true\` -> **740**, **741**, **742**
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
    '/cte/simplificado/emitir',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Emitir CT-e Simplificado (modelo 57, tpCTe 5 e 6)',
        description: `
Varias **entregas** em um so CT-e, para um **unico tomador** (NT 2024.002). Devolve o XML \`cteSimpProc\` e o DACTE.
O valor do documento e a soma das entregas; o ICMS e unico e o IBS/CBS sai por entrega (NT 2026.004).

- \`tpCTe\`: \`5\` Simplificado · \`6\` Substituicao (com \`chaveReferenciada\`)
- \`tpServico\`: \`0\` Normal (cada entrega com \`nfes\`, senao **941**) · \`1\` Subcontratacao · \`2\` Redespacho (cada entrega com \`ctesAnteriores\`, senao **942**)

**Regras proprias**
- NF-e: repetida **527**, chave invalida **843**, com mais de 6 meses **943**, cancelada no sandbox **652**
- CT-e anterior: repetido **543**, chave invalida **844**, emissor diferente do tomador **944**, com mais de 6 meses **945**, cancelado **750**, municipios diferentes **832**
- Prestacao parcial (\`tpPrest: "2"\`): **946**, **947**, **948**, **949**, **950**, **953**
- 5932/6932 com inicio na UF do emitente **954** · municipio fora da UF do documento **456**/**414**
- Substituicao: exige **evento de desacordo** do tomador (**739**), original Simplificado (**955**), mesmas NF-e **734** e CT-e **956**, mesmo tomador **738**/**742**, alem de **568**, **569**, **570**, **510**, **553**, **559**, **560**, **563** e **834**
- As demais (emitente, tomador, CFOP, valores, RNTRC, numeracao) sao as do CT-e

Cancelamento, eventos e status usam as mesmas rotas do CT-e.
        `.trim(),
        body: schemaEmitirCteSimplificado,
        exemplo: EXEMPLO_EMITIR_CTE_SIMPLIFICADO,
        response: {
          200: schemaRespostaEmissao.describe('CT-e Simplificado autorizado (cStat 100) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await emitirCteSimplificado(request.body)),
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
- Com Carta de Correcao -> **523** · com Comprovante de Entrega nao cancelado -> **862**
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

  const respostaEvento = {
    200: schemaRespostaEvento.describe('Evento registrado e vinculado (135) ou rejeitado (sucesso=false)'),
    400: schemaErro,
  }

  app.post(
    '/cte/carta-correcao',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Carta de correcao do CT-e ou CT-e OS (evento 110110)',
        description: `
Corrige campos do CT-e (modelo 57) ou do CT-e OS (67) informando \`grupo\`, \`campo\` e \`valor\` com os
nomes das tags do XML. O XML original nao muda; ate **20** cartas por documento.

**Regras** (MOC CT-e 4.00, item 6.4)
- Campo que a carta nao pode corrigir (chave, numeracao, emitente, tomador, remetente, destinatario, valores e ICMS) -> **681**
- \`item\` fora de 1 a 99 -> **522** · tamanho fora do leiaute -> **630** · mais de 20 -> **636**
- CT-e cancelado **218** · substituido **664** · inexistente **217** · chave invalida **236** · outro modelo **595**
- Depois da carta de correcao, o CT-e nao pode mais ser cancelado (**523**)
        `.trim(),
        body: schemaCartaCorrecao,
        exemplo: EXEMPLO_CARTA_CORRECAO_CTE,
        response: respostaEvento,
      },
    },
    async (request, reply) => reply.status(200).send(await registrarCartaCorrecao(request.body)),
  )

  app.post(
    '/cte/comprovante-entrega',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Comprovante de entrega do CT-e (evento 110180)',
        description: `
Registra a entrega da carga. Da imagem so vai para o evento o hash SHA-1 em Base64 de
(chave do CT-e + imagem em Base64); quem ja tem o hash manda \`hashEntrega\`.

**Regras** (MOC CT-e 4.00, item 6.8)
- Servico Normal com NF-e exige \`nfes\` -> **865**; outros tipos de servico nao aceitam -> **871**
- NF-e com chave invalida **860**, repetida **861**, cancelada no sandbox **652** ou que nao esta no CT-e **864**
- Data da entrega **872** ou do hash **873** anterior a emissao ou no futuro
- Ja existe comprovante valido **870** · CT-e Complementar **869** · protocolo diferente **222** · cancelado **218** · modelo diferente de 57 **732**
- Enquanto valer, o comprovante impede o cancelamento do CT-e (**862**)
        `.trim(),
        body: schemaComprovanteEntrega,
        exemplo: EXEMPLO_COMPROVANTE_ENTREGA_CTE,
        response: respostaEvento,
      },
    },
    async (request, reply) => reply.status(200).send(await registrarComprovanteEntrega(request.body)),
  )

  app.post(
    '/cte/comprovante-entrega/cancelar',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Cancelar o comprovante de entrega (evento 110181)',
        description:
          'Cancela o evento 110180 pelo protocolo dele (`protocoloEvento`). Protocolo inexistente, de outro CT-e ou ja cancelado -> **866**; protocolo do CT-e diferente -> **222**.',
        body: schemaCancelarComprovante,
        exemplo: EXEMPLO_CANCELAR_COMPROVANTE_CTE,
        response: respostaEvento,
      },
    },
    async (request, reply) => reply.status(200).send(await cancelarComprovanteEntrega(request.body)),
  )

  app.post(
    '/cte/desacordo',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Prestacao do servico em desacordo (evento 610110)',
        description: `
Registrado pelo **tomador** quando o CT-e (57) ou CT-e OS (67) nao corresponde ao servico contratado.

**Regras** (MOC CT-e 4.00, item 6.5)
- \`documentoTomador\` diferente do tomador do CT-e -> **755**
- CT-e autorizado ha mais de **45 dias** -> **787** · cancelado **218** · substituido **664** · mais de 20 eventos **636**
- \`observacao\` fora de 15 a 255 caracteres -> **630** · outro modelo **595**
        `.trim(),
        body: schemaDesacordo,
        exemplo: EXEMPLO_DESACORDO_CTE,
        response: respostaEvento,
      },
    },
    async (request, reply) => reply.status(200).send(await registrarDesacordo(request.body)),
  )

  app.post(
    '/cte/desacordo/cancelar',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Cancelar o desacordo (evento 610111)',
        description:
          'O tomador cancela o evento 610110 pelo protocolo dele (`protocoloEvento`). Protocolo inexistente, de outro CT-e ou ja cancelado -> **866**; autor diferente do tomador -> **755**; CT-e substituido -> **664**.',
        body: schemaCancelarDesacordo,
        exemplo: EXEMPLO_CANCELAR_DESACORDO_CTE,
        response: respostaEvento,
      },
    },
    async (request, reply) => reply.status(200).send(await cancelarDesacordo(request.body)),
  )

  app.get(
    '/cte/status',
    {
      schema: {
        tags: ['CT-e'],
        summary: 'Consultar o status do servico do CT-e',
        description: `
Como o servico \`CTeStatusServicoV4\`: devolve **107** (Servico em Operacao) e o XML \`retConsStatServCTe\`.

Use \`?_simular=108\` (paralisado momentaneamente) ou \`?_simular=109\` (paralisado sem previsao) para treinar a contingencia.
        `.trim(),
        querystring: schemaConsultaStatusCte,
        response: { 200: schemaRespostaStatusCte, 400: schemaErro },
      },
    },
    async (request) => consultarStatusCte(request.query),
  )
}
