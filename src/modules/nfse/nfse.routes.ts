// ─────────────────────────────────────────────
// Rotas da NFS-e (Padrao Nacional).
//   POST /nfse/emitir     -> emite (gera nNFSe + chave + codigo de verificacao)
//   POST /nfse/cancelar   -> cancela (prazo 30 dias, configuravel)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirNfse, schemaCancelarNfse } from './nfse.schemas'
import { emitirNfse, cancelarNfse } from './nfse.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_NFSE, EXEMPLO_CANCELAR_NFSE } from '../../docs/exemplos'

export const rotasNfse: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/nfse/emitir',
    {
      schema: {
        tags: ['NFS-e'],
        summary: 'Emitir NFS-e (Padrao Nacional)',
        description: `
Emite uma NFS-e simulada no **Padrao Nacional** e devolve o **XML oficial** (\`NFSe\` + \`DPS\`
com QR Code), o **DANFSe em PDF** (base64) e os links de download em \`arquivos\`.

Em \`dados\` voltam o **numero da NFS-e** (\`nNFSe\`) e o **numero da DPS** (\`nDPS\`).
A \`chaveAcesso\` da NFS-e Nacional tem **50 digitos**.

**Validacoes reais aplicadas**
- CNPJ/CPF do prestador -> rejeicao **E001**
- CNPJ/CPF do tomador -> rejeicao **E013**
- Valor do servico -> rejeicao **E018**
- Codigo de tributacao nacional (\`cTribNac\`) -> rejeicao **E031**
- Discriminacao do servico -> rejeicao **E059**

Use \`_simular\` com qualquer codigo de \`GET /catalogos/nfse\`.
        `.trim(),
        body: schemaEmitirNfse,
        exemplo: EXEMPLO_EMITIR_NFSE,
        response: {
          200: schemaRespostaEmissao.describe('NFS-e gerada (A000) ou rejeitada (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await emitirNfse(request.body)
      return reply.status(200).send(resposta)
    },
  )

  app.post(
    '/nfse/cancelar',
    {
      schema: {
        tags: ['NFS-e'],
        summary: 'Cancelar NFS-e',
        description: `
Cancela a NFS-e e guarda o XML do evento de cancelamento
(baixe em \`GET /documentos/{chave}/evento\`).

Em \`chaveAcesso\` aceita a **chave de 50 digitos** ou o formato \`numero-codigoVerificacao\`.

**Regras**
- Prazo de **30 dias** a partir da emissao -> fora do prazo, rejeicao **E160**
- Justificativa obrigatoria -> rejeicao **E162**
- NFS-e ja cancelada -> rejeicao **E145** · inexistente -> rejeicao **E161**
        `.trim(),
        body: schemaCancelarNfse,
        exemplo: EXEMPLO_CANCELAR_NFSE,
        response: {
          200: schemaRespostaCancelamento.describe('Cancelamento homologado (A001) ou rejeitado (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => {
      const resposta = await cancelarNfse(request.body)
      return reply.status(200).send(resposta)
    },
  )
}
