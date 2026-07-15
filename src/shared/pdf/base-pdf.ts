// ─────────────────────────────────────────────
// Infraestrutura de geracao de PDF com pdfmake.
// Usa as fontes PADRAO do PDF (Helvetica) - nao precisa embarcar .ttf.
// Toda pagina recebe automaticamente a marca d'agua diagonal de
// "AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL".
// ─────────────────────────────────────────────

// pdfmake em Node (v0.2.x): o pacote exporta diretamente o construtor.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PdfPrinter = require('pdfmake')

// As 14 fontes padrao do PDF dispensam arquivos .ttf.
// Times = serifada (visual dos DANFE/DACTE reais); Helvetica = sans-serif.
const printer = new PdfPrinter({
  Helvetica: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique',
  },
  Times: {
    normal: 'Times-Roman',
    bold: 'Times-Bold',
    italics: 'Times-Italic',
    bolditalics: 'Times-BoldItalic',
  },
})

export const AVISO_PDF = 'AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL'

// Cores usadas nos layouts.
export const COR_LINHA = '#000000'
export const COR_ROTULO = '#555555'
export const COR_BOX = '#f2f2f2'

// Gera o PDF a partir de uma docDefinition do pdfmake e devolve base64.
export function gerarPdfBase64(docDefinition: any): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const { defaultStyle: estiloExtra, ...resto } = docDefinition ?? {}
      const doc = {
        pageSize: 'A4',
        pageMargins: [18, 16, 18, 26],
        defaultStyle: { font: 'Helvetica', fontSize: 7, color: '#000000', ...(estiloExtra ?? {}) },
        // Marca d'agua diagonal em toda pagina.
        watermark: { text: AVISO_PDF, color: '#e53935', opacity: 0.12, bold: true, fontSize: 26 },
        // Rodape com o aviso de treinamento.
        footer: (paginaAtual: number, totalPaginas: number) => ({
          columns: [
            {
              text: 'Ambiente de treinamento. Sem valor fiscal ou legal. Nao transmitido a SEFAZ/ANTT/prefeitura.',
              fontSize: 5,
              color: '#888888',
              margin: [18, 0, 0, 0],
            },
            { text: `${paginaAtual}/${totalPaginas}`, fontSize: 5, color: '#888888', alignment: 'right', margin: [0, 0, 18, 0] },
          ],
        }),
        ...resto,
      }
      const pdfDoc = printer.createPdfKitDocument(doc)
      const pedacos: Buffer[] = []
      pdfDoc.on('data', (p: Buffer) => pedacos.push(p))
      pdfDoc.on('end', () => resolve(Buffer.concat(pedacos).toString('base64')))
      pdfDoc.on('error', reject)
      pdfDoc.end()
    } catch (erro) {
      reject(erro)
    }
  })
}

// ── Helpers de layout ──

// Layout de tabela com bordas finas pretas (padrao dos DANFEs reais).
export const layoutCaixa = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => '#000000',
  vLineColor: () => '#000000',
  paddingLeft: () => 3,
  paddingRight: () => 3,
  paddingTop: () => 1.5,
  paddingBottom: () => 1.5,
}

// Layout sem bordas verticais (linhas horizontais apenas).
export const layoutLinhas = {
  hLineWidth: (i: number) => (i === 0 ? 0 : 0.5),
  vLineWidth: () => 0,
  hLineColor: () => '#cccccc',
  paddingLeft: () => 2,
  paddingRight: () => 2,
  paddingTop: () => 1.5,
  paddingBottom: () => 1.5,
}

// Celula rotulo+valor (rotulo pequeno em cima, valor embaixo).
export function campo(rotulo: string, valor: unknown, colSpan?: number): any {
  const celula: any = {
    stack: [
      { text: rotulo, fontSize: 5, color: COR_ROTULO },
      { text: valor === undefined || valor === null || valor === '' ? '-' : String(valor), fontSize: 7.5, bold: true },
    ],
  }
  if (colSpan) celula.colSpan = colSpan
  return celula
}

// Placeholder de logo do emitente (troque depois pela logo real).
// Renderiza uma caixa cinza com a palavra "LOGO".
export function logoPlaceholder(largura = 46, altura = 30): any {
  return {
    table: { widths: [largura], heights: [altura], body: [[{ text: 'LOGO', alignment: 'center', color: '#bbbbbb', fontSize: 7, margin: [0, altura / 2 - 5, 0, 0] }]] },
    layout: {
      hLineWidth: () => 0.5,
      vLineWidth: () => 0.5,
      hLineColor: () => '#cccccc',
      vLineColor: () => '#cccccc',
    },
  }
}

// Titulo de secao (faixa cinza em negrito).
export function tituloSecao(texto: string): any {
  return {
    table: { widths: ['*'], body: [[{ text: texto, bold: true, fontSize: 7.5, fillColor: '#e8e8e8', margin: [2, 1, 2, 1] }]] },
    layout: 'noBorders',
    margin: [0, 2, 0, 0],
  }
}
