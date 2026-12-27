// ─────────────────────────────────────────────
// DACTE OS - Documento Auxiliar do CT-e para Outros Servicos (modelo 67).
// Quadros na ordem do MOC CT-e 4.00, Anexo II, itens 4 e 6.1: canhoto no topo,
// emitente e identificacao, prestacao e percurso, tomador, servico, componentes,
// imposto, observacoes, seguro, modal rodoviario, uso do emissor e fisco.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa, logoPlaceholder } from './base-pdf'
import { fmtDoc, fmtCep, fmtChave, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { qrSvg, codigoBarras } from './codigos-visuais'
import { CLASSIFICACAO_ICMS, TIPOS_CTE, fmtDataHora } from './dacte.pdf'
import { naturezaCte, textoCte, urlQrCodeCte } from '../xml/cte.xml'
import { DadosCteosXml } from '../xml/cteos.xml'

const TIPOS_SERVICO: Record<string, string> = { '6': 'Transporte de Pessoas', '7': 'Transporte de Valores', '8': 'Excesso de Bagagem' }
const RESPONSAVEL_SEGURO: Record<string, string> = { '4': 'Emitente do CT-e OS', '5': 'Tomador de Servico' }

const titulo = (text: string) => ({ text, bold: true, fontSize: 6.5, alignment: 'center' })
const dinheiro = (v: number) => `R$ ${fmtReal(v)}`

// Quadro com titulo centralizado e linhas de campos.
const quadro = (nome: string, widths: Array<string | number>, linhas: any[][], extra = {}) => ({
  margin: [0, 2, 0, 0],
  table: { widths, dontBreakRows: true, body: [[{ ...titulo(nome), colSpan: widths.length }, ...widths.slice(1).map(() => ({}))], ...linhas], ...extra },
  layout: layoutCaixa,
})

export function gerarDacteos(d: DadosCteosXml): Promise<string> {
  const { emit, tomador, modal } = d
  const enderecoToma = tomador?.endereco

  // Documentos ligados ao servico: referenciados, GTV-e e CT-e OS de origem.
  const documentos = [
    ...(d.chaveReferenciada ? [`CT-e OS ${d.tpCTe === '1' ? 'COMPLEMENTADO' : 'SUBSTITUIDO'}: ${fmtChave(d.chaveReferenciada)}`] : []),
    ...(d.chaveCteCancelado ? [`CT-e OS CANCELADO: ${fmtChave(d.chaveCteCancelado)}`] : []),
    ...(d.documentosReferenciados ?? []).map((x) => (x.chaveBpe ? `BP-e: ${fmtChave(x.chaveBpe)}` : `Documento Nº ${x.numero}${x.serie ? ` serie ${x.serie}` : ''} de ${x.dataEmissao?.split('-').reverse().join('/')}`)),
    ...(d.gtves ?? []).map((g) => `GTV-e: ${fmtChave(g.chave)} - ${dinheiro(g.componentes.reduce((total, c) => total + c.valor, 0))}`),
  ]
  const componentes = (d.componentes ?? []).map((c) => ({
    columns: [{ text: textoCte(c.nome, 15), fontSize: 6.5 }, { text: fmtReal(c.valor), fontSize: 6.5, alignment: 'right', width: 70 }],
  }))
  const metade = Math.ceil(componentes.length / 2)
  const seguros = (d.seguros?.length ? d.seguros : [undefined]).map((s) => [
    campo('RESPONSAVEL', s ? RESPONSAVEL_SEGURO[s.responsavel] : '-'),
    campo('NOME DA SEGURADORA', textoCte(s?.seguradora, 30) || '-'),
    campo('NUMERO DA APOLICE', textoCte(s?.apolice, 20) || '-'),
  ])
  const viagem = modal?.fretamento
    ? `${modal.fretamento.tipo === '1' ? 'EVENTUAL' : 'CONTINUO'}${modal.fretamento.dhViagem ? ` - ${fmtDataHora(modal.fretamento.dhViagem)}` : ''}`
    : '-'

  const content: any[] = [
    // ── Canhoto (no topo) ──
    {
      table: {
        widths: ['*', 150, 130, 70],
        body: [
          [{ text: 'DECLARO QUE RECEBI OS VOLUMES DESTE CONHECIMENTO EM PERFEITO ESTADO PELO QUE DOU POR CUMPRIDO O PRESENTE CONTRATO DE TRANSPORTE', fontSize: 5.5, alignment: 'center', colSpan: 4 }, {}, {}, {}],
          [campo('NOME', ' '), { ...campo('ASSINATURA / CARIMBO', ' '), rowSpan: 2 }, campo('TERMINO DA PRESTACAO - DATA / HORA', ' '), campo('CT-E OS Nº', d.numero)],
          [campo('RG', ' '), {}, campo('INICIO DA PRESTACAO - DATA / HORA', ' '), campo('SERIE', d.serie)],
        ],
      },
      layout: layoutCaixa,
    },
    { canvas: [{ type: 'line', x1: 0, y1: 4, x2: 559, y2: 4, lineWidth: 0.5, dash: { length: 3 } }], margin: [0, 0, 0, 6] },

    // ── Emitente | DACTE OS ──
    {
      table: {
        widths: [180, '*'],
        body: [
          [
            {
              stack: [
                { columns: [{ width: 56, ...logoPlaceholder() }, { width: '*', text: textoCte(emit.fantasia || emit.nome, 60), bold: true, fontSize: 9 }], columnGap: 4 },
                { text: textoCte(emit.nome, 60), fontSize: 6.5, margin: [0, 3, 0, 0] },
                { text: `CNPJ: ${fmtDoc(emit.cnpj)}   IE: ${emit.ie ?? '-'}`, fontSize: 6.5 },
                { text: textoCte(enderecoLinha(emit.endereco), 240), fontSize: 6.5 },
                { text: `${municipioUf(emit.endereco?.municipio, emit.endereco?.uf)}  CEP: ${fmtCep(emit.endereco?.cep)}`, fontSize: 6.5 },
                { text: `TEL: ${emit.endereco?.fone ?? emit.fone ?? '-'}`, fontSize: 6.5 },
                { ...campo('TIPO DO CT-E', TIPOS_CTE[d.tpCTe] ?? d.tpCTe), margin: [0, 6, 0, 0] },
                campo('TIPO DO SERVICO', TIPOS_SERVICO[d.tpServico] ?? d.tpServico),
                campo('CFOP - NATUREZA DA OPERACAO', `${d.cfop} - ${naturezaCte(d)}`),
              ],
            },
            {
              stack: [
                {
                  columns: [
                    {
                      width: '*',
                      stack: [
                        { text: 'DACTE OS', bold: true, fontSize: 14, alignment: 'center' },
                        { text: 'Documento Auxiliar do Conhecimento de Transporte Eletronico para Outros Servicos', fontSize: 6, alignment: 'center' },
                        {
                          margin: [0, 4, 0, 0],
                          table: {
                            widths: ['*', 32, 26, 45, 80],
                            body: [[campo('MODAL', 'RODOVIARIO'), campo('MODELO', '67'), campo('SERIE', d.serie), campo('NUMERO', d.numero), campo('DATA E HORA DE EMISSAO', fmtDataHora(d.dhEmi))]],
                          },
                          layout: layoutCaixa,
                        },
                        { ...codigoBarras(d.chave, 280, 28), alignment: 'center', margin: [0, 4, 0, 0] },
                      ],
                    },
                    { width: 72, svg: qrSvg(urlQrCodeCte(d), 72) },
                  ],
                  columnGap: 4,
                },
                { ...campo('CHAVE DE ACESSO', fmtChave(d.chave)), margin: [0, 2, 0, 0] },
                { text: 'Consulta em https://www.cte.fazenda.gov.br/portal (AMBIENTE DE TREINAMENTO)', fontSize: 5.5, italics: true },
                // Texto obrigatorio para tpAmb=2 (MOC Anexo II, 2.20)
                { text: 'EMITIDO EM AMBIENTE DE HOMOLOGAÇÃO – SEM VALOR FISCAL', fontSize: 7, bold: true, alignment: 'center', margin: [0, 1, 0, 1] },
                campo('PROTOCOLO DE AUTORIZACAO DE USO', `${d.protocolo}  ${fmtDataHora(d.dhRecbto)}`),
              ],
            },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Prestacao e percurso ──
    {
      table: {
        widths: [179, 179, 180],
        body: [[campo('INICIO DA PRESTACAO', municipioUf(d.xMunIni, d.ufIni)), campo('PERCURSO DO VEICULO', d.percurso?.join(' - ') || '-'), campo('TERMINO DA PRESTACAO', municipioUf(d.xMunFim, d.ufFim))]],
      },
      layout: layoutCaixa,
    },

    // ── Tomador ──
    {
      margin: [0, 2, 0, 0],
      table: {
        // Largura fixa: com '*', um nome comprido sem espacos empurrava as outras colunas para fora da folha.
        widths: [298, 150, 90],
        body: [
          [campo('TOMADOR DO SERVICO', textoCte(tomador?.nome, 60) || '-'), campo('MUNICIPIO', enderecoToma?.municipio ?? '-'), campo('CEP', fmtCep(enderecoToma?.cep))],
          [campo('ENDERECO', textoCte(enderecoLinha(enderecoToma), 255) || '-'), campo('UF', enderecoToma?.uf ?? '-'), campo('PAIS', tomador ? (enderecoToma?.pais ?? 'BRASIL') : '-')],
          [campo('CNPJ/CPF', fmtDoc(tomador?.cnpj ?? tomador?.cpf)), campo('IE', tomador?.ie ?? '-'), campo('FONE', tomador?.fone ?? '-')],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Servico ──
    quadro(
      'INFORMACOES DA PRESTACAO DO SERVICO',
      [80, '*'],
      [[campo('QUANTIDADE', d.servico?.quantidade === undefined ? '-' : String(d.servico.quantidade)), campo('DESCRICAO DO SERVICO PRESTADO', textoCte(d.servico?.descricao, 30) || '-')]],
      { heights: [10, 60] },
    ),
    ...(documentos.length ? [quadro('DOCUMENTOS REFERENCIADOS', ['*'], documentos.map((text) => [{ text, fontSize: 6.5 }]))] : []),

    // ── Componentes do valor ──
    quadro(
      'COMPONENTES DO VALOR DA PRESTACAO DO SERVICO',
      ['*', '*', 130],
      [[{ stack: componentes.slice(0, metade) }, { stack: componentes.slice(metade) }, { stack: [campo('VALOR TOTAL DA PRESTACAO DO SERVICO', dinheiro(d.vTPrest)), campo('VALOR A RECEBER', dinheiro(d.vRec))] }]],
    ),

    // ── Imposto ──
    quadro(
      'INFORMACOES RELATIVAS AO IMPOSTO',
      ['*', 80, 70, 80, 70],
      [[campo('CLASSIFICACAO TRIBUTARIA DO SERVICO', CLASSIFICACAO_ICMS[d.icms.cst] ?? d.icms.cst), campo('BASE DE CALCULO', dinheiro(d.icms.vBC)), campo('ALIQUOTA DO ICMS', `${fmtReal(d.icms.pICMS)}%`), campo('VALOR DO ICMS', dinheiro(d.icms.vICMS)), campo('% RED. BC. CALC.', d.icms.pRedBC ? fmtReal(d.icms.pRedBC) : '-')]],
    ),

    quadro('OBSERVACOES GERAIS', ['*'], [[{ text: textoCte(d.xObs, 2000) || '-', fontSize: 6 }]], { heights: [10, 40] }),
    quadro('SEGURO DA VIAGEM', ['*', '*', '*'], seguros),

    // ── Modal rodoviario ──
    quadro(
      'INFORMACOES ESPECIFICAS DO MODAL RODOVIARIO',
      [105, 140, '*', '*', 110],
      [[campo('TERMO DE AUTORIZACAO DE FRETAMENTO', modal?.taf ?? '-'), campo('Nº DE REGISTRO ESTADUAL', modal?.numeroRegistroEstadual ?? '-'), campo('PLACA DO VEICULO', modal?.veiculo?.placa ?? '-'), campo('RENAVAM', modal?.veiculo?.renavam ?? '-'), campo('FRETAMENTO', viagem)]],
    ),

    {
      margin: [0, 2, 0, 0],
      unbreakable: true,
      table: { widths: ['*', 190], heights: [10, 60], body: [[titulo('USO EXCLUSIVO DO EMISSOR DO CT-E OS'), titulo('RESERVADO AO FISCO')], ['', '']] },
      layout: layoutCaixa,
    },
    { text: 'Documento emitido pelo Sandbox de Treinamento. Sem valor fiscal ou legal.', fontSize: 6, italics: true, alignment: 'center', margin: [0, 4, 0, 0], color: '#666' },
  ]

  return gerarPdfBase64({ content, defaultStyle: { font: 'Times' } })
}
