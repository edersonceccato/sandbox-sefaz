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
Emite uma NFS-e simulada no **Padrao Nacional** e devolve o **XML oficial** (\`NFSe\` + \`DPS\`), o **DANFSe em PDF** (base64) e os links de download em \`arquivos\`.

Em \`dados\` voltam o **numero da NFS-e** (\`nNFSe\`) e o **numero da DPS** (\`nDPS\`).
A \`chaveAcesso\` da NFS-e Nacional tem **50 posicoes**.

**Rejeicoes oficiais aplicadas** (Anexo I do Sistema Nacional NFS-e, leiaute 1.02)
- DPS: serie fora da faixa **E0010**, competencia futura **E0015**, municipio emissor inexistente **E0037**
- Prestador: CNPJ **E0080** / CPF **E0096** invalido, municipio diferente do emissor **E0041** / **E0084** / **E0099**
- Tomador: CNPJ **E0188** / CPF **E0206** invalido, igual ao prestador **E0202**, ausente com ISSQN retido **E0204**,
  sem endereco **E0237** / **E0241**, municipio inexistente **E0238**, endereco incompleto **E1235**
- Servico: local da prestacao **E0302**, \`cTribNac\` inexistente **E0310** ou 99.XX.XX **E0532**,
  grupo de obra **E0370** / **E0372**, grupo de evento **E0390** / **E0392**
- Valores: descontos **E0431** / **E0432**, somatorios **E0427** / **E0428**, deducoes **E0436** / **E0447** / **E0455**
- ISSQN: aliquota acima de 5% **E0595**, MEI com aliquota **E0600** ou retencao **E0583**, ME/EPP com retencao sem aliquota **E0621**

O grupo **IBS/CBS** ainda nao e emitido: a rejeicao **E0855** (obrigatorio desde 01/10/2026) so sai via \`_simular\`.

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

Registra o evento oficial **e101101**. Em \`chaveAcesso\` vai a **chave de 50 posicoes** da NFS-e.

**Regras**
- Prazo de **30 dias** a partir da emissao (cada municipio define o seu) -> fora do prazo, rejeicao **E0822**
- Justificativa de 15 a 255 caracteres -> fora disso, rejeicao **E1235** (falha no esquema XML)
- NFS-e ja cancelada -> rejeicao **E0840** · inexistente -> rejeicao **E1831**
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
