// ─────────────────────────────────────────────
// Rotas do MDF-e (modelo 58).
//   POST /mdfe/emitir     -> emite e vincula CT-e/NF-e transportados
//   POST /mdfe/encerrar   -> evento de encerramento (cStat 132)
//   POST /mdfe/cancelar   -> cancela (prazo 24h)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirMdfe, schemaCancelarMdfe, schemaEncerrarMdfe } from './mdfe.schemas'
import { emitirMdfe, cancelarMdfe, encerrarMdfe } from './mdfe.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_MDFE, EXEMPLO_ENCERRAR_MDFE, EXEMPLO_CANCELAR_MDFE } from '../../docs/exemplos'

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

**Validacoes reais aplicadas**
- CNPJ do emitente (modulo 11) -> rejeicao **207**
- Pelo menos **um documento** em \`documentos\` -> rejeicao **396**

**Vinculo com CIOT / Vale-Pedagio**
Informe \`ciotRef\` (numero do CIOT) e/ou \`valePedagioRef\` (codigo do VPO) **ja emitidos
neste sandbox**: o servico busca no banco e preenche os grupos \`infANTT\` (\`infCIOT\` / \`valePed\`)
do XML e do DAMDFE. Os campos \`ciot\` e \`valePedagio\` sao o preenchimento manual (avancado).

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
- MDF-e ja encerrado -> rejeicao **539** · ja cancelado -> rejeicao **218** · inexistente -> rejeicao **217**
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
- MDF-e **ja encerrado nao pode ser cancelado** -> rejeicao **421**
- Justificativa obrigatoria, de **15 a 255 caracteres** -> rejeicao **595**
- MDF-e ja cancelado -> rejeicao **218** · inexistente -> rejeicao **217**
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
}
