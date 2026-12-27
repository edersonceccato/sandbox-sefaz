// ─────────────────────────────────────────────
// Rotas do MDF-e (modelo 58).
//   POST /mdfe/emitir     -> emite e vincula CT-e/NF-e transportados
//   POST /mdfe/encerrar   -> evento de encerramento (cStat 132)
//   POST /mdfe/cancelar   -> cancela (prazo 24h)
//   POST /mdfe/incluir-condutor -> evento 110114
//   POST /mdfe/incluir-dfe      -> evento 110115 (carregamento posterior)
//   GET  /mdfe/nao-encerrados   -> MDF-e em aberto do emitente (111/112)
//   GET  /mdfe/status           -> status do servico (107)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import {
  schemaCancelarMdfe,
  schemaConsultaNaoEncerrados,
  schemaConsultaStatus,
  schemaEmitirMdfe,
  schemaEncerrarMdfe,
  schemaIncluirCondutorMdfe,
  schemaIncluirDfeMdfe,
  schemaRespostaNaoEncerrados,
  schemaRespostaStatusMdfe,
} from './mdfe.schemas'
import { emitirMdfe, cancelarMdfe, consultarNaoEncerrados, consultarStatusMdfe, encerrarMdfe, incluirCondutorMdfe, incluirDfeMdfe } from './mdfe.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaRespostaEvento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_MDFE, EXEMPLO_ENCERRAR_MDFE, EXEMPLO_CANCELAR_MDFE, EXEMPLO_INCLUIR_CONDUTOR_MDFE, EXEMPLO_INCLUIR_DFE_MDFE } from '../../docs/exemplos'

