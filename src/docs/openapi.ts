// ─────────────────────────────────────────────
// Documentacao OpenAPI (Swagger) + Swagger UI.
//
// A documentacao e AUTOMATICA: cada rota declara o schema Zod do corpo,
// dos parametros e das respostas, e este modulo converte tudo em OpenAPI 3.
// Ou seja, mexeu no schema da rota -> a documentacao muda junto.
//
//   GET /docs        -> Swagger UI (interface para testar)
//   GET /docs/json   -> especificacao OpenAPI em JSON (importavel no Insomnia/Postman)
//   GET /docs/yaml   -> especificacao OpenAPI em YAML
// ─────────────────────────────────────────────

import { FastifyInstance, FastifySchema } from 'fastify'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import { jsonSchemaTransform } from 'fastify-type-provider-zod'
import { ambiente } from '../config/ambiente'

// Campos extras aceitos no `schema` das rotas (usados so na documentacao).
declare module 'fastify' {
  interface FastifySchema {
    // Corpo de exemplo que o Swagger UI ja deixa preenchido no "Try it out".
    exemplo?: unknown
    // Resposta de exemplo mostrada no status 200.
    exemploResposta?: unknown
  }
}

// ── Tags: viram os grupos do Swagger UI, na ordem declarada ──
export const TAGS = [
  { name: 'Sandbox', description: 'Status do servico e informacoes gerais do ambiente de treinamento' },
  { name: 'NF-e', description: 'Nota Fiscal Eletronica (modelo 55) - emissao, cancelamento (prazo 24h), carta de correcao, comprovante de entrega, manifestacao do destinatario, inutilizacao e status do servico' },
  { name: 'NFC-e', description: 'Nota Fiscal de Consumidor Eletronica (modelo 65) - emissao, inutilizacao, contingencia off-line, cancelamento (30 minutos), cancelamento por substituicao (7 dias) e status do servico' },
  { name: 'CT-e', description: 'Conhecimento de Transporte Eletronico (modelo 57) - emissao, CT-e Simplificado, cancelamento (prazo 7 dias, bloqueado por MDF-e ativo), carta de correcao, comprovante de entrega, desacordo e status do servico' },
  { name: 'CT-e OS', description: 'Conhecimento de Transporte Eletronico para Outros Servicos (modelo 67) - transporte de pessoas, de valores e excesso de bagagem' },
  { name: 'MDF-e', description: 'Manifesto Eletronico de Documentos Fiscais (modelo 58) - emissao, encerramento (evento 132), cancelamento (prazo 24h), inclusao de condutor e de NF-e, nao encerrados e status do servico' },
  { name: 'NFS-e', description: 'Nota Fiscal de Servico Eletronica (Padrao Nacional) - emissao, substituicao e cancelamento (prazo 30 dias)' },
  { name: 'CIOT', description: 'Codigo Identificador da Operacao de Transporte (ANTT) - piso minimo de frete, retificacao, encerramento e cancelamento ate 24h antes da viagem' },
  { name: 'Vale-Pedagio', description: 'Vale-Pedagio Obrigatorio (ANTT) - vedado pagamento em especie, fornecimento ate o embarque' },
  { name: 'Arquivos', description: 'Download e preview dos arquivos gerados: XML/JSON, PDF e XML do evento' },
  { name: 'Consulta', description: 'Consulta dos documentos emitidos e dos catalogos de codigos reais' },
]

const DESCRICAO = `
**Sandbox de emissao e cancelamento de documentos fiscais e de transporte** para
**AMBIENTE DE TREINAMENTO**.

> ⚠️ **SEM VALOR FISCAL.** A API **simula** os emissores oficiais e **nunca**
> se comunica com SEFAZ, ANTT, prefeituras ou qualquer webservice real.
> O que ela devolve, porem, usa os **codigos e as regras reais** de cada documento.

---

### Como integrar (o basico)

1. Chame \`POST /<documento>/emitir\` com o payload do documento.
2. A resposta traz \`cstat\`, \`mensagem\`, \`chaveAcesso\`, \`protocolo\`, o \`xml\` completo,
   o \`pdfBase64\` e o bloco **\`arquivos\`** com as URLs prontas para baixar/visualizar.
3. Para cancelar, chame \`POST /<documento>/cancelar\` com a chave e a justificativa.

### Regra de ouro: rejeicao fiscal **nao** e erro HTTP

Igual aos webservices reais, uma **rejeicao** volta com **HTTP 200** e o corpo
\`{ "sucesso": false, "cstat": "207", "mensagem": "Rejeicao: CNPJ do emitente invalido" }\`.
Erro **HTTP 400** so acontece em falha **estrutural** (JSON malformado, campo obrigatorio
faltando, tipo errado).

### Campo \`_simular\` (o coringa do treinamento)

Qualquer rota de emissao/cancelamento aceita o campo opcional \`_simular\` com **qualquer
codigo do catalogo daquele documento**, e a API responde exatamente aquele codigo — util
para o ERP testar o tratamento de rejeicoes sem precisar montar o cenario.
Consulte os codigos disponiveis em \`GET /catalogos/{tipo}\`.
Codigo inexistente no catalogo -> HTTP 400.

### Arquivos gerados

Toda emissao guarda o XML (no layout oficial) e o PDF da representacao grafica.
Eles voltam na resposta e tambem ficam disponiveis em:

- \`GET /documentos/{chave}/xml\` — XML (ou JSON de integracao, no CIOT/Vale-Pedagio)
- \`GET /documentos/{chave}/pdf\` — PDF (\`?download=1\` forca o download)
- \`GET /documentos/{chave}/evento\` — XML do evento de cancelamento/encerramento
- \`GET /documentos/{chave}/eventos\` — lista dos eventos (carta de correcao, comprovante de entrega, condutor...)
- \`GET /documentos/{chave}/visualizar\` — pagina HTML com o PDF e o XML lado a lado

Depois do cancelamento ou da substituicao, o PDF sai com a marca **CANCELADA** ou **SUBSTITUIDA**.

### Prazos de cancelamento (configuraveis por variavel de ambiente)

| Documento | Prazo |
|---|---|
| NF-e | 24 horas |
| NFC-e | 30 minutos (fixo); por substituicao, 7 dias |
| CT-e e CT-e OS | 7 dias (CT-e: **bloqueado** enquanto houver MDF-e AUTORIZADO transportando-o -> rejeicao **528**) |
| MDF-e | 24 horas (precisa nao estar encerrado) |
| NFS-e | 30 dias |
| CIOT | ate **24h antes** do inicio da viagem |

### Fluxo completo do transporte

\`\`\`
CT-e emitido -> MDF-e emitido vinculando o CT-e
             -> cancelar CT-e agora = REJEICAO 528
             -> encerrar MDF-e (evento 132)
             -> cancelar CT-e = 101 cancelamento homologado
\`\`\`
`.trim()

