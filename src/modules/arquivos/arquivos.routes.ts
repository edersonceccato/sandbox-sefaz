// ─────────────────────────────────────────────
// Download e preview dos arquivos gerados (XML/JSON, PDF e evento de
// cancelamento). Permite o ERP baixar o arquivo, e o usuario abrir uma
// pagina de preview no navegador para visualizar e baixar na maquina.
//   GET /documentos/:chave/xml       -> baixa o XML (ou JSON do CIOT/VPO)
//   GET /documentos/:chave/pdf       -> abre/baixa o PDF (?download=1 forca)
//   GET /documentos/:chave/evento    -> baixa o XML do evento de cancelamento
//   GET /documentos/:chave/visualizar-> pagina HTML de preview (PDF + XML)
// ─────────────────────────────────────────────

import { z } from 'zod'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { NaoEncontrado } from '../../shared/erros/erros-http'
import { schemaErro } from '../../shared/schemas/respostas'
import { respostaArquivo } from '../../docs/openapi'

// CIOT e VPO guardam JSON no lugar do XML; os demais guardam XML.
function extensaoDocumento(tipo: string): 'xml' | 'json' {
  return tipo === 'CIOT' || tipo === 'VALEPEDAGIO' ? 'json' : 'xml'
}

// Parametro de rota comum a todas as rotas de arquivo.
const schemaParamsChave = z.object({
  chave: z
    .string()
    .describe('Chave de acesso de 44 digitos (NF-e/CT-e/MDF-e) ou identificador proprio (CIOT, codigo do Vale-Pedagio, chave da NFS-e)'),
})

