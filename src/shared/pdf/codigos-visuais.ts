// ─────────────────────────────────────────────
// Geracao dos codigos visuais dos PDFs: QR Code (via lib qrcode) e codigo
// de barras CODE-128 da chave de acesso. Os dois sao escaneaveis.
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

// Larguras (barra, espaco, barra...) dos simbolos 0-105 do Code 128 + Stop (106).
const CODE128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 ' +
  '232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 ' +
  '313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 ' +
  '111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 ' +
  '114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'
).split(' ')
const TROCA_PARA_A = 101
const TROCA_PARA_C = 99
const INICIO_C = 105
const FIM = 106

const pares = (digitos: string): number[] => (digitos.match(/../g) ?? []).map(Number)

// Codigo de barras CODE-128C da chave de acesso (MOC, Anexo II). Chave com CNPJ
// alfanumerico usa o conjunto A so no trecho do CNPJ (NT Conjunta 2025.001).
export function codigoBarras(chave: string, largura = 320, altura = 34): any {
  const c = (chave ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
  const simbolos = /^\d*$/.test(c)
    ? [INICIO_C, ...pares(c)]
    : [
        INICIO_C,
        ...pares(c.slice(0, 6)),
        TROCA_PARA_A,
        ...[...c.slice(6, 18)].map((ch) => ch.charCodeAt(0) - 32),
        TROCA_PARA_C,
        ...pares(c.slice(18)),
      ]
  const dv = simbolos.reduce((soma, valor, i) => soma + valor * Math.max(i, 1), 0) % 103
  const larguras = [...simbolos, dv, FIM].flatMap((v) => [...CODE128[v]].map(Number))
  const modulo = largura / larguras.reduce((a, b) => a + b, 0)

  const barras: any[] = []
  let x = 0
  larguras.forEach((l, i) => {
    if (i % 2 === 0) barras.push({ type: 'rect', x, y: 0, w: l * modulo, h: altura, color: '#000000' })
    x += l * modulo
  })
  return { canvas: barras }
}