// ── Servidor exibido no Swagger UI ──
// Se URL_PUBLICA estiver definida (deploy), ela e a base; senao, localhost.
const URL_BASE = ambiente.URL_PUBLICA || `http://localhost:${ambiente.PORT}`

type EntradaTransform = Parameters<typeof jsonSchemaTransform>[0]
type SchemaLivre = Record<string, unknown>

// ─────────────────────────────────────────────
// Transformacao Zod -> OpenAPI.
// Usa o transform padrao do fastify-type-provider-zod e acrescenta duas
// facilidades nossas:
//   1. respostas "cruas" (arquivos binarios: PDF, XML, HTML) passam direto,
//      sem tentar converter de Zod;
//   2. os campos `exemplo` e `exemploResposta` da rota viram o exemplo que o
//      Swagger UI ja deixa preenchido no "Try it out".
// ─────────────────────────────────────────────
export function transformarSchema(entrada: EntradaTransform) {
  const { schema } = entrada
  if (!schema) return jsonSchemaTransform(entrada)

  const { exemplo, exemploResposta, response, ...resto } = schema as SchemaLivre & FastifySchema

  // Separa as respostas Zod (convertidas) das cruas (binarias, ja em OpenAPI).
  const respostasZod: SchemaLivre = {}
  const respostasCruas: SchemaLivre = {}
  for (const [status, resposta] of Object.entries((response ?? {}) as SchemaLivre)) {
    const ehZod = typeof (resposta as { safeParse?: unknown })?.safeParse === 'function'
    if (ehZod) respostasZod[status] = resposta
    else respostasCruas[status] = resposta
  }

  const convertido = jsonSchemaTransform({ ...entrada, schema: { ...resto, response: respostasZod } as FastifySchema })
  const resultado = convertido.schema as SchemaLivre

  // Devolve as respostas binarias intactas.
  if (Object.keys(respostasCruas).length > 0) {
    resultado.response = { ...((resultado.response as SchemaLivre) ?? {}), ...respostasCruas }
  }

  // `examples` (array) no JSON Schema vira o exemplo do corpo no Swagger UI.
  if (exemplo && resultado.body) {
    ;(resultado.body as SchemaLivre).examples = [exemplo]
  }
  if (exemploResposta && (resultado.response as SchemaLivre)?.['200']) {
    ;((resultado.response as SchemaLivre)['200'] as SchemaLivre).examples = [exemploResposta]
  }

  return { schema: resultado as FastifySchema, url: convertido.url }
}

// ── Helper para documentar rotas que devolvem ARQUIVO (nao JSON) ──
// O Swagger UI mostra o botao "Download file" para esse tipo de resposta.
export function respostaArquivo(descricao: string, mime: string) {
  return {
    description: descricao,
    content: { [mime]: { schema: { type: 'string', format: 'binary' } } },
  }
}

// ── Registro dos plugins ──
export async function registrarDocumentacao(app: FastifyInstance) {
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Sandbox SEFAZ/ANTT - Documentos Fiscais e de Transporte',
        description: DESCRICAO,
        version: '1.0.0',
        contact: { name: 'Ederson Arruda Ceccato' },
        license: { name: 'MIT' },
      },
      servers: [{ url: URL_BASE, description: 'Sandbox de treinamento (sem valor fiscal)' }],
      tags: TAGS,
    },
    transform: transformarSchema,
  })

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
      displayRequestDuration: true,
      tryItOutEnabled: true,
      persistAuthorization: true,
      defaultModelsExpandDepth: 0, // esconde a lista de "Schemas" no rodape
    },
    staticCSP: true,
  })
}
