// ─────────────────────────────────────────────
// Geracao dos codigos visuais dos DANFEs: QR Code (real, via lib qrcode)
// e um codigo de barras (representacao visual a partir da chave de 44
// digitos - nao precisa ser escaneavel, os documentos sao de treinamento).
// ─────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-var-requires
const QRCode = require('qrcode')

// Gera um SVG do QR Code de forma SINCRONA (a partir da matriz de modulos).
// Retorna string SVG que o pdfmake consome via { svg: ... }.
export function qrSvg(texto: string, tamanho = 90): string {
  const qr = QRCode.create(texto, { errorCorrectionLevel: 'M' })
  const modulos: number = qr.modules.size
  const dados: { get(x: number, y: number): number } = qr.modules
  const escala = tamanho / modulos
  let rects = ''
  for (let y = 0; y < modulos; y++) {
    for (let x = 0; x < modulos; x++) {
      if (dados.get(x, y)) {
        rects += `<rect x="${(x * escala).toFixed(2)}" y="${(y * escala).toFixed(2)}" width="${escala.toFixed(2)}" height="${escala.toFixed(2)}"/>`
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tamanho}" height="${tamanho}" viewBox="0 0 ${tamanho} ${tamanho}"><rect width="${tamanho}" height="${tamanho}" fill="#fff"/><g fill="#000">${rects}</g></svg>`
}

// Desenha um "codigo de barras" no estilo Code128 a partir dos digitos da
// chave, usado como elemento visual (canvas de retangulos do pdfmake).
export function codigoBarras(chave: string, largura = 320, altura = 34): any {
  const digitos = (chave ?? '').replace(/\D/g, '')
  const barras: any[] = []
  let x = 0
  // Barras de guarda + barras de largura variavel derivadas de cada digito.
  const sequencia = `0${digitos}0`
  for (let i = 0; i < sequencia.length && x < largura; i++) {
    const d = Number(sequencia[i])
    const larguraBarra = 1 + (d % 3) // 1..3
    const preenchida = i % 2 === 0
    if (preenchida) {
      barras.push({ type: 'rect', x, y: 0, w: larguraBarra, h: altura, color: '#000000' })
    }
    x += larguraBarra + 1
  }
  return { canvas: barras }
}
