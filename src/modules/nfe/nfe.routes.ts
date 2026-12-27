// ─────────────────────────────────────────────
// Rotas da NF-e (modelo 55).
//   POST /nfe/emitir     -> emite (autoriza ou rejeita com cStat real)
//   POST /nfe/cancelar   -> cancela (valida prazo de 24h)
//   POST /nfe/carta-correcao               -> evento 110110
//   POST /nfe/comprovante-entrega          -> evento 110130
//   POST /nfe/comprovante-entrega/cancelar -> evento 110131
//   POST /nfe/manifestacao -> manifestacao do destinatario (210200, 210210, 210220, 210240)
//   POST /nfe/inutilizar -> inutiliza uma faixa de numeracao
//   GET  /nfe/status     -> status do servico (107, 108, 109)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import {
  schemaEmitirNfe,
  schemaCancelarNfe,
  schemaCartaCorrecaoNfe,
  schemaComprovanteEntregaNfe,
  schemaCancelarEntregaNfe,
  schemaConsultaStatusNfe,
  schemaInutilizar,
  schemaManifestacaoNfe,
  schemaRespostaInutilizacao,
  schemaRespostaStatusNfe,
} from './nfe.schemas'
import { registrarCartaCorrecaoNfe, registrarComprovanteEntregaNfe, cancelarComprovanteEntregaNfe, manifestarNfe, consultarStatusNfe } from './nfe.eventos'
import { inutilizarNumeracao } from './nfe.inutilizacao'
import { emitirNfe, cancelarNfe } from './nfe.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaRespostaEvento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_NFE, EXEMPLO_CANCELAR_NFE, EXEMPLO_CARTA_CORRECAO_NFE, EXEMPLO_COMPROVANTE_ENTREGA_NFE, EXEMPLO_CANCELAR_COMPROVANTE_NFE, EXEMPLO_INUTILIZAR, EXEMPLO_MANIFESTACAO_NFE } from '../../docs/exemplos'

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
- Total (produtos - desconto + ST + frete + seguro + outras despesas + IPI) com diferenca acima de R$ 0,50 -> **610**
- ICMS: CST com CRT 1 **590**, CSOSN com CRT 2/3 **591**, valor diferente de base x aliquota **528**, CST 51 **351**/**352**/**353**,
  destinatario nao contribuinte **508**/**600**, isento **529**, aliquota interestadual **663**/**693**, ST sem CEST **806**, MVA **932**/**933**
- DIFAL: ausente **694**, indevido **695**, aliquota **697**/**698**, FCP **793**
- IPI: enquadramento **387**/**388**. PIS e COFINS ausentes: **745**/**748** (so ate 31/12/2026)
- IBS/CBS (so CRT 3): grupo ausente **1115**, CST/cClassTrib **1020**/**1023**/**1024**/**1025**, aliquotas **1026**/**1036**/**1037**,
  valores **1041**/**1052**/**1150**/**1069**
- \`totais\` diferentes da soma dos itens: **531** a **538**, **564**, **602**, **603**, **604**, **798**, **799**, **1080**, **1084**, **1085**, **1091**
- Complementar (\`finNFe=2\`): sem \`chaveReferenciada\` **254**, outro emitente **269**, nota inexistente **267** ou cancelada **686**
- Devolucao (\`finNFe=4\`): sem referencia **321**, CFOP que nao e de devolucao **327**, valor maior que o original **545**
- Numero ja usado **204** (ou **218**, se a nota foi cancelada)

**Impostos**
- Sem \`emitente.crt\`, o emitente e do Simples (CRT 1) e cada item sai com CSOSN 102, sem imposto destacado.
- Com CRT 2 ou 3, mande \`itens[].impostos\` (nomes das tags oficiais). Informe CST e aliquotas: base e valor sao calculados.
  O que voce informar e conferido, e o erro volta com o codigo da SEFAZ.
- As aliquotas do IBS/CBS saem da data de emissao: 0,1% e 0,9% em 2026; 0,05% + 0,05% e 10,4% em 2027. Ate 28/02/2027 as duas tabelas sao aceitas.
- A falta do grupo IBS/CBS rejeita aqui (**1115**) porque o sandbox imita o ambiente de homologacao; em producao essa regra ainda nao vigora.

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
- NF-e com comprovante de entrega nao cancelado -> rejeicao **826**
- NF-e com operacao confirmada pelo destinatario -> rejeicao **221**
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

  // Carta de correcao
  app.post(
    '/nfe/carta-correcao',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Registrar carta de correcao (evento 110110)',
        description: `
