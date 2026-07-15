// ─────────────────────────────────────────────
// Geracao de PDF SIMULADO (representacao grafica) de cada documento.
// Todo PDF recebe uma marca d'agua clara e repetida:
//   "AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL"
// Retorna o PDF em base64 para ir direto na resposta JSON.
// ─────────────────────────────────────────────

import PDFDocument from 'pdfkit'

interface DadosPdf {
  titulo: string // ex.: "NF-e - Nota Fiscal Eletronica"
  chaveOuId: string // chave de 44 digitos ou identificador
  rotuloChave: string // ex.: "Chave de Acesso", "CIOT", "Codigo"
  cstat: string
  motivo: string
  protocolo?: string
  // Pares rotulo/valor exibidos no corpo do documento.
  campos: Array<{ rotulo: string; valor: string | number | undefined | null }>
}

// Gera o PDF e devolve como base64.
export function gerarPdfBase64(dados: DadosPdf): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 50 })
      const pedacos: Buffer[] = []

      doc.on('data', (p: Buffer) => pedacos.push(p))
      doc.on('end', () => resolve(Buffer.concat(pedacos).toString('base64')))
      doc.on('error', reject)

      // ── Cabecalho ──
      doc.fontSize(16).fillColor('#111').text(dados.titulo, { align: 'center' })
      doc.moveDown(0.3)
      doc.fontSize(9).fillColor('#b00020').text('AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL', { align: 'center' })
      doc.moveDown(1)

      // ── Identificador / chave ──
      doc.fontSize(10).fillColor('#111')
      doc.font('Helvetica-Bold').text(`${dados.rotuloChave}: `, { continued: true })
      doc.font('Helvetica').text(dados.chaveOuId)

      if (dados.protocolo) {
        doc.font('Helvetica-Bold').text('Protocolo: ', { continued: true })
        doc.font('Helvetica').text(dados.protocolo)
      }
      doc.font('Helvetica-Bold').text('Situacao: ', { continued: true })
      doc.font('Helvetica').text(`${dados.cstat} - ${dados.motivo}`)
      doc.moveDown(1)

      // ── Linha separadora ──
      doc.strokeColor('#ccc').moveTo(50, doc.y).lineTo(545, doc.y).stroke()
      doc.moveDown(0.6)

      // ── Campos do documento ──
      doc.fontSize(10)
      for (const campo of dados.campos) {
        if (campo.valor === undefined || campo.valor === null || campo.valor === '') continue
        doc.font('Helvetica-Bold').fillColor('#333').text(`${campo.rotulo}: `, { continued: true })
        doc.font('Helvetica').fillColor('#111').text(String(campo.valor))
      }

      // ── Marca d'agua diagonal repetida ──
      aplicarMarcaDagua(doc)

      // ── Rodape ──
      doc.fontSize(7).fillColor('#888')
      doc.text(
        'Documento gerado por sistema de treinamento. Nao foi transmitido a SEFAZ, ANTT, prefeitura ou qualquer orgao oficial. Sem qualquer valor fiscal ou legal.',
        50,
        780,
        { width: 495, align: 'center' },
      )

      doc.end()
    } catch (erro) {
      reject(erro)
    }
  })
}

// Desenha a marca d'agua diagonal repetida por cima da pagina.
function aplicarMarcaDagua(doc: PDFKit.PDFDocument): void {
  doc.save()
  doc.rotate(-45, { origin: [300, 400] })
  doc.fontSize(26).fillColor('#e57373').opacity(0.25)
  for (let linha = -2; linha < 8; linha++) {
    doc.text('AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL', -150, 100 + linha * 90, {
      width: 900,
      align: 'center',
    })
  }
  doc.opacity(1).restore()
}
