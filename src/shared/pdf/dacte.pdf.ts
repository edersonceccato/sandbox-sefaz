// ─────────────────────────────────────────────
// DACTE - Documento Auxiliar do Conhecimento de Transporte Eletronico.
// Layout espelhado do DACTE real (canhoto; cabecalho com logo/emitente,
// DACTE, strip MODAL|FL|MODELO|SERIE|NUMERO, data de emissao e QR; bloco de
// tipos + codigo de barras + chave + protocolo; remetente/destinatario;
// expedidor/recebedor; tomador; carga; componentes do valor; imposto;
// documentos; observacoes; modal rodoviario; uso exclusivo; reservado ao
// fisco). pdfmake + marca d'agua de treinamento.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa, logoPlaceholder } from './base-pdf'
import { fmtDoc, fmtCep, fmtChave, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { qrSvg, codigoBarras } from './codigos-visuais'
import { DadosCteXml } from '../xml/cte.xml'

const TIPOS_CTE: Record<string, string> = { '0': 'CT-e Normal', '1': 'CT-e de Complemento de Valores', '2': 'CT-e de Anulacao', '3': 'CT-e Substituto' }
const TIPOS_SERV: Record<string, string> = { '0': 'Normal', '1': 'Subcontratacao', '2': 'Redespacho', '3': 'Redespacho Intermediario', '4': 'Multimodal' }

// Caixa de participante (remetente/destinatario/expedidor/recebedor).
function boxParticipante(titulo: string, p?: DadosCteXml['rem']): any {
  const doc = p?.cnpj ?? p?.cpf
  const e = p?.endereco
  return {
    table: {
      widths: ['*'],
      body: [
        [{ text: [{ text: `${titulo}: `, bold: true }, { text: p?.nome ?? '-' }], fontSize: 7 }],
        [{ text: [{ text: 'ENDERECO: ', color: '#555' }, { text: enderecoLinha(e) }], fontSize: 6.5 }],
        [
          {
            columns: [
              { text: [{ text: 'MUNICIPIO: ', color: '#555' }, { text: e?.municipio ?? '-' }], fontSize: 6.5 },
              { text: [{ text: 'CEP: ', color: '#555' }, { text: fmtCep(e?.cep) }], fontSize: 6.5, width: 90 },
            ],
          },
        ],
        [
          {
            columns: [
              { text: [{ text: 'CNPJ/CPF: ', color: '#555' }, { text: fmtDoc(doc) }], fontSize: 6.5 },
              { text: [{ text: 'IE: ', color: '#555' }, { text: p?.ie ?? '-' }], fontSize: 6.5, width: 110 },
              { text: [{ text: 'UF: ', color: '#555' }, { text: e?.uf ?? '-' }], fontSize: 6.5, width: 45 },
            ],
          },
        ],
      ],
    },
    layout: layoutCaixa,
  }
}

export function gerarDacte(d: DadosCteXml): Promise<string> {
  const chaveFmt = fmtChave(d.chave)
  const qr = qrSvg(`https://nfe.fazenda.sp.gov.br/CTeConsulta/qrCode?chCTe=${d.chave}&tpAmb=2`, 72)
  const emissao = d.dhEmi.replace('T', ' ').slice(0, 19)

  const docsOrig = (d.documentos ?? []).flatMap((x) => {
    const linhas: any[] = [{ text: `${x.tipo === 'NFE' ? 'NF-e' : x.tipo} CHAVE: ${x.chave ?? x.numero ?? '-'}`, fontSize: 6 }]
    for (const c of x.containers ?? []) {
      const lac = (c.lacres ?? []).length ? ` - Lacre(s): ${(c.lacres ?? []).join(', ')}` : ''
      linhas.push({ text: `   Container: ${c.numero}${lac}`, fontSize: 6, color: '#333' })
    }
    if (x.unidadeTransporte) linhas.push({ text: `   Unid. Transporte: ${x.unidadeTransporte.id}`, fontSize: 6, color: '#333' })
    return linhas
  })

  const comps = (d.componentes ?? [])
    .map((c) => ({ text: [{ text: `${c.nome}: `, color: '#555' }, { text: fmtReal(c.valor) }], fontSize: 6.5 }))

  const content: any[] = [
    // ── Canhoto ──
    {
      table: {
        widths: ['*', 120, 55],
        body: [
          [{ text: 'DECLARO QUE RECEBI OS VOLUMES DESTE CONHECIMENTO EM PERFEITO ESTADO PELO QUE DOU POR CUMPRIDO O PRESENTE CONTRATO DE TRANSPORTE', fontSize: 5.5, colSpan: 3 }, {}, {}],
          [
            { stack: [{ text: 'NOME', fontSize: 5, color: '#555' }, { text: ' ', fontSize: 9 }] },
            { stack: [{ text: 'TERMINO DA PRESTACAO - DATA / HORA', fontSize: 5, color: '#555' }, { text: ' ', fontSize: 9 }] },
            { stack: [{ text: 'CT-E Nº', fontSize: 5, color: '#555' }, { text: String(d.numero ?? '-'), fontSize: 8, bold: true }] },
          ],
          [
            { stack: [{ text: 'RG', fontSize: 5, color: '#555' }, { text: ' ', fontSize: 9 }] },
            { stack: [{ text: 'INICIO DA PRESTACAO - DATA / HORA', fontSize: 5, color: '#555' }, { text: ' ', fontSize: 9 }] },
            { stack: [{ text: 'SERIE', fontSize: 5, color: '#555' }, { text: String(d.serie ?? '1'), fontSize: 8, bold: true }] },
          ],
          [{ text: 'ASSINATURA / CARIMBO', fontSize: 5, color: '#555', colSpan: 2, alignment: 'center' }, {}, {}],
        ],
      },
      layout: layoutCaixa,
    },
    { text: ' ', fontSize: 3 },

    // ── Cabecalho: (logo + emitente) | (DACTE + strip + data + QR) ──
    {
      table: {
        widths: ['*', 300],
        body: [
          [
            {
              columns: [
                { width: 48, ...logoPlaceholder() },
                {
                  width: '*',
                  stack: [
                    { text: d.emit.fantasia ?? d.emit.nome ?? '-', bold: true, fontSize: 11 },
                    { text: d.emit.nome ?? '', fontSize: 6.5 },
                    { text: `CNPJ: ${fmtDoc(d.emit.cnpj)}   IE: ${d.emit.ie ?? '-'}`, fontSize: 6.5 },
                    { text: enderecoLinha(d.emit.endereco), fontSize: 6.5 },
                    { text: `${municipioUf(d.emit.endereco?.municipio, d.emit.endereco?.uf)}  CEP: ${fmtCep(d.emit.endereco?.cep)}`, fontSize: 6.5 },
                    { text: `TEL: ${d.emit.endereco?.fone ?? d.emit.fone ?? '-'}`, fontSize: 6.5 },
                  ],
                },
              ],
            },
            {
              stack: [
                {
                  columns: [
                    { width: '*', stack: [{ text: 'DACTE', bold: true, fontSize: 15, alignment: 'center' }, { text: 'Documento Auxiliar do Conhecimento de Transporte Eletronico', fontSize: 5.5, alignment: 'center' }] },
                    { width: 72, svg: qr },
                  ],
                },
                {
                  margin: [0, 2, 0, 0],
                  table: {
                    widths: ['*', 24, 34, 30, '*'],
                    body: [[campo('MODAL', 'RODOVIARIO'), campo('FL', '1/1'), campo('MODELO', '57'), campo('SERIE', d.serie ?? '1'), campo('NUMERO', d.numero)]],
                  },
                  layout: layoutCaixa,
                },
                { margin: [0, 2, 0, 0], ...{ table: { widths: ['*'], body: [[campo('DATA E HORA DE EMISSAO', emissao)]] }, layout: layoutCaixa } },
              ],
            },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Tipos (esquerda) + codigo de barras/chave/protocolo (centro) ──
    {
      table: {
        widths: [150, '*'],
        body: [
          [
            {
              stack: [
                campo('TIPO DO CT-E', TIPOS_CTE[d.tpCTe] ?? d.tpCTe),
                campo('TIPO DO SERVICO', TIPOS_SERV[d.tpServico] ?? d.tpServico),
                campo('IND. DO CTE GLOBALIZADO', 'NAO'),
                campo('TOMADOR', d.dest?.nome),
              ],
            },
            {
              stack: [
                { ...codigoBarras(d.chave, 380, 30), alignment: 'center' },
                { text: 'CHAVE DE ACESSO', fontSize: 5, color: '#555' },
                { text: chaveFmt, fontSize: 8, bold: true },
                { text: 'Consulta em http://www.cte.fazenda.gov.br/portal (AMBIENTE DE TREINAMENTO)', fontSize: 5.5, italics: true },
                {
                  margin: [0, 2, 0, 0],
                  table: {
                    widths: ['*', 'auto'],
                    body: [[campo('CFOP - NATUREZA DA OPERACAO', `${d.cfop ?? ''} ${d.natOp ?? ''}`.trim()), campo('PROTOCOLO DE AUTORIZACAO DE USO', `${d.protocolo}  ${d.dhRecbto.replace('T', ' ').slice(0, 19)}`)]],
                  },
                  layout: layoutCaixa,
                },
              ],
            },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Inicio / Termino da prestacao ──
    {
      table: { widths: ['*', '*'], body: [[campo('INICIO DA PRESTACAO', municipioUf(d.xMunIni, d.ufIni)), campo('TERMINO DA PRESTACAO', municipioUf(d.xMunFim, d.ufFim))]] },
      layout: layoutCaixa,
    },

    // ── Remetente | Destinatario ──
    { columns: [boxParticipante('REMETENTE', d.rem), boxParticipante('DESTINATARIO', d.dest)], columnGap: 3 },
    // ── Expedidor | Recebedor ──
    { columns: [boxParticipante('EXPEDIDOR', d.exped), boxParticipante('RECEBEDOR', d.receb)], columnGap: 3, margin: [0, 2, 0, 0] },
    // ── Tomador ──
    { margin: [0, 2, 0, 0], ...boxParticipante('TOMADOR DO SERVICO', d.dest) },

    // ── Produto predominante / outras caract. / valor total da carga ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*', '*', '*'], body: [[campo('PRODUTO PREDOMINANTE', d.produtoPredominante ?? 'OUTROS'), campo('OUTRAS CARACTERISTICAS DA CARGA', '-'), campo('VALOR TOTAL DA CARGA', `R$ ${fmtReal(d.vCarga)}`)]] },
      layout: layoutCaixa,
    },
    // ── Qtd / Peso bruto / base calc / aferido / cubagem / volumes ──
    {
      table: {
        widths: ['auto', '*', '*', '*', '*', '*'],
        body: [[campo('QTD', '-'), campo('PESO BRUTO (KG)', fmtReal(d.qCarga)), campo('PESO BASE CALC.', '-'), campo('PESO AFERIDO', '-'), campo('CUBAGEM (M3)', '-'), campo('QTD VOLUMES', '-')]],
      },
      layout: layoutCaixa,
    },

    // ── Componentes do valor da prestacao ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: ['*', 150],
        body: [
          [
            { stack: [{ text: 'COMPONENTES DO VALOR DA PRESTACAO DE SERVICO', bold: true, fontSize: 6.5 }, ...comps] },
            { stack: [campo('VALOR TOTAL DO SERVICO', `R$ ${fmtReal(d.vTPrest)}`), campo('VALOR A RECEBER', `R$ ${fmtReal(d.vRec ?? d.vTPrest)}`)] },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Informacoes relativas ao imposto ──
    {
      table: {
        widths: ['*', '*', '*', '*', '*'],
        body: [[campo('CLASSIFICACAO TRIBUTARIA DO SERVICO', `${d.cstIcms ?? '00'} - Tributacao normal do ICMS`), campo('BASE DE CALCULO', `R$ ${fmtReal(d.vBC ?? d.vTPrest)}`), campo('ALIQ. ICMS', `${fmtReal(d.pICMS ?? 0)}%`), campo('VALOR ICMS', `R$ ${fmtReal(d.vICMS ?? 0)}`), campo('% RED. BC. CALC.', '-')]],
      },
      layout: layoutCaixa,
    },

    // ── Documentos originarios ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*'], body: [[{ stack: [{ text: 'DOCUMENTOS ORIGINARIOS', bold: true, fontSize: 6.5 }, ...(docsOrig.length ? docsOrig : [{ text: '-', fontSize: 6 }])] }]] },
      layout: layoutCaixa,
    },

    // ── Observacoes gerais ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*'], heights: [48], body: [[{ stack: [{ text: 'OBSERVACOES GERAIS', bold: true, fontSize: 6.5 }, { text: d.xObs ?? '-', fontSize: 6 }] }]] },
      layout: layoutCaixa,
    },

    // ── Modal rodoviario ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*', '*'], body: [[campo('INFORMACOES ESPECIFICAS DO MODAL RODOVIARIO - RNTRC DA EMPRESA', d.rntrc ?? '00000000'), campo('VALOR APROXIMADO DOS TRIBUTOS', `R$ ${fmtReal(d.vICMS ?? 0)}`)]] },
      layout: layoutCaixa,
    },

    // ── Uso exclusivo do emissor / Reservado ao fisco ──
    // Alturas grandes para o documento preencher a pagina toda (como no real).
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*'], heights: [70], body: [[{ text: 'USO EXCLUSIVO DO EMISSOR DO CT-E', bold: true, fontSize: 6.5 }]] },
      layout: layoutCaixa,
    },
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*'], heights: [95], body: [[{ text: 'RESERVADO AO FISCO', bold: true, fontSize: 6.5 }]] },
      layout: layoutCaixa,
    },

    // ── Aviso de treinamento ──
    { text: 'Documento emitido pelo Sandbox de Treinamento. Sem valor fiscal ou legal.', fontSize: 6, italics: true, alignment: 'center', margin: [0, 4, 0, 0], color: '#666' },
  ]

  return gerarPdfBase64({ content, defaultStyle: { font: 'Times' } })
}