export const rotasArquivos: FastifyPluginAsyncZod = async (app) => {
  // Baixa o XML (ou JSON) do documento.
  app.get(
    '/documentos/:chave/xml',
    {
      schema: {
        tags: ['Arquivos'],
        summary: 'Baixar o XML do documento',
        description: `
Devolve o **arquivo** do documento, no layout oficial, com \`Content-Disposition: attachment\`:

- NF-e e NFC-e -> \`nfeProc\` · CT-e -> \`cteProc\` (Simplificado: \`cteSimpProc\`) · CT-e OS -> \`cteOSProc\` · MDF-e -> \`mdfeProc\` · NFS-e -> \`NFSe\` + \`DPS\`
- **CIOT e Vale-Pedagio** guardam o **JSON de integracao da ANTT** (o arquivo sai como \`.json\`)

No Swagger UI, use o botao **Download file** que aparece na resposta.
        `.trim(),
        params: schemaParamsChave,
        response: {
          200: respostaArquivo('Arquivo XML do documento (ou JSON, no CIOT/Vale-Pedagio)', 'application/xml'),
          404: schemaErro.describe('Documento sem XML/JSON gravado'),
        },
      },
    },
    async (request, reply) => {
      const { chave } = request.params
      const doc = await documentosRepo.buscarPorChave(chave)
      if (!doc || !doc.xml) throw new NaoEncontrado('XML/JSON nao encontrado para este documento')
      const ext = extensaoDocumento(doc.tipo)
      const mime = ext === 'json' ? 'application/json' : 'application/xml'
      return reply
        .header('Content-Type', `${mime}; charset=utf-8`)
        .header('Content-Disposition', `attachment; filename="${chave}.${ext}"`)
        .send(doc.xml)
    },
  )

  // Abre (inline) ou baixa (?download=1) o PDF.
  app.get(
    '/documentos/:chave/pdf',
    {
      schema: {
        tags: ['Arquivos'],
        summary: 'Abrir ou baixar o PDF (representacao grafica)',
        description: `
Devolve o **PDF** da representacao grafica do documento:
**DANFE** (NF-e), **DANFE NFC-e** (NFC-e), **DACTE** (CT-e), **DACTE OS** (CT-e OS), **DAMDFE** (MDF-e), **DANFSe** (NFS-e) ou o
**comprovante** (CIOT / Vale-Pedagio) — com codigo de barras, QR Code e marca d agua de treinamento.

Por padrao abre no navegador (\`inline\`). Use \`?download=1\` para forcar o download.
No Swagger UI, use o botao **Download file** que aparece na resposta.
        `.trim(),
        params: schemaParamsChave,
        querystring: z.object({
          download: z.string().optional().describe('Informe 1 para forcar o download em vez de abrir no navegador'),
        }),
        response: {
          200: respostaArquivo('Arquivo PDF da representacao grafica', 'application/pdf'),
          404: schemaErro.describe('Documento sem PDF gravado'),
        },
      },
    },
    async (request, reply) => {
      const { chave } = request.params
      const { download } = request.query
      const doc = await documentosRepo.buscarPorChave(chave)
      if (!doc || !doc.pdfBase64) throw new NaoEncontrado('PDF nao encontrado para este documento')
      const disposicao = download ? 'attachment' : 'inline'
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `${disposicao}; filename="${chave}.pdf"`)
        .send(Buffer.from(doc.pdfBase64, 'base64'))
    },
  )

  // Baixa o XML do evento de cancelamento (se houver).
  app.get(
    '/documentos/:chave/evento',
    {
      schema: {
        tags: ['Arquivos'],
        summary: 'Baixar o XML do evento (cancelamento/encerramento)',
        description: `
Devolve o XML do evento registrado no documento — \`procEventoNFe\`, \`procEventoCTe\` ou
\`procEventoMDFe\` (tpEvento **110111** cancelamento, **110112** encerramento do MDF-e) ou o evento **e101101** da NFS-e.

So existe **depois** de cancelar (ou encerrar, no caso do MDF-e).
        `.trim(),
        params: schemaParamsChave,
        response: {
          200: respostaArquivo('XML do evento vinculado ao documento', 'application/xml'),
          404: schemaErro.describe('O documento ainda nao tem evento registrado'),
        },
      },
    },
    async (request, reply) => {
      const { chave } = request.params
      const doc = await documentosRepo.buscarPorChave(chave)
      if (!doc || !doc.xmlEvento) throw new NaoEncontrado('Nenhum evento de cancelamento para este documento')
      return reply
        .header('Content-Type', 'application/xml; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${chave}-evento.xml"`)
        .send(doc.xmlEvento)
    },
  )

  // Pagina HTML de preview: mostra o PDF embutido, o XML e botoes de download.
  app.get(
    '/documentos/:chave/visualizar',
    {
      schema: {
        tags: ['Arquivos'],
        summary: 'Visualizar o documento no navegador (pagina HTML)',
        description: `
Pagina HTML de preview com o **PDF embutido**, o **XML** lado a lado e os botoes de download.

E o link mais util para o usuario final: abra
\`/documentos/{chave}/visualizar\` no navegador para conferir o que foi gerado.
Tambem volta pronto no campo \`arquivos.visualizar\` de toda emissao.
        `.trim(),
        params: schemaParamsChave,
        response: {
          200: respostaArquivo('Pagina HTML de preview do documento', 'text/html'),
          404: schemaErro.describe('Documento nao encontrado'),
        },
      },
    },
    async (request, reply) => {
      const { chave } = request.params
      const doc = await documentosRepo.buscarPorChave(chave)
      if (!doc) throw new NaoEncontrado('Documento nao encontrado')

      const ext = extensaoDocumento(doc.tipo)
      const xmlEscapado = (doc.xml ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')

      const html = `<!doctype html>
<html lang="pt-br">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${doc.tipo} ${chave}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, Segoe UI, Roboto, sans-serif; background: #eef1f5; color: #1a2233; }
  header { background: #b00020; color: #fff; padding: 10px 16px; }
  header .aviso { font-size: 12px; opacity: .9; }
  .barra { display: flex; gap: 8px; flex-wrap: wrap; padding: 12px 16px; background: #fff; border-bottom: 1px solid #dde; position: sticky; top: 0; }
  .barra a { text-decoration: none; background: #1f6feb; color: #fff; padding: 8px 14px; border-radius: 6px; font-size: 13px; font-weight: 600; }
  .barra a.secundario { background: #444c56; }
  .meta { padding: 8px 16px; font-size: 13px; color: #4a5568; }
  .meta b { color: #1a2233; }
  main { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 12px 16px; }
  @media (max-width: 900px) { main { grid-template-columns: 1fr; } }
  .painel { background: #fff; border: 1px solid #dde; border-radius: 8px; overflow: hidden; }
  .painel h2 { margin: 0; font-size: 13px; padding: 8px 12px; background: #f4f6f9; border-bottom: 1px solid #dde; }
  iframe { width: 100%; height: 78vh; border: 0; }
  pre { margin: 0; padding: 12px; font-size: 11px; line-height: 1.45; overflow: auto; height: 78vh; background: #0d1117; color: #c9d1d9; }
</style>
</head>
<body>
  <header>
    <div><b>${doc.tipo}</b> &middot; ${chave}</div>
    <div class="aviso">AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL</div>
  </header>
  <div class="barra">
    <a href="/documentos/${chave}/pdf?download=1">⬇ Baixar PDF</a>
    <a class="secundario" href="/documentos/${chave}/xml">⬇ Baixar ${ext.toUpperCase()}</a>
    ${doc.xmlEvento ? `<a class="secundario" href="/documentos/${chave}/evento">⬇ Baixar evento (cancelamento)</a>` : ''}
    <a class="secundario" href="/documentos/${chave}/pdf" target="_blank">↗ Abrir PDF em nova aba</a>
  </div>
  <div class="meta">
    Status: <b>${doc.status}</b> &middot; cStat: <b>${doc.cstat}</b> &middot; ${doc.motivo}
    ${doc.protocolo ? `&middot; Protocolo: <b>${doc.protocolo}</b>` : ''}
  </div>
  <main>
    <div class="painel">
      <h2>PDF (representacao grafica)</h2>
      <iframe src="/documentos/${chave}/pdf" title="PDF"></iframe>
    </div>
    <div class="painel">
      <h2>${ext.toUpperCase()}</h2>
      <pre>${xmlEscapado}</pre>
    </div>
  </main>
</body>
</html>`

      return reply.header('Content-Type', 'text/html; charset=utf-8').send(html)
    },
  )
}
