// ─────────────────────────────────────────────
// DAMDFE - Documento Auxiliar do Manifesto Eletronico de Documentos Fiscais.
// Layout espelhado do DAMDFE real (cabecalho, modelo/serie/numero/UFs,
// modal rodoviario, qtd CT-e/NF-e/peso, barcode+chave, veiculo, condutor,
// vale-pedagio, CIOT, documentos vinculados, seguro). pdfmake + marca d'agua.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa } from './base-pdf'
import { fmtDoc, fmtCep, fmtChave, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { qrSvg, codigoBarras } from './codigos-visuais'
import { DadosMdfeXml } from '../xml/mdfe.xml'

export function gerarDamdfe(d: DadosMdfeXml): Promise<string> {
  const qr = qrSvg(`https://dfe-portal.svrs.rs.gov.br/mdfe/qrCode?chMDFe=${d.chave}&tpAmb=2`, 74)

  const docsVinc = (d.documentos ?? []).map((x) => ({
    text: `${x.tipo === 'CTE' ? 'CT-e' : 'NF-e'} - ${x.chave}`,
    fontSize: 6,
  }))

  const seguros = (d.seguros ?? []).map((s) => ({
    text: `Seguradora: ${s.seguradora ?? '-'}  CNPJ: ${s.cnpj ?? '-'}  Apolice: ${s.apolice ?? '-'}  Averbacao: ${s.averbacao ?? '-'}`,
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
                { text: d.emit.fantasia ?? d.emit.nome ?? '-', bold: true, fontSize: 13 },
                { text: enderecoLinha(d.emit.endereco), fontSize: 6.5 },
                { text: `${municipioUf(d.emit.endereco?.municipio, d.emit.endereco?.uf)}  CEP ${fmtCep(d.emit.endereco?.cep)}`, fontSize: 6.5 },
                { text: `CNPJ: ${fmtDoc(d.emit.cnpj)}   IE: ${d.emit.ie ?? '-'}   RNTRC: ${d.rntrc ?? '00000000'}`, fontSize: 6.5, bold: true },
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
        widths: ['auto', 'auto', 'auto', 'auto', '*', 'auto', 'auto'],
        body: [
          [
            campo('MODELO', '58'),
            campo('SERIE', d.serie ?? '1'),
            campo('NUMERO', d.numero),
            campo('FL', '1/1'),
            campo('DATA/HORA EMISSAO', d.dhEmi.replace('T', ' ').slice(0, 19)),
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
                  table: { widths: ['*', '*', '*'], body: [[campo('QTD. CT-e', d.qCTe ?? (d.documentos ?? []).filter((x) => x.tipo === 'CTE').length), campo('QTD. NF-e', d.qNFe ?? (d.documentos ?? []).filter((x) => x.tipo === 'NFE').length), campo('PESO TOTAL (KG)', fmtReal(d.qCarga))]] },
                  layout: layoutCaixa,
                },
                { text: 'PROTOCOLO DE AUTORIZACAO', fontSize: 5, color: '#555', margin: [0, 3, 0, 0] },
                { text: `${d.protocolo}  ${d.dhRecbto.replace('T', ' ').slice(0, 16)}`, fontSize: 7, bold: true },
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

    // ── Veiculo | Condutor ──
    {
      margin: [0, 2, 0, 0],
      table: {
        widths: ['auto', 'auto', 'auto', '*', '*'],
        body: [
          [
            campo('PLACA', d.veiculo?.placa),
            campo('RNTRC', d.veiculo?.proprietario?.rntrc ?? d.rntrc),
            campo('RENAVAM', d.veiculo?.renavam),
            campo('CONDUTOR CPF', fmtDoc(d.veiculo?.condutor?.cpf)),
            campo('CONDUTOR NOME', d.veiculo?.condutor?.nome),
          ],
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
            campo('VALE-PEDAGIO RESP. CNPJ', fmtDoc(d.valePedagio?.cnpjPg ?? d.emit.cnpj)),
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
      table: { widths: ['*'], body: [[{ stack: [{ text: 'Observacao', bold: true, fontSize: 7 }, { text: d.xObs ?? '-', fontSize: 6 }] }]] },
      layout: layoutCaixa,
    },
  ]

  return gerarPdfBase64({ content })
}
