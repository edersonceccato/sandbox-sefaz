// ─────────────────────────────────────────────
// DANFE NFC-e: cupom em bobina de 80 mm, altura conforme o conteudo.
// Divisoes do Manual de Padroes Tecnicos do DANFE NFC-e e QR Code: cabecalho, itens,
// totais e pagamento, consulta pela chave, consumidor, identificacao/protocolo e QR Code.
// ─────────────────────────────────────────────

import { gerarPdfBase64 } from './base-pdf'
import { fmtChave, fmtDoc, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { qrSvg } from './codigos-visuais'
import { DadosNfeXml } from '../xml/nfe.xml'

const LARGURA = 227 // 80 mm em pontos
const MARGEM = 8
const MEIOS: Record<string, string> = {
  '01': 'Dinheiro', '02': 'Cheque', '03': 'Cartão de Crédito', '04': 'Cartão de Débito', '05': 'Crédito Loja', '10': 'Vale Alimentação', '11': 'Vale Refeição',
  '12': 'Vale Presente', '13': 'Vale Combustível', '15': 'Boleto Bancário', '16': 'Depósito Bancário', '17': 'Pagamento Instantâneo (PIX)', '18': 'Transferência bancária, Carteira Digital',
  '19': 'Programa de fidelidade, Cashback, Crédito Virtual',
}

// Funcao: o pdfmake altera o objeto que recebe, entao cada linha precisa ser um objeto novo.
const linha = () => ({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: LARGURA - 2 * MARGEM, y2: 0, lineWidth: 0.5, dash: { length: 2 } }], margin: [0, 4, 0, 4] })
const centro = (text: string, extra: object = {}) => ({ text, alignment: 'center', ...extra })
const par = (rotulo: string, valor: string, bold = false) => ({ columns: [{ text: rotulo, bold }, { text: valor, alignment: 'right', bold, width: 'auto' }] })
const numero = (v: number, min: number, max: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max })

export function gerarDanfeNfce(d: DadosNfeXml): Promise<string> {
  const { emit, dest, totais: s } = d
  const [ano, mes, dia] = d.dhEmi.slice(0, 10).split('-')
  const [anoP, mesP, diaP] = d.dhRecbto.slice(0, 10).split('-')
  const acrescimos = s.vFrete + s.vSeg + s.vOutro + s.vIPI + s.vST

  const content: any[] = [
    centro(emit.nome ?? '-', { bold: true, fontSize: 9 }),
    centro(`CNPJ/CPF: ${fmtDoc(emit.cnpj ?? emit.cpf)}   IE: ${emit.ie ?? ''}`),
    centro(`${enderecoLinha(emit.endereco)} - ${municipioUf(emit.endereco?.municipio, emit.endereco?.uf)}`),
    centro('Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica', { bold: true, margin: [0, 4, 0, 0] }),
    centro('EMITIDA EM AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL', { bold: true, margin: [0, 2, 0, 0] }),
    ...(d.contingencia ? [centro('EMITIDA EM CONTINGÊNCIA', { bold: true, fontSize: 9, margin: [0, 2, 0, 0] })] : []),
    linha(),
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: ['*', 34, 42, 46],
        body: [
          ['Código  Descrição', 'Qtde UN', 'Vl Unit', 'Vl Total'].map((text, c) => ({ text, bold: true, alignment: c ? 'right' : 'left' })),
          ...d.itens.map((i) =>
            [`${i.codigo}  ${i.descricao}`, `${numero(i.quantidade, 0, 4)} ${i.unidade}`, numero(i.valorUnitario, 2, 4), fmtReal(i.valorTotal)].map((text, c) => ({ text, alignment: c ? 'right' : 'left' })),
          ),
        ],
      },
      layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 2, paddingTop: () => 1, paddingBottom: () => 1 },
    },
    linha(),
    par('Qtde. total de itens', String(d.itens.length)),
    par('Valor total R$', fmtReal(s.vProd)),
    ...(s.vDesc ? [par('Desconto R$', fmtReal(s.vDesc))] : []),
    ...(acrescimos ? [par('Acréscimos R$', fmtReal(acrescimos))] : []),
    par('Valor a Pagar R$', fmtReal(s.vNFTot ?? d.valorTotal), true),
    ...(s.temIbsCbs ? [par('IBS R$', fmtReal(s.vIBS)), par('CBS R$', fmtReal(s.vCBS))] : []),
    { ...par('FORMA PAGAMENTO', 'VALOR PAGO R$'), margin: [0, 3, 0, 0] },
    ...d.pagamentos.map((p) => par(p.descricao ?? MEIOS[p.meio] ?? `Meio ${p.meio}`, fmtReal(p.valor))),
    ...(d.troco ? [par('Troco R$', fmtReal(d.troco))] : []),
    linha(),
    centro('Consulte pela Chave de Acesso em', { bold: true }),
    centro(d.qrCode!.urlChave),
    centro(fmtChave(d.chave), { fontSize: 6.5 }),
    linha(),
    centro(dest ? `CONSUMIDOR - ${dest.cnpj ? 'CNPJ' : 'CPF'} ${fmtDoc(dest.cnpj ?? dest.cpf)}` : 'CONSUMIDOR NÃO IDENTIFICADO', { bold: true }),
    ...(dest?.nome ? [centro(dest.nome)] : []),
    ...(dest?.endereco ? [centro(`${enderecoLinha(dest.endereco)} - ${municipioUf(dest.endereco.municipio, dest.endereco.uf)}`)] : []),
    centro(`NFC-e nº ${String(d.numero).padStart(9, '0')}  Série ${String(d.serie).padStart(3, '0')}  ${dia}/${mes}/${ano} ${d.dhEmi.slice(11, 19)}`, { bold: true, margin: [0, 4, 0, 0] }),
    centro(`Protocolo de Autorização: ${d.protocolo}`),
    centro(`Data de Autorização: ${diaP}/${mesP}/${anoP} ${d.dhRecbto.slice(11, 19)}`),
    { svg: qrSvg(d.qrCode!.url, 110), width: 110, alignment: 'center', margin: [0, 6, 0, 6] },
    ...(d.infAdic ? [linha(), { text: d.infAdic }] : []),
  ]

  return gerarPdfBase64({
    content,
    pageSize: { width: LARGURA, height: 'auto' },
    pageMargins: [MARGEM, 10, MARGEM, 10],
    // Pagina de altura livre: sem rodape nem marca d'agua (o aviso de treinamento vai no cabecalho do cupom).
    footer: null,
    watermark: null,
  })
}
