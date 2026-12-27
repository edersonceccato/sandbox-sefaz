// ─────────────────────────────────────────────
// Comprovantes da ANTT: CIOT (Codigo Identificador da Operacao de
// Transporte) e Vale-Pedagio Obrigatorio. Nao possuem DANFE oficial;
// aqui geramos um comprovante limpo com os dados da declaracao.
// pdfmake + marca d'agua de treinamento.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa, tituloSecao } from './base-pdf'
import { fmtDoc, fmtReal } from './formatar'
import { qrSvg } from './codigos-visuais'

export interface DadosComprovanteCiot {
  ciot: string
  verificador?: string
  senha?: string
  dataDeclaracao: string
  contratante: { doc?: string; nome?: string }
  contratado: { doc?: string; nome?: string }
  veiculoPlaca?: string
  origem?: string
  destino?: string
  inicioViagem?: string
  fimViagem?: string
  pesoKg?: number
  valorFrete: number
  formaPagamento?: string
  aviso?: string
}

export function gerarComprovanteCiot(d: DadosComprovanteCiot): Promise<string> {
  // Pagina oficial de consulta (o CIOT simulado nao existe la).
  const qr = qrSvg('https://consultapublica.antt.gov.br/Site/ConsultaCIOT.aspx', 72)
  const content: any[] = [
    {
      table: {
        widths: ['*', 72],
        body: [
          [
            {
              stack: [
                { text: 'CIOT - Codigo Identificador da Operacao de Transporte', bold: true, fontSize: 11 },
                { text: 'Comprovante de Declaracao - ANTT (Resolucao nº 6.078/2026)', fontSize: 6.5 },
              ],
            },
            { svg: qr, width: 72 },
          ],
        ],
      },
      layout: layoutCaixa,
    },
    {
      table: {
        widths: ['*', '*', '*'],
        body: [[campo('CIOT', d.ciot), campo('VERIFICADOR', d.verificador), campo('DATA DA DECLARACAO', d.dataDeclaracao)]],
      },
      layout: layoutCaixa,
    },
    tituloSecao('CONTRATANTE / CONTRATADO'),
    {
      table: {
        widths: ['*', '*'],
        body: [
          [campo('CONTRATANTE', d.contratante.nome), campo('CNPJ/CPF', fmtDoc(d.contratante.doc))],
          [campo('CONTRATADO (TRANSPORTADOR)', d.contratado.nome), campo('CNPJ/CPF', fmtDoc(d.contratado.doc))],
        ],
      },
      layout: layoutCaixa,
    },
    tituloSecao('OPERACAO DE TRANSPORTE'),
    {
      table: {
        widths: ['*', '*', '*'],
        body: [
          [campo('VEICULO (PLACA)', d.veiculoPlaca), campo('ORIGEM', d.origem), campo('DESTINO', d.destino)],
          [campo('INICIO DA VIAGEM', d.inicioViagem), campo('TERMINO PREVISTO', d.fimViagem, 2), {}],
          [campo('PESO (KG)', d.pesoKg === undefined ? undefined : fmtReal(d.pesoKg)), campo('VALOR DO FRETE', `R$ ${fmtReal(d.valorFrete)}`), campo('FORMA DE PAGAMENTO', d.formaPagamento)],
        ],
      },
      layout: layoutCaixa,
    },
    {
      margin: [0, 3, 0, 0],
      table: { widths: ['*'], body: [[{ text: d.aviso ?? 'Operacao registrada em ambiente de treinamento, sem valor legal.', fontSize: 6.5, italics: true }]] },
      layout: layoutCaixa,
    },
  ]
  return gerarPdfBase64({ content })
}

export interface DadosComprovanteVpo {
  codigo: string
  protocoloValePedagio?: string
  dataEmissao: string
  contratante: { doc?: string; nome?: string }
  transportador: { doc?: string; nome?: string }
  veiculoPlaca?: string
  eixos?: number
  origem?: string
  destino?: string
  valor: number
  formaPagamento?: string
  cnpjFornecedor?: string
}

export function gerarComprovanteVpo(d: DadosComprovanteVpo): Promise<string> {
  // Nao ha pagina publica de consulta do VPO: o QR leva so o identificador.
  const qr = qrSvg(d.codigo, 72)
  const content: any[] = [
    {
      table: {
        widths: ['*', 72],
        body: [
          [
            {
              stack: [
                { text: 'Vale-Pedagio Obrigatorio', bold: true, fontSize: 11 },
                { text: 'Comprovante - Lei nº 10.209/2001 / ANTT', fontSize: 6.5 },
              ],
            },
            { svg: qr, width: 72 },
          ],
        ],
      },
      layout: layoutCaixa,
    },
    {
      table: {
        widths: ['*', '*', '*'],
        body: [[campo('CODIGO DO VALE-PEDAGIO', d.codigo), campo('PROTOCOLO', d.protocoloValePedagio), campo('DATA DE EMISSAO', d.dataEmissao)]],
      },
      layout: layoutCaixa,
    },
    tituloSecao('CONTRATANTE / TRANSPORTADOR'),
    {
      table: {
        widths: ['*', '*'],
        body: [
          [campo('CONTRATANTE/EMBARCADOR', d.contratante.nome), campo('CNPJ', fmtDoc(d.contratante.doc))],
          [campo('TRANSPORTADOR', d.transportador.nome), campo('CNPJ/CPF', fmtDoc(d.transportador.doc))],
        ],
      },
      layout: layoutCaixa,
    },
    tituloSecao('VEICULO / ROTA / VALOR'),
    {
      table: {
        widths: ['*', '*', '*'],
        body: [
          [campo('VEICULO (PLACA)', d.veiculoPlaca), campo('EIXOS', d.eixos), campo('FORNECEDOR (CNPJ)', fmtDoc(d.cnpjFornecedor))],
          [campo('ORIGEM', d.origem), campo('DESTINO', d.destino), campo('VALOR', `R$ ${fmtReal(d.valor)}`)],
          [campo('FORMA DE PAGAMENTO', d.formaPagamento, 3), {}, {}],
        ],
      },
      layout: layoutCaixa,
    },
    {
      margin: [0, 3, 0, 0],
      table: { widths: ['*'], body: [[{ text: 'Vale-Pedagio emitido em ambiente de treinamento, sem valor legal. Antecipacao em especie, cartao ou cupom nao permitida (regra ANTT).', fontSize: 6.5, italics: true }]] },
      layout: layoutCaixa,
    },
  ]
  return gerarPdfBase64({ content })
}
