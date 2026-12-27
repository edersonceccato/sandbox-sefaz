// ─────────────────────────────────────────────
// DACTE - Documento Auxiliar do Conhecimento de Transporte Eletronico.
// Layout espelhado do DACTE real (cabecalho com logo/emitente,
// DACTE, strip MODAL|FL|MODELO|SERIE|NUMERO, data de emissao e QR; bloco de
// tipos + codigo de barras + chave + protocolo; remetente/destinatario;
// expedidor/recebedor; tomador; carga; componentes do valor; imposto;
// documentos; observacoes; modal rodoviario; uso exclusivo; reservado ao
// fisco; canhoto). pdfmake + marca d'agua de treinamento.
// O cabecalho (emitente, DACTE, folha, codigo de barras, chave e natureza)
// se repete em todas as folhas, como manda o MOC CT-e 4.00, Anexo II, 2.12.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa, logoPlaceholder } from './base-pdf'
import { fmtDoc, fmtCep, fmtChave, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { qrSvg, codigoBarras } from './codigos-visuais'
import { DadosCteXml, naturezaCte, textoCte, urlQrCodeCte } from '../xml/cte.xml'

export const TIPOS_CTE: Record<string, string> = { '0': 'CT-e Normal', '1': 'CT-e de Complemento de Valores', '2': 'CT-e de Anulacao', '3': 'CT-e Substituto', '5': 'CT-e Simplificado', '6': 'Substituicao do CT-e Simplificado' }
const TIPOS_SERV: Record<string, string> = { '0': 'Normal', '1': 'Subcontratacao', '2': 'Redespacho', '3': 'Redespacho Intermediario', '4': 'Vinculado a Multimodal' }
export const CLASSIFICACAO_ICMS: Record<string, string> = {
  '00': '00 - Tributacao normal do ICMS',
  '20': '20 - Tributacao com BC reduzida do ICMS',
  '40': '40 - ICMS isencao',
  '41': '41 - ICMS nao tributada',
  '51': '51 - ICMS diferido',
  '60': '60 - ICMS cobrado por substituicao tributaria',
  '90': '90 - ICMS outros',
  SN: 'Simples Nacional',
}
const TIPOS_DOC: Record<string, string> = { NFE: 'NF-e', CTE: 'CT-e', NF: 'NF', OUTROS: 'Outros' }

// "2026-12-27T10:20:30-03:00" -> "27/12/2026 10:20:30"
export const fmtDataHora = (dh: string) => dh.replace(/^(\d{4})-(\d{2})-(\d{2})T(.{8}).*$/, '$3/$2/$1 $4')

// Espaco reservado ao cabecalho no topo de cada folha.
const ALTURA_CABECALHO = 208
// Largura fixa de cada metade: com '*', um nome comprido sem espacos empurrava a outra para fora da folha.
const MEIA_FOLHA = 278

// Caixa de participante (remetente/destinatario/expedidor/recebedor).
function boxParticipante(titulo: string, p?: DadosCteXml['rem'], width: string | number = '*'): any {
  const doc = p?.cnpj ?? p?.cpf
  const e = p?.endereco
  return {
    width,
    table: {
      widths: [typeof width === 'number' ? width - 7 : '*'],
      body: [
        [{ text: [{ text: `${titulo}: `, bold: true }, { text: textoCte(p?.nome, 60) || '-' }], fontSize: 7 }],
        [{ text: [{ text: 'ENDERECO: ', color: '#555' }, { text: textoCte(enderecoLinha(e), 255) }], fontSize: 6.5 }],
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

// Uma linha por entrega (grupo det), com os documentos dela.
function quadroEntregas(entregas: NonNullable<DadosCteXml['entregas']>, ufIni?: string, ufFim?: string): any {
  const celula = (text: string, extra = {}) => ({ text, fontSize: 6.5, ...extra })
  const titulos = ['ITEM', 'INICIO DA PRESTACAO', 'TERMINO DA PRESTACAO', 'NF-E', 'CT-E ANTERIORES', 'VALOR DA PRESTACAO', 'VALOR A RECEBER']
  return {
    margin: [0, 2, 0, 0],
    table: {
      widths: ['auto', '*', '*', 'auto', 'auto', 'auto', 'auto'],
      headerRows: 1,
      dontBreakRows: true,
      body: [
        titulos.map((text) => ({ text, bold: true, fontSize: 6 })),
        ...entregas.map((e, i) => [
          celula(String(i + 1)),
          celula(municipioUf(textoCte(e.origem.municipio, 60), ufIni)),
          celula(municipioUf(textoCte(e.destino.municipio, 60), ufFim)),
          celula(String(e.nfes?.length ?? 0), { alignment: 'right' }),
          celula(String(e.ctesAnteriores?.length ?? 0), { alignment: 'right' }),
          celula(`R$ ${fmtReal(e.valor)}`, { alignment: 'right' }),
          celula(`R$ ${fmtReal(e.valorReceber)}`, { alignment: 'right' }),
        ]),
      ],
    },
    layout: layoutCaixa,
  }
}

export function gerarDacte(d: DadosCteXml): Promise<string> {
  const chaveFmt = fmtChave(d.chave)
  const qr = qrSvg(urlQrCodeCte(d), 72)

  // Uma linha de tabela por documento, para o quadro poder continuar na folha seguinte.
  const docsOrig = (d.tpCTe === '1' ? [] : (d.documentos ?? [])).map((x) => {
    const id = x.chave ? `CHAVE: ${fmtChave(x.chave)}` : `Nº ${x.numero ?? '-'}${x.serie ? ` SERIE ${x.serie}` : ''}`
    const linhas: any[] = [{ text: `${TIPOS_DOC[x.tipo]} ${id}`, fontSize: 6 }]
    for (const c of x.containers ?? []) {
      const lac = (c.lacres ?? []).length ? ` - Lacre(s): ${(c.lacres ?? []).join(', ')}` : ''
      linhas.push({ text: `   Container: ${c.numero}${lac}`, fontSize: 6, color: '#333' })
    }
    if (x.unidadeTransporte) {
      const lac = x.unidadeTransporte.lacres?.length ? ` - Lacre(s): ${x.unidadeTransporte.lacres.join(', ')}` : ''
      linhas.push({ text: `   Unid. Transporte: ${x.unidadeTransporte.id}${lac}`, fontSize: 6, color: '#333' })
    }
    return { stack: linhas }
  })
  if (d.chaveReferenciada) {
    docsOrig.unshift({ stack: [{ text: `CT-e ${d.tpCTe === '1' ? 'COMPLEMENTADO' : 'SUBSTITUIDO'} CHAVE: ${fmtChave(d.chaveReferenciada)}`, fontSize: 6, bold: true }] })
  }
  // Duas colunas, linha a linha.
  const linhasDocs: any[][] = []
  for (let i = 0; i < docsOrig.length; i += 2) linhasDocs.push([docsOrig[i], docsOrig[i + 1] ?? ''])

  const comps = (d.componentes ?? [])
    .map((c) => ({ text: [{ text: `${textoCte(c.nome, 15)}: `, color: '#555' }, { text: fmtReal(c.valor) }], fontSize: 6.5 }))

  // Cabecalho repetido em todas as folhas.
  const cabecalho = (folha: number, total: number): any[] => [
    // ── Cabecalho: (logo + emitente) | (DACTE + strip + data + QR) ──
    {
      table: {
        widths: ['*', 300],
        body: [
          [
            {
              columns: [
                { width: 56, ...logoPlaceholder() },
                {
                  width: '*',
                  stack: [
                    { text: textoCte(d.emit.fantasia || d.emit.nome, 60), bold: true, fontSize: 11 },
                    { text: textoCte(d.emit.nome, 60), fontSize: 6.5 },
                    { text: `CNPJ: ${fmtDoc(d.emit.cnpj)}   IE: ${d.emit.ie ?? '-'}`, fontSize: 6.5 },
                    { text: textoCte(enderecoLinha(d.emit.endereco), 240), fontSize: 6.5 },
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
                    body: [[campo('MODAL', 'RODOVIARIO'), campo('FL', `${folha}/${total}`), campo('MODELO', '57'), campo('SERIE', d.serie ?? '1'), campo('NUMERO', d.numero)]],
                  },
                  layout: layoutCaixa,
                },
                { margin: [0, 2, 0, 0], ...{ table: { widths: ['*'], body: [[campo('DATA E HORA DE EMISSAO', fmtDataHora(d.dhEmi))]] }, layout: layoutCaixa } },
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
                campo('TOMADOR', textoCte(d.tomador?.nome, 60)),
              ],
            },
            {
              stack: [
                { ...codigoBarras(d.chave, 380, 30), alignment: 'center' },
                { text: 'CHAVE DE ACESSO', fontSize: 5, color: '#555' },
                { text: chaveFmt, fontSize: 8, bold: true },
                { text: 'Consulta em https://www.cte.fazenda.gov.br/portal (AMBIENTE DE TREINAMENTO)', fontSize: 5.5, italics: true },
                // Texto obrigatorio para tpAmb=2 (MOC Anexo II, 2.20)
                { text: 'EMITIDO EM AMBIENTE DE HOMOLOGAÇÃO – SEM VALOR FISCAL', fontSize: 7, bold: true, alignment: 'center', margin: [0, 1, 0, 0] },
                {
                  margin: [0, 2, 0, 0],
                  table: {
                    widths: ['*', 'auto'],
                    body: [[campo('CFOP - NATUREZA DA OPERACAO', `${d.cfop} - ${naturezaCte(d)}`), campo('PROTOCOLO DE AUTORIZACAO DE USO', `${d.protocolo}  ${fmtDataHora(d.dhRecbto)}`)]],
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
  ]

  const content: any[] = [
    // ── Inicio / Termino da prestacao ──
    {
      table: { widths: ['*', '*'], body: [[campo('INICIO DA PRESTACAO', municipioUf(d.xMunIni, d.ufIni)), campo('TERMINO DA PRESTACAO', municipioUf(d.xMunFim, d.ufFim))]] },
      layout: layoutCaixa,
    },

    // ── Remetente | Destinatario e Expedidor | Recebedor (o Simplificado so tem tomador e entregas) ──
    ...(d.entregas
      ? []
      : [
          { columns: [boxParticipante('REMETENTE', d.rem, MEIA_FOLHA), boxParticipante('DESTINATARIO', d.dest, MEIA_FOLHA)], columnGap: 3 },
          { columns: [boxParticipante('EXPEDIDOR', d.exped, MEIA_FOLHA), boxParticipante('RECEBEDOR', d.receb, MEIA_FOLHA)], columnGap: 3, margin: [0, 2, 0, 0] },
        ]),
    // ── Tomador ──
    { margin: [0, 2, 0, 0], ...boxParticipante('TOMADOR DO SERVICO', d.tomador) },
    // ── Entregas do CT-e Simplificado ──
    ...(d.entregas ? [quadroEntregas(d.entregas, d.ufIni, d.ufFim)] : []),

    // ── Produto predominante / outras caract. / valor total da carga ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*', '*', '*'], body: [[campo('PRODUTO PREDOMINANTE', textoCte(d.produtoPredominante, 60) || 'OUTROS'), campo('OUTRAS CARACTERISTICAS DA CARGA', '-'), campo('VALOR TOTAL DA CARGA', d.vCarga === undefined ? '-' : `R$ ${fmtReal(d.vCarga)}`)]] },
      layout: layoutCaixa,
    },
    // ── Qtd / Peso bruto / base calc / aferido / cubagem / volumes ──
    {
      table: {
        widths: ['auto', '*', '*', '*', '*', '*'],
        body: [[campo('QTD', '-'), campo('PESO BRUTO (KG)', d.qCarga === undefined ? '-' : fmtReal(d.qCarga)), campo('PESO BASE CALC.', '-'), campo('PESO AFERIDO', '-'), campo('CUBAGEM (M3)', '-'), campo('QTD VOLUMES', '-')]],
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
            { stack: [campo('VALOR TOTAL DO SERVICO', `R$ ${fmtReal(d.vTPrest)}`), campo('VALOR A RECEBER', `R$ ${fmtReal(d.vRec)}`)] },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Informacoes relativas ao imposto ──
    {
      table: {
        widths: ['*', '*', '*', '*', '*'],
        body: [[campo('CLASSIFICACAO TRIBUTARIA DO SERVICO', CLASSIFICACAO_ICMS[d.icms.cst] ?? d.icms.cst), campo('BASE DE CALCULO', `R$ ${fmtReal(d.icms.vBC)}`), campo('ALIQ. ICMS', `${fmtReal(d.icms.pICMS)}%`), campo('VALOR ICMS', `R$ ${fmtReal(d.icms.vICMS)}`), campo('% RED. BC. CALC.', d.icms.pRedBC ? fmtReal(d.icms.pRedBC) : '-')]],
      },
      layout: layoutCaixa,
    },

    // ── Documentos originarios ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: ['*', '*'],
        headerRows: 1,
        dontBreakRows: true,
        body: [[{ text: 'DOCUMENTOS ORIGINARIOS', bold: true, fontSize: 6.5, colSpan: 2 }, ''], ...(linhasDocs.length ? linhasDocs : [[{ text: '-', fontSize: 6, colSpan: 2 }, '']])],
      },
      layout: layoutCaixa,
    },

    // ── Observacoes gerais ──
    {
      margin: [0, 2, 0, 0],
      unbreakable: true,
      table: { widths: ['*'], heights: [48], body: [[{ stack: [{ text: 'OBSERVACOES GERAIS', bold: true, fontSize: 6.5 }, { text: textoCte(d.xObs, 2000) || '-', fontSize: 6 }] }]] },
      layout: layoutCaixa,
    },

    // ── Modal rodoviario ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*', '*'], body: [[campo('INFORMACOES ESPECIFICAS DO MODAL RODOVIARIO - RNTRC DA EMPRESA', d.rntrc), campo('VALOR APROXIMADO DOS TRIBUTOS', `R$ ${fmtReal(d.icms.vICMS)}`)]] },
      layout: layoutCaixa,
    },

    // ── Uso exclusivo do emissor / Reservado ao fisco ──
    // Alturas grandes para o documento preencher a pagina toda (como no real).
    {
      margin: [0, 2, 0, 0],
      unbreakable: true,
      table: { widths: ['*'], heights: [55], body: [[{ text: 'USO EXCLUSIVO DO EMISSOR DO CT-E', bold: true, fontSize: 6.5 }]] },
      layout: layoutCaixa,
    },
    {
      margin: [0, 2, 0, 0],
      unbreakable: true,
      table: { widths: ['*'], heights: [70], body: [[{ text: 'RESERVADO AO FISCO', bold: true, fontSize: 6.5 }]] },
      layout: layoutCaixa,
    },

    // ── Canhoto (extremidade inferior, MOC Anexo II 2.10) ──
    {
      margin: [0, 4, 0, 0],
      unbreakable: true,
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

    // ── Aviso de treinamento ──
    { text: 'Documento emitido pelo Sandbox de Treinamento. Sem valor fiscal ou legal.', fontSize: 6, italics: true, alignment: 'center', margin: [0, 4, 0, 0], color: '#666' },
  ]

  return gerarPdfBase64({
    content,
    pageMargins: [18, ALTURA_CABECALHO, 18, 26],
    header: (folha: number, total: number) => ({ margin: [18, 14, 18, 0], stack: cabecalho(folha, total) }),
    defaultStyle: { font: 'Times' },
  })
}
