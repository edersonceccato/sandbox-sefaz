// ─────────────────────────────────────────────
// Carimba o PDF ja gravado com "CANCELADO/CANCELADA" em todas as paginas,
// sem precisar remontar o documento.
// ─────────────────────────────────────────────

import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'

const TAMANHO = 90 // maximo, na folha A4

export async function carimbarCancelado(pdfBase64: string, texto: string): Promise<string> {
  const pdf = await PDFDocument.load(pdfBase64, { updateMetadata: false })
  const fonte = await pdf.embedFont(StandardFonts.HelveticaBold)
  for (const pagina of pdf.getPages()) {
    // Em pagina estreita (bobina da NFC-e) a letra diminui para o texto caber na diagonal.
    const tamanho = Math.min(TAMANHO, (pagina.getWidth() * 0.85 * Math.SQRT2) / fonte.widthOfTextAtSize(texto, 1))
    const metade = (fonte.widthOfTextAtSize(texto, tamanho) / 2) * Math.SQRT1_2 // projecao a 45 graus
    pagina.drawText(texto, {
      x: pagina.getWidth() / 2 - metade,
      y: pagina.getHeight() / 2 - metade,
      size: tamanho,
      font: fonte,
      color: rgb(0.8, 0, 0),
      opacity: 0.35,
      rotate: degrees(45),
    })
  }
  return Buffer.from(await pdf.save()).toString('base64')
}
