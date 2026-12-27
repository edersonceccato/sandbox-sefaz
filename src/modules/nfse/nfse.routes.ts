// ─────────────────────────────────────────────
// Rotas da NFS-e (Padrao Nacional).
//   POST /nfse/emitir     -> emite (gera nNFSe + chave + codigo de verificacao)
//   POST /nfse/substituir -> emite a substituta e cancela a original (evento e105102)
//   POST /nfse/cancelar   -> cancela (prazo 30 dias, configuravel)
//
// Os schemas Zod declarados aqui validam a requisicao E geram a
// documentacao no Swagger (/docs).
// ─────────────────────────────────────────────

import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { schemaEmitirNfse, schemaCancelarNfse, schemaSubstituirNfse } from './nfse.schemas'
import { emitirNfse, cancelarNfse, substituirNfse } from './nfse.service'
import { schemaRespostaEmissao, schemaRespostaCancelamento, schemaErro } from '../../shared/schemas/respostas'
import { EXEMPLO_EMITIR_NFSE, EXEMPLO_CANCELAR_NFSE, EXEMPLO_SUBSTITUIR_NFSE } from '../../docs/exemplos'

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
- DPS: \`nDPS\` repetido na mesma serie, municipio e prestador **E0014**, serie fora da faixa **E0010**, competencia futura **E0015**, municipio emissor inexistente **E0037**
- Prestador: CNPJ **E0080** / CPF **E0096** invalido, municipio diferente do emissor **E0041** / **E0084** / **E0099**
- Tomador: CNPJ **E0188** / CPF **E0206** invalido, igual ao prestador **E0202**, ausente com ISSQN retido **E0204**,
  sem endereco **E0237** / **E0241**, municipio inexistente **E0238**, endereco incompleto **E1235**
- Servico: local da prestacao **E0302**, \`cTribNac\` inexistente **E0310** ou 99.XX.XX **E0532**,
  grupo de obra **E0370** / **E0372**, grupo de evento **E0390** / **E0392**
- Valores: descontos **E0431** / **E0432**, somatorios **E0427** / **E0428**, deducoes **E0436** / **E0447** / **E0455**
- ISSQN: aliquota acima de 5% **E0595**, MEI com aliquota **E0600** ou retencao **E0583**, ME/EPP com retencao sem aliquota **E0621**

**IBS/CBS** (grupo \`IBSCBS\`, obrigatorio para competencia desde 01/10/2026)
- Prestador **nao optante** do Simples: o sandbox preenche \`cIndOp\` e \`cClassTrib\` pelo item da LC 116 (Anexo VIII) e calcula
  base, aliquotas e totais. Envie \`ibsCbs\` para escolher outros. Por isso o **E0855** so sai via \`_simular\`
- Optante do Simples: o grupo so sai se \`ibsCbs\` for enviado (opcao pelo regime regular)
- Rejeicoes: competencia antes de 2026 **E0850**, \`cClassTrib\` **E0958** / **E0959**, \`cIndOp\` **E0859** / **E0901** / **E0915**,
  incidencia no endereco do tomador sem ele **E0239** / **E0243**, imovel **E0928** / **E0929** / **E0931** / **E0932** / **E0938**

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
    '/nfse/substituir',
    {
      schema: {
        tags: ['NFS-e'],
        summary: 'Substituir NFS-e',
        description: `
Emite uma nova NFS-e no lugar de outra e cancela a original com o evento oficial **e105102**
(Cancelamento de NFS-e por Substituicao). As duas pontas sao gravadas juntas.

O corpo e o mesmo de \`POST /nfse/emitir\` mais o grupo \`substituicao\` (chave da original, motivo e descricao).
O DANFSe da original passa a sair com a marca **SUBSTITUIDA**, e o evento fica em \`GET /documentos/{chave}/evento\`.

**Regras** (alem de todas as da emissao)
- Chave invalida, ou de outro municipio/prestador **E0042** · inexistente **E0044** · ja cancelada **E0046**
- Fora do prazo do municipio (aqui, o mesmo do cancelamento) **E0050**; os motivos 01 e 02 nao tem prazo
- Motivo 99 sem descricao **E0078**
- Substituta de **nao optante**: nao muda competencia, \`cTribNac\` nem local da prestacao **E0059** / **E0062** / **E0064**
- Substituta de **optante do Simples**: nao muda competencia, tomador nem valor do servico **E0060** / **E0061** / **E0063**
        `.trim(),
        body: schemaSubstituirNfse,
        exemplo: EXEMPLO_SUBSTITUIR_NFSE,
        response: {
          200: schemaRespostaEmissao.describe('Substituta gerada (A000) ou rejeitada (sucesso=false)'),
          400: schemaErro,
        },
      },
    },
    async (request, reply) => reply.status(200).send(await substituirNfse(request.body)),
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
