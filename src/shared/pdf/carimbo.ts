// ─────────────────────────────────────────────
// Carimba o PDF ja gravado com "CANCELADO/CANCELADA" em todas as paginas,
// sem precisar remontar o documento.
// ─────────────────────────────────────────────

import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'

const TAMANHO = 90

export async function carimbarCancelado(pdfBase64: string, texto: string): Promise<string> {
  const pdf = await PDFDocument.load(pdfBase64, { updateMetadata: false })
  const fonte = await pdf.embedFont(StandardFonts.HelveticaBold)
  const metade = (fonte.widthOfTextAtSize(texto, TAMANHO) / 2) * Math.SQRT1_2 // projecao a 45 graus
  for (const pagina of pdf.getPages()) {
    pagina.drawText(texto, {
      x: pagina.getWidth() / 2 - metade,
      y: pagina.getHeight() / 2 - metade,
      size: TAMANHO,
      font: fonte,
      color: rgb(0.8, 0, 0),
      opacity: 0.35,
      rotate: degrees(45),
    })
  }
  return Buffer.from(await pdf.save()).toString('base64')
}
