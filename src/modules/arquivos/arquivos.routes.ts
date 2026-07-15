// ─────────────────────────────────────────────
// Download e preview dos arquivos gerados (XML/JSON, PDF e evento de
// cancelamento). Permite o ERP baixar o arquivo, e o usuario abrir uma
// pagina de preview no navegador para visualizar e baixar na maquina.
//   GET /documentos/:chave/xml       -> baixa o XML (ou JSON do CIOT/VPO)
//   GET /documentos/:chave/pdf       -> abre/baixa o PDF (?download=1 forca)
//   GET /documentos/:chave/evento    -> baixa o XML do evento de cancelamento
//   GET /documentos/:chave/visualizar-> pagina HTML de preview (PDF + XML)
// ─────────────────────────────────────────────

import { FastifyInstance } from 'fastify'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { NaoEncontrado } from '../../shared/erros/erros-http'

// CIOT e VPO guardam JSON no lugar do XML; os demais guardam XML.
function extensaoDocumento(tipo: string): 'xml' | 'json' {
  return tipo === 'CIOT' || tipo === 'VALEPEDAGIO' ? 'json' : 'xml'
}

export async function rotasArquivos(app: FastifyInstance) {
  // Baixa o XML (ou JSON) do documento.
  app.get('/documentos/:chave/xml', async (request, reply) => {
    const { chave } = request.params as { chave: string }
    const doc = await documentosRepo.buscarPorChave(chave)
    if (!doc || !doc.xml) throw new NaoEncontrado('XML/JSON nao encontrado para este documento')
    const ext = extensaoDocumento(doc.tipo)
    const mime = ext === 'json' ? 'application/json' : 'application/xml'
    return reply
      .header('Content-Type', `${mime}; charset=utf-8`)
      .header('Content-Disposition', `attachment; filename="${chave}.${ext}"`)
      .send(doc.xml)
  })

  // Abre (inline) ou baixa (?download=1) o PDF.
  app.get('/documentos/:chave/pdf', async (request, reply) => {
    const { chave } = request.params as { chave: string }
    const { download } = request.query as { download?: string }
    const doc = await documentosRepo.buscarPorChave(chave)
    if (!doc || !doc.pdfBase64) throw new NaoEncontrado('PDF nao encontrado para este documento')
    const disposicao = download ? 'attachment' : 'inline'
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `${disposicao}; filename="${chave}.pdf"`)
      .send(Buffer.from(doc.pdfBase64, 'base64'))
  })

  // Baixa o XML do evento de cancelamento (se houver).
  app.get('/documentos/:chave/evento', async (request, reply) => {
    const { chave } = request.params as { chave: string }
    const doc = await documentosRepo.buscarPorChave(chave)
    if (!doc || !doc.xmlEvento) throw new NaoEncontrado('Nenhum evento de cancelamento para este documento')
    return reply
      .header('Content-Type', 'application/xml; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${chave}-evento.xml"`)
      .send(doc.xmlEvento)
  })

  // Pagina HTML de preview: mostra o PDF embutido, o XML e botoes de download.
  app.get('/documentos/:chave/visualizar', async (request, reply) => {
    const { chave } = request.params as { chave: string }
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
  })
}