Registra a CC-e e devolve o XML \`procEventoNFe\`. Os eventos da nota ficam em \`GET /documentos/{chave}/eventos\`.

**Regras**
- Texto de **15 a 1000 caracteres** -> senao **493** (schema do evento)
- No maximo **20** cartas por nota -> **594**. Cada carta nova substitui a anterior
- Nota cancelada -> **580**. Chave de NFC-e -> **784**. Chave inexistente -> **494**
- O MOC 7.0 e o Ajuste SINIEF 07/05 nao fixam prazo, entao o sandbox tambem nao.
        `.trim(),
        body: schemaCartaCorrecaoNfe,
        exemplo: EXEMPLO_CARTA_CORRECAO_NFE,
        response: { 200: schemaRespostaEvento.describe('Evento registrado (135) ou rejeitado (sucesso=false)'), 400: schemaErro },
      },
    },
    async (request, reply) => reply.status(200).send(await registrarCartaCorrecaoNfe(request.body)),
  )

  // Comprovante de entrega
  app.post(
    '/nfe/comprovante-entrega',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Registrar comprovante de entrega (evento 110130)',
        description: `
Registra a entrega da mercadoria (NT 2021.001). A imagem nao e guardada: vai para o evento o hash SHA-1 de chave + imagem em Base64.

**Regras**
- Entrega ou hash depois do registro do evento -> **821**/**822**; antes da emissao da nota -> **823**/**824**
- Ja existe comprovante nao cancelado -> **825**
- Nota cancelada -> **580**. Chave de NFC-e -> **450**. Dados fora do schema -> **493**
- Enquanto o comprovante valer, a NF-e nao pode ser cancelada (**826**)
        `.trim(),
        body: schemaComprovanteEntregaNfe,
        exemplo: EXEMPLO_COMPROVANTE_ENTREGA_NFE,
        response: { 200: schemaRespostaEvento.describe('Evento registrado (135) ou rejeitado (sucesso=false)'), 400: schemaErro },
      },
    },
    async (request, reply) => reply.status(200).send(await registrarComprovanteEntregaNfe(request.body)),
  )

  app.post(
    '/nfe/comprovante-entrega/cancelar',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Cancelar comprovante de entrega (evento 110131)',
        description: `
Informe em \`protocoloEvento\` o protocolo devolvido no registro do comprovante.

**Regras**
- Nota sem comprovante de entrega -> **459**. Protocolo diferente do registrado -> **460**. Comprovante ja cancelado -> **573**
        `.trim(),
        body: schemaCancelarEntregaNfe,
        exemplo: EXEMPLO_CANCELAR_COMPROVANTE_NFE,
        response: { 200: schemaRespostaEvento.describe('Evento registrado (135) ou rejeitado (sucesso=false)'), 400: schemaErro },
      },
    },
    async (request, reply) => reply.status(200).send(await cancelarComprovanteEntregaNfe(request.body)),
  )

  // Manifestacao do destinatario
  app.post(
    '/nfe/manifestacao',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Manifestacao do destinatario (eventos 210200, 210210, 210220 e 210240)',
        description: `
Quem **recebeu** a NF-e diz a SEFAZ o que houve com a operacao. Em \`tipo\`:
- \`ciencia\`: sabe que a nota existe, mas ainda nao concluiu. Prazo de **10 dias** da autorizacao
- \`confirmacao\`, \`desconhecimento\` ou \`naoRealizada\`: manifestacao conclusiva. Prazo de **90 dias**

**Regras**
- Documento diferente do destinatario da nota -> **575** (vale o CNPJ base); invalido -> **489**/**490**
- \`naoRealizada\` sem justificativa -> **595**; tamanho errado, ou justificativa em ciencia e confirmacao -> **493**
- Fora do prazo -> **596**. Segunda ciencia -> **573**; ciencia depois de uma conclusiva -> **655**
- Cada conclusiva pode ser registrada ate 2 vezes (**594**), e vale a ultima
- Nota cancelada: ciencia **650**, desconhecimento **651**. Chave de NFC-e -> **450**
- Com a operacao **confirmada**, o emitente nao consegue mais cancelar a NF-e (**221**)
        `.trim(),
        body: schemaManifestacaoNfe,
        exemplo: EXEMPLO_MANIFESTACAO_NFE,
        response: { 200: schemaRespostaEvento.describe('Evento registrado (135) ou rejeitado (sucesso=false)'), 400: schemaErro },
      },
    },
    async (request, reply) => reply.status(200).send(await manifestarNfe(request.body)),
  )

  // Inutilizacao de numeracao
  app.post(
    '/nfe/inutilizar',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Inutilizar numeracao da NF-e',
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
    async (request, reply) => reply.status(200).send(await inutilizarNumeracao(request.body, '55')),
  )

  // Status do servico
  app.get(
    '/nfe/status',
    {
      schema: {
        tags: ['NF-e'],
        summary: 'Consultar o status do servico da NF-e',
        description: `
Como o servico \`NFeStatusServico4\`: devolve **107** (Servico em Operacao) e o XML \`retConsStatServ\`.

Use \`?_simular=108\` (paralisado momentaneamente) ou \`?_simular=109\` (paralisado sem previsao) para treinar a contingencia.
        `.trim(),
        querystring: schemaConsultaStatusNfe,
        response: { 200: schemaRespostaStatusNfe, 400: schemaErro },
      },
    },
    async (request) => consultarStatusNfe(request.query),
  )
}
