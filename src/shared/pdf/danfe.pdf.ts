// ─────────────────────────────────────────────
// DANFE - Documento Auxiliar da Nota Fiscal Eletronica (modelo 55).
// Layout no padrao DANFE (canhoto, cabecalho emitente/DANFE/chave/barcode/
// QR, destinatario, itens, totais). pdfmake + marca d'agua de treinamento.
// (Sem arquivo de referencia do usuario - montado pelo padrao oficial.)
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa } from './base-pdf'
import { fmtDoc, fmtCep, fmtChave, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { qrSvg, codigoBarras } from './codigos-visuais'
import { DadosNfeXml } from '../xml/nfe.xml'

const FINALIDADES: Record<string, string> = { '1': 'Normal', '2': 'Complementar', '3': 'Ajuste', '4': 'Devolucao' }

export function gerarDanfe(d: DadosNfeXml): Promise<string> {
  const qr = qrSvg(`https://www.nfe.fazenda.sp.gov.br/qrcode?chNFe=${d.chave}&tpAmb=2`, 74)

  const itens = d.itens && d.itens.length > 0 ? d.itens : [{ descricao: 'ITEM DE TREINAMENTO', quantidade: 1, valorUnitario: d.valorTotal, valorTotal: d.valorTotal }]
  const linhasItens = itens.map((item, i) => {
    const vTotal = item.valorTotal ?? (item.valorUnitario ?? 0) * (item.quantidade ?? 1)
    return [
      { text: item.codigo ?? String(i + 1), fontSize: 6 },
      { text: item.descricao, fontSize: 6 },
      { text: item.ncm ?? '-', fontSize: 6, alignment: 'center' },
      { text: item.cfop ?? '5102', fontSize: 6, alignment: 'center' },
      { text: item.unidade ?? 'UN', fontSize: 6, alignment: 'center' },
      { text: fmtReal(item.quantidade ?? 1), fontSize: 6, alignment: 'right' },
      { text: fmtReal(item.valorUnitario ?? vTotal), fontSize: 6, alignment: 'right' },
      { text: fmtReal(vTotal), fontSize: 6, alignment: 'right' },
    ]
  })

  const content: any[] = [
    // ── Canhoto ──
    {
      table: {
        widths: ['*', 120],
        body: [
          [
            { text: `RECEBEMOS DE ${d.emit.nome ?? '-'} OS PRODUTOS CONSTANTES DA NOTA FISCAL INDICADA AO LADO`, fontSize: 5.5 },
            { stack: [{ text: 'NF-e Nº', fontSize: 5, color: '#555' }, { text: `${d.numero ?? '-'}  SERIE ${d.serie ?? '1'}`, fontSize: 8, bold: true }] },
          ],
          [{ text: 'DATA DE RECEBIMENTO / IDENTIFICACAO E ASSINATURA DO RECEBEDOR', fontSize: 5.5, colSpan: 2 }, {}],
        ],
      },
      layout: layoutCaixa,
    },
    { text: ' ', fontSize: 3 },

    // ── Cabecalho ──
    {
      table: {
        widths: ['*', 130, 90],
        body: [
          [
            {
              stack: [
                { text: d.emit.nome ?? '-', bold: true, fontSize: 11 },
                { text: enderecoLinha(d.emit.endereco), fontSize: 6.5 },
                { text: `${municipioUf(d.emit.endereco?.municipio, d.emit.endereco?.uf)}  CEP ${fmtCep(d.emit.endereco?.cep)}`, fontSize: 6.5 },
                { text: `CNPJ: ${fmtDoc(d.emit.cnpj)}   IE: ${d.emit.ie ?? '-'}`, fontSize: 6.5 },
              ],
            },
            {
              stack: [
                { text: 'DANFE', bold: true, fontSize: 14, alignment: 'center' },
                { text: 'Documento Auxiliar da Nota Fiscal Eletronica', fontSize: 5.5, alignment: 'center' },
                { text: ' ', fontSize: 2 },
                { table: { widths: ['*', '*'], body: [[campo('MODELO', '55'), campo('SERIE', d.serie ?? '1')], [campo('NUMERO', d.numero), campo('FINALIDADE', FINALIDADES[d.finNFe] ?? d.finNFe)]] }, layout: layoutCaixa },
              ],
            },
            { svg: qr, width: 74, alignment: 'center' },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Barcode + chave ──
    {
      table: {
        widths: ['*'],
        body: [[{ stack: [{ ...codigoBarras(d.chave, 520, 30), alignment: 'center' }, { text: 'CHAVE DE ACESSO', fontSize: 5, color: '#555' }, { text: fmtChave(d.chave), fontSize: 8, bold: true }, { text: `PROTOCOLO DE AUTORIZACAO: ${d.protocolo}  ${d.dhRecbto.replace('T', ' ').slice(0, 19)}`, fontSize: 6.5 }, { text: 'Consulta em www.nfe.fazenda.gov.br (AMBIENTE DE TREINAMENTO)', fontSize: 6, italics: true }] }]],
      },
      layout: layoutCaixa,
    },

    // ── Natureza / operacao ──
    { table: { widths: ['*', 'auto'], body: [[campo('NATUREZA DA OPERACAO', d.natOp ?? 'VENDA DE MERCADORIA'), campo('DATA EMISSAO', d.dhEmi.replace('T', ' ').slice(0, 19))]] }, layout: layoutCaixa },

    // ── Destinatario ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: ['*', 'auto', 'auto'],
        body: [
          [campo('DESTINATARIO', d.dest.nome), campo('CNPJ/CPF', fmtDoc(d.dest.cnpj ?? d.dest.cpf)), campo('IE', d.dest.ie)],
          [campo('ENDERECO', enderecoLinha(d.dest.endereco)), campo('MUNICIPIO/UF', municipioUf(d.dest.endereco?.municipio, d.dest.endereco?.uf)), campo('CEP', fmtCep(d.dest.endereco?.cep))],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Itens ──
    {
      margin: [0, 2, 0, 0],
      table: {
        headerRows: 1,
        widths: [24, '*', 42, 28, 24, 40, 48, 52],
        body: [
          [
            { text: 'COD', fontSize: 5.5, bold: true, fillColor: '#e8e8e8' },
            { text: 'DESCRICAO DO PRODUTO/SERVICO', fontSize: 5.5, bold: true, fillColor: '#e8e8e8' },
            { text: 'NCM', fontSize: 5.5, bold: true, fillColor: '#e8e8e8', alignment: 'center' },
            { text: 'CFOP', fontSize: 5.5, bold: true, fillColor: '#e8e8e8', alignment: 'center' },
            { text: 'UN', fontSize: 5.5, bold: true, fillColor: '#e8e8e8', alignment: 'center' },
            { text: 'QTD', fontSize: 5.5, bold: true, fillColor: '#e8e8e8', alignment: 'right' },
            { text: 'V.UNIT', fontSize: 5.5, bold: true, fillColor: '#e8e8e8', alignment: 'right' },
            { text: 'V.TOTAL', fontSize: 5.5, bold: true, fillColor: '#e8e8e8', alignment: 'right' },
          ],
          ...linhasItens,
        ],
      },
      layout: layoutCaixa,
    },

    // ── Totais ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*', '*', '*'], body: [[campo('BASE DE CALCULO ICMS', 'R$ 0,00'), campo('VALOR DO ICMS', 'R$ 0,00'), { stack: [{ text: 'VALOR TOTAL DA NOTA', fontSize: 5, color: '#555' }, { text: `R$ ${fmtReal(d.valorTotal)}`, fontSize: 11, bold: true }] }]] },
      layout: layoutCaixa,
    },

    // ── Info complementares ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*'], body: [[{ stack: [{ text: 'INFORMACOES COMPLEMENTARES', bold: true, fontSize: 6.5 }, { text: d.infAdic ?? 'Documento emitido em ambiente de treinamento, sem valor fiscal.', fontSize: 6 }] }]] },
      layout: layoutCaixa,
    },
  ]

  return gerarPdfBase64({ content })
}
