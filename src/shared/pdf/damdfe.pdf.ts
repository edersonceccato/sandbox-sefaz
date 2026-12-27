// ─────────────────────────────────────────────
// DAMDFE - Documento Auxiliar do Manifesto Eletronico de Documentos Fiscais.
// Layout espelhado do DAMDFE real (cabecalho, modelo/serie/numero/UFs,
// modal rodoviario, qtd CT-e/NF-e/peso, barcode+chave, veiculo, condutor,
// vale-pedagio, CIOT, documentos vinculados, seguro). pdfmake + marca d'agua.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa } from './base-pdf'
import { fmtDoc, fmtCep, fmtChave, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { qrSvg, codigoBarras } from './codigos-visuais'
import { DadosMdfeXml, textoSefaz } from '../xml/mdfe.xml'

// '2026-07-14T10:55:26-03:00' -> '14/07/2026 10:55:26'
const dataHoraBr = (iso: string) => iso.replace(/^(\d{4})-(\d{2})-(\d{2})T([\d:]{8}).*$/, '$3/$2/$1 $4')

export function gerarDamdfe(d: DadosMdfeXml): Promise<string> {
  const qr = qrSvg(`https://dfe-portal.svrs.rs.gov.br/mdfe/qrCode?chMDFe=${d.chave}&tpAmb=2`, 74)

  const emitente = d.emit.cpf ?? d.emit.cnpj
  const condutores = d.veiculo?.condutores ?? []
  const veiculos = [d.veiculo, ...(d.reboques ?? [])]

  const docsVinc = (d.documentos ?? []).map((x) => ({
    text: `${x.tipo === 'CTE' ? 'CT-e' : 'NF-e'} - ${x.chave}`,
    fontSize: 6,
  }))

  const seguros = (d.seguros ?? []).map((s) => ({
    text: `Seguradora: ${textoSefaz(s.seguradora, 30) || '-'}  CNPJ: ${s.cnpj ?? '-'}  Apolice: ${s.apolice ?? '-'}  Averbacao: ${s.averbacao ?? '-'}`,
    fontSize: 6,
  }))

  const content: any[] = [
    // ── Cabecalho: emitente | QR ──
    {
      table: {
        widths: ['*', 90],
        body: [
          [
            {
              stack: [
                { text: textoSefaz(d.emit.fantasia || d.emit.nome, 60) || '-', bold: true, fontSize: 13 },
                { text: textoSefaz(enderecoLinha(d.emit.endereco), 250), fontSize: 6.5 },
                { text: `${municipioUf(d.emit.endereco?.municipio, d.emit.endereco?.uf)}  CEP ${fmtCep(d.emit.endereco?.cep)}`, fontSize: 6.5 },
                { text: `${d.emit.cpf ? 'CPF' : 'CNPJ'}: ${fmtDoc(emitente)}   IE: ${d.emit.ie ?? '-'}   RNTRC: ${d.rntrc ?? '-'}`, fontSize: 6.5, bold: true },
                { text: 'DAMDFE - Documento Auxiliar de Manifesto Eletronico de Documentos Fiscais', fontSize: 7, bold: true, margin: [0, 2, 0, 0] },
              ],
            },
            { svg: qr, width: 74, alignment: 'center' },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Modelo/Serie/Numero/FL/Data/UFs ──
    {
      table: {
        widths: ['auto', 'auto', 'auto', '*', 'auto', 'auto'],
        body: [
          [
            campo('MODELO', '58'),
            campo('SERIE', d.serie ?? '1'),
            campo('NUMERO', d.numero),
            campo('DATA/HORA EMISSAO', dataHoraBr(d.dhEmi)),
            campo('UF CARREG.', d.ufIni),
            campo('UF DESCARREG.', d.ufFim),
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Modal rodoviario | qtd/peso | barcode+chave ──
    {
      table: {
        widths: ['*', 260],
        body: [
          [
            {
              stack: [
                { text: 'Modelo Rodoviario de Carga', bold: true, fontSize: 9 },
                {
                  margin: [0, 3, 0, 0],
                  table: { widths: ['*', '*', '*'], body: [[campo('QTD. CT-e', (d.documentos ?? []).filter((x) => x.tipo === 'CTE').length), campo('QTD. NF-e', (d.documentos ?? []).filter((x) => x.tipo === 'NFE').length), campo('PESO TOTAL (KG)', fmtReal(d.qCarga))]] },
                  layout: layoutCaixa,
                },
                { text: 'PROTOCOLO DE AUTORIZACAO', fontSize: 5, color: '#555', margin: [0, 3, 0, 0] },
                { text: `${d.protocolo}  ${dataHoraBr(d.dhRecbto)}`, fontSize: 7, bold: true },
                // Texto obrigatorio do MOC Anexo II (item 2.5) para tpAmb=2.
                { text: 'EMITIDO EM AMBIENTE DE HOMOLOGAÇÃO – SEM VALOR FISCAL', fontSize: 7, bold: true, alignment: 'center', margin: [0, 4, 0, 0] },
              ],
            },
            {
              stack: [
                { text: 'CONTROLE DO FISCO', fontSize: 5, color: '#555' },
                { ...codigoBarras(d.chave, 250, 30) },
                { text: 'CHAVE DE ACESSO', fontSize: 5, color: '#555', margin: [0, 2, 0, 0] },
                { text: fmtChave(d.chave), fontSize: 7, bold: true },
                { text: 'Consulte em: dfe-portal.svrs.rs.gov.br/mdfe/consulta (TREINAMENTO)', fontSize: 5.5, italics: true },
              ],
            },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Veiculos (tracao e reboques) | Condutores ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: [55, 30, 60, 60, 75, '*'],
        body: [
          ...veiculos.map((v, i) => [
            campo(i === 0 ? 'PLACA TRACAO' : `PLACA REBOQUE ${i}`, v?.placa),
            campo('UF', v?.uf),
            campo('RNTRC', v?.proprietario?.rntrc ?? d.rntrc),
            campo('RENAVAM', v?.renavam),
            campo(i === 0 ? 'CONDUTOR CPF' : '', i === 0 ? condutores.map((c) => fmtDoc(c.cpf)).join('\n') : ' '),
            campo(i === 0 ? 'CONDUTOR NOME' : '', i === 0 ? condutores.map((c) => textoSefaz(c.nome, 60) || '-').join('\n') : ' '),
          ]),
        ],
      },
      layout: layoutCaixa,
    },

    // ── Vale-Pedagio | CIOT ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: ['auto', 'auto', 'auto', '*'],
        body: [
          [
            campo('VALE-PEDAGIO RESP. CNPJ', fmtDoc(d.valePedagio && (d.valePedagio.docPagador ?? emitente))),
            campo('FORNECEDOR CNPJ', fmtDoc(d.valePedagio?.cnpjForn)),
            campo('Nº COMPROVANTE', d.valePedagio?.nCompra),
            campo('CIOT', d.ciot),
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Documentos vinculados ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: [
                { text: 'Informacoes da Composicao da Carga - Documentos fiscais vinculados ao manifesto', bold: true, fontSize: 7 },
                ...(docsVinc.length ? docsVinc : [{ text: '-', fontSize: 6 }]),
              ],
            },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Seguro e averbacao ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: ['*'],
        body: [[{ stack: [{ text: 'Informacao sobre seguro e Averbacao', bold: true, fontSize: 7 }, ...(seguros.length ? seguros : [{ text: '-', fontSize: 6 }])] }]],
      },
      layout: layoutCaixa,
    },

    // ── Observacao ──
    {
      margin: [0, 2, 0, 0],
      table: { widths: ['*'], body: [[{ stack: [{ text: 'Observacao', bold: true, fontSize: 7 }, { text: textoSefaz(d.xObs, 5000) || '-', fontSize: 6 }] }]] },
      layout: layoutCaixa,
    },
  ]

  // Folha N/M no topo de todas as paginas; da segunda em diante, com a chave do MDF-e.
  const header = (pagina: number, total: number) => ({
    text: `${pagina > 1 ? `MDF-e ${fmtChave(d.chave)}   ` : ''}FL ${pagina}/${total}`,
    fontSize: 6,
    alignment: 'right',
    margin: [18, 6, 18, 0],
  })
  return gerarPdfBase64({ content, header })
}