export const rotasMdfe: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/mdfe/emitir',
    {
      schema: {
        tags: ['MDF-e'],
        summary: 'Emitir MDF-e (modelo 58)',
        description: `
Emite um MDF-e simulado, **vincula os CT-e/NF-e transportados** e devolve o **XML no layout
oficial** (\`mdfeProc\`), o **DAMDFE em PDF** (base64) e os links de download em \`arquivos\`.

**Validacoes reais aplicadas** (MOC MDF-e 3.00b, NT 2024.001, NT 2025.001 e NT 2026.001)
- Chaves transportadas: duplicada **668/669**, invalida **601/604**, com mais de 6 meses **518/519**, documento cancelado no sandbox **673/677**, nenhuma informada **616**
- \`tipoEmitente\` x documentos: **638** (NF-e com prestador), **639** (CT-e com carga propria), **540/541** (CT-e globalizado). Se omitido, vale 2 (carga propria) quando so ha NF-e, senao 1 (prestador)
- MDF-e em aberto: **611** (mesma placa, tipo de emitente e UF de descarregamento), **662** (sentido oposto), **462** (mais de 5 dias), **686** (mais de 30 dias). **Encerre** o MDF-e informado na mensagem para liberar
- Emitente: **207/210**, serie **232/233**, IE **229/209**, municipio **407/408** · numero repetido **204**
- Municipios **405/456/406/612** e percurso, em ordem e com divisa entre as UFs, **663**
- Veiculo: placa **646**, condutor **577/645**, cavalo sem reboque **523**, proprietario **718/719/740 a 745**
- Prestador: seguro **698/699**, tomador **578**, RNTRC **688**, **CIOT obrigatorio 684**
- Carga lotacao (um unico documento) do prestador: \`lotacao\` **726**, \`ncm\` **301** e \`pagamento\` **302** (e **724 a 746** para os valores e parcelas)
- Faltou veiculo, placa, condutor ou outro campo do modal rodoviario: **580**. So o modal rodoviario e simulado

**Carregamento posterior** (\`carregamentoPosterior: true\`)
Para carga propria que coleta ao longo do percurso: emita sem \`documentos\` e inclua as NF-e em
\`POST /mdfe/incluir-dfe\`. So dentro de um municipio (**703/704**), rodoviario (**705**), \`tipoEmitente\` 2 (**707**) e
sem documentos (**706**). Outro MDF-e assim, sem NF-e ha mais de 168 horas, bloqueia a emissao (**712**).

**Vinculo com CIOT / Vale-Pedagio**
Informe \`ciotRef\` (numero do CIOT) e/ou \`valePedagioRef\` (codigo do VPO) **ja emitidos
neste sandbox**: o servico busca no banco e preenche os grupos \`infANTT\` (\`infCIOT\` / \`valePed\`)
do XML e do DAMDFE. Referencia inexistente ou cancelada devolve **400**. Os campos \`ciot\` e
\`valePedagio\` sao o preenchimento manual (avancado).

**Efeito colateral importante**
Enquanto este MDF-e estiver **AUTORIZADO**, os CT-e vinculados **nao podem ser cancelados** (rejeicao 528).

Use \`_simular\` com qualquer cStat de \`GET /catalogos/mdfe\`.
        `.trim(),
        body: schemaEmitirMdfe,
        exemplo: EXEMPLO_EMITIR_MDFE,
        response: {
          200: schemaRespostaEmissao.describe('MDF-e autorizado (cStat 100) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await emitirMdfe(request.body)
      return reply.status(200).send(resposta)
    },
  )

  app.post(
    '/mdfe/encerrar',
    {
      schema: {
        tags: ['MDF-e'],
        summary: 'Encerrar MDF-e (evento 132)',
        description: `
Registra o **encerramento** do manifesto (status \`ENCERRADO\`) e guarda o XML
\`procEventoMDFe\` (baixe em \`GET /documentos/{chave}/evento\`).

Passo **obrigatorio** no fluxo de transporte: so depois do encerramento os CT-e
vinculados podem ser cancelados.

**Regras**
- MDF-e ja encerrado (evento repetido) -> rejeicao **631** · ja cancelado -> rejeicao **218** · inexistente -> rejeicao **217** · chave invalida -> rejeicao **236**
- Municipio inexistente **714**, de outra UF **614** ou, no exterior, diferente de 9999999 **689**. Sem o local, vale o primeiro municipio de descarga
- Carregamento posterior sem NF-e incluida -> rejeicao **715**
- Nao exige justificativa. \`ufEncerramento\` e \`municipioEncerramento\` (codigo IBGE) entram no evento.
        `.trim(),
        body: schemaEncerrarMdfe,
        exemplo: EXEMPLO_ENCERRAR_MDFE,
        response: {
          200: schemaRespostaCancelamento.describe('Encerramento homologado (132) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await encerrarMdfe(request.body)
      return reply.status(200).send(resposta)
    },
  )

  app.post(
    '/mdfe/cancelar',
    {
      schema: {
        tags: ['MDF-e'],
        summary: 'Cancelar MDF-e (evento 110111)',
        description: `
Registra o evento de cancelamento e guarda o XML \`procEventoMDFe\`
(baixe em \`GET /documentos/{chave}/evento\`).

**Regras**
- Prazo de **24 horas** a partir da emissao -> fora do prazo, rejeicao **220**
- MDF-e **ja encerrado nao pode ser cancelado** -> rejeicao **609**
- Carregamento posterior: sem prazo enquanto nao houver NF-e incluida; com NF-e carregada em outro municipio -> rejeicao **710**
- Justificativa obrigatoria, de **15 a 255 caracteres** -> rejeicao **630**
- MDF-e ja cancelado (evento repetido) -> rejeicao **631** · inexistente -> rejeicao **217** · chave invalida -> rejeicao **236**
        `.trim(),
        body: schemaCancelarMdfe,
        exemplo: EXEMPLO_CANCELAR_MDFE,
        response: {
          200: schemaRespostaCancelamento.describe('Cancelamento homologado (101) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await cancelarMdfe(request.body)
      return reply.status(200).send(resposta)
    },
  )

  app.post(
    '/mdfe/incluir-condutor',
    {
      schema: {
        tags: ['MDF-e'],
        summary: 'Incluir condutor no MDF-e (evento 110114)',
        description: `
Registra a inclusao de um condutor (troca ou reforco de motorista durante a viagem). Pode ser
repetido, ate 99 vezes: cada evento recebe o proximo \`nSeqEvento\`. O XML do MDF-e nao muda; os
eventos ficam em \`GET /documentos/{chave}/eventos\`.

**Regras** (MOC MDF-e 3.00b, item 6.3)
- MDF-e cancelado **218** · encerrado **609** · inexistente **217** · chave invalida **236**
- CPF do condutor invalido **645** · modal diferente do rodoviario **644** · mais de 99 eventos **636**
- O MOC nao tem rejeicao para condutor que ja consta no MDF-e
        `.trim(),
        body: schemaIncluirCondutorMdfe,
        exemplo: EXEMPLO_INCLUIR_CONDUTOR_MDFE,
        response: {
          200: schemaRespostaEvento.describe('Evento registrado e vinculado (135) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await incluirCondutorMdfe(request.body)),
  )

  app.post(
    '/mdfe/incluir-dfe',
    {
      schema: {
        tags: ['MDF-e'],
        summary: 'Incluir NF-e no MDF-e (evento 110115)',
        description: `
Inclui NF-e em um MDF-e emitido com \`carregamentoPosterior: true\`. Cada evento informa um municipio de
carregamento e uma ou mais NF-e. O evento so aceita NF-e (nao ha CT-e no leiaute oficial).

A NF-e incluida fica vinculada: nao pode ser cancelada enquanto o MDF-e nao for cancelado.

**Regras** (MOC MDF-e 3.00b, item 6.4)
- MDF-e cancelado **218** · encerrado **609** · sem carregamento posterior **708** · inexistente **217** · chave invalida **236**
- Municipio de carregamento **405/456** e de descarregamento **406/612**
- Chave de NF-e invalida **709** · NF-e cancelada no sandbox **677** · NF-e ja incluida por outro evento **711** · mais de 99 eventos **636**
        `.trim(),
        body: schemaIncluirDfeMdfe,
        exemplo: EXEMPLO_INCLUIR_DFE_MDFE,
        response: {
          200: schemaRespostaEvento.describe('Evento registrado e vinculado (135) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await incluirDfeMdfe(request.body)),
  )

  app.get(
    '/mdfe/nao-encerrados',
    {
      schema: {
        tags: ['MDF-e'],
        summary: 'Consultar MDF-e nao encerrados',
        description: `
Lista chave e protocolo dos MDF-e autorizados e ainda nao encerrados do emitente, como o servico
\`MDFeConsNaoEnc\`. Devolve **111** (localizados) ou **112** (nao localizados) e o XML \`retConsMDFeNaoEnc\`.

CNPJ invalido **207** · CPF invalido **210**. Aceita \`_simular\` com 111, 112 ou qualquer rejeicao do catalogo.
        `.trim(),
        querystring: schemaConsultaNaoEncerrados,
        response: { 200: schemaRespostaNaoEncerrados, 400: schemaErro },
      },
    },
    async (request) => consultarNaoEncerrados(request.query),
  )

  app.get(
    '/mdfe/status',
    {
      schema: {
        tags: ['MDF-e'],
        summary: 'Consultar o status do servico do MDF-e',
        description: `
Como o servico \`MDFeStatusServico\`: devolve **107** (Servico em Operacao) e o XML \`retConsStatServMDFe\`.

Use \`?_simular=108\` (paralisado momentaneamente) ou \`?_simular=109\` (paralisado sem previsao) para treinar a contingencia.
        `.trim(),
        querystring: schemaConsultaStatus,
        response: { 200: schemaRespostaStatusMdfe, 400: schemaErro },
      },
    },
    async (request) => consultarStatusMdfe(request.query._simular),
  )
}
