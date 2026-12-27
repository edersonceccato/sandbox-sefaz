// ─────────────────────────────────────────────
// DANFE - Documento Auxiliar da Nota Fiscal Eletronica (modelo 55), retrato.
// Quadros do MOC 7.0, Anexo II (Manual do DANFE):
// https://www.confaz.fazenda.gov.br/legislacao/arquivo-manuais/moc7-anexo-ii-manual-especificacoes-tecnicas-danfe-codigo-barras.pdf
// Regime tributario e valores do IBS/CBS conforme a NT 2026.010 (DANFE da Reforma Tributaria).
//  - o bloco de identificacao (emitente, DANFE, chave) e cabecalho de TODAS as folhas;
//  - o canhoto fica no fim (item 3.3.1 permite); fatura e ISSQN foram suprimidos (3.3.2 e 3.3.3);
//  - sem QR Code: ele nao existe no DANFE retrato do modelo 55.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa } from './base-pdf'
import { fmtDoc, fmtCep, fmtChave, fmtReal, enderecoLinha, municipioUf } from './formatar'
import { codigoBarras } from './codigos-visuais'
import { DadosNfeXml, ItemNfe } from '../xml/nfe.xml'
import { aliquotaEfetiva } from '../../modules/nfe/nfe.impostos'

const fmtNumero = (n?: string | number) => String(n ?? '').padStart(9, '0').replace(/(\d{3})(?=\d)/g, '$1.')
const fmtSerie = (s?: string | number) => String(s ?? '0').padStart(3, '0')
// 2026-12-27T10:20:30-03:00 -> 27/12/2026 (a data do XML ja esta em Brasilia).
const fmtData = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const fmtDecimal = (v: number, min: number, max: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: min, maximumFractionDigits: max })

// Resolve o '*' em pontos: com largura fixa o pdfmake quebra palavras gigantes;
// com '*' ele alarga a coluna e a tabela sai da folha. 559 = A4 sem as margens.
function tabela(larguras: Array<string | number>, body: any[], extra: object = {}): any {
  const fixas = larguras.reduce<number>((soma, l) => soma + (typeof l === 'number' ? l : 0), 0)
  const livre = 559 - fixas - larguras.length * 6 - (larguras.length + 1) * 0.5
  const widths = larguras.map((l) => (typeof l === 'number' ? l : livre / larguras.filter((x) => x === '*').length))
  return { table: { widths, body, ...extra }, layout: layoutCaixa }
}
const titulo = (texto: string) => ({ text: texto, fontSize: 6, bold: true, margin: [0, 3, 0, 1] })
const valor = (rotulo: string, v: number) => campo(rotulo, fmtReal(v))

export const REGIMES = { '1': '1 - Simples Nacional', '2': '2 - Simples Nacional, excesso de sublimite', '3': '3 - Regime Normal' }
const FRETES: Record<string, string> = {
  '0': '0 - Por conta do Remetente (CIF)', '1': '1 - Por conta do Destinatário (FOB)', '2': '2 - Por conta de Terceiros',
  '3': '3 - Próprio por conta do Remetente', '4': '4 - Próprio por conta do Destinatário', '9': '9 - Sem Ocorrência de Transporte',
}

// Linha do item com os novos tributos: com reducao, sai a aliquota efetiva (NT 2026.010, item 4.3).
function linhaIbsCbs({ ibsCbs }: ItemNfe): string | null {
  if (!ibsCbs) return null
  const g = ibsCbs.gIBSCBS
  const classe = `IBS/CBS: CST ${ibsCbs.cst}  cClassTrib ${ibsCbs.cClassTrib}`
  if (!g) return classe
  const parcela = (nome: string, p: number, v: number) => `${nome} ${fmtDecimal(aliquotaEfetiva(p, g.pRedAliq), 2, 4)}% = ${fmtReal(v)}`
  return [classe, `BC ${fmtReal(g.vBC)}`, parcela('IBS UF', g.pIBSUF, g.vIBSUF), parcela('IBS Município', g.pIBSMun, g.vIBSMun), parcela('CBS', g.pCBS, g.vCBS)].join('   |   ')
}

// Altura reservada ao cabecalho em cada folha (cabe o maior nome/endereco do leiaute).
const ALTURA_CABECALHO = 148

function cabecalho(d: DadosNfeXml, folha: number, folhas: number): any {
  const e = d.emit.endereco
  return {
    margin: [18, 16, 18, 0],
    stack: [
      tabela(
        ['*', 92, 246],
        [
          [
            {
              stack: [
                { text: 'IDENTIFICAÇÃO DO EMITENTE', fontSize: 5, color: '#555' },
                { text: d.emit.nome ?? '-', bold: true, fontSize: 9, margin: [0, 2, 0, 2] },
                { text: enderecoLinha(e), fontSize: 6.5 },
                { text: `${municipioUf(e?.municipio, e?.uf)}  CEP ${fmtCep(e?.cep)}`, fontSize: 6.5 },
                { text: d.emit.fone ? `Fone: ${d.emit.fone}` : ' ', fontSize: 6.5 },
              ],
            },
            {
              stack: [
                { text: 'DANFE', bold: true, fontSize: 13 },
                { text: 'Documento Auxiliar da Nota Fiscal Eletrônica', fontSize: 5.5 },
                { text: `0 - ENTRADA   1 - SAÍDA:  ${d.tpNF}`, fontSize: 6.5, bold: true, margin: [0, 5, 0, 5] },
                { text: `Nº ${fmtNumero(d.numero)}`, fontSize: 8.5, bold: true },
                { text: `SÉRIE ${fmtSerie(d.serie)}`, fontSize: 8.5, bold: true },
                { text: `FOLHA ${folha}/${folhas}`, fontSize: 7.5, bold: true },
              ],
              alignment: 'center',
            },
            {
              stack: [
                { ...codigoBarras(d.chave, 238, 34), margin: [0, 2, 0, 4] },
                { text: 'CHAVE DE ACESSO', fontSize: 5, color: '#555' },
                { text: fmtChave(d.chave), fontSize: 7.5, bold: true, margin: [0, 0, 0, 5] },
                { text: 'Consulta de autenticidade no portal nacional da NF-e www.nfe.fazenda.gov.br/portal ou no site da Sefaz Autorizadora (nota de treinamento: não consta no portal)', fontSize: 6, alignment: 'center' },
              ],
            },
          ],
        ],
        { heights: [92] },
      ),
      tabela(['*', 246], [[campo('NATUREZA DA OPERAÇÃO', d.natOp), campo('PROTOCOLO DE AUTORIZAÇÃO DE USO', `${d.protocolo} - ${fmtData(d.dhRecbto)} ${d.dhRecbto.slice(11, 19)}`)]]),
      tabela(['*', '*', '*', '*'], [[campo('INSCRIÇÃO ESTADUAL', d.emit.ie), campo('INSCRIÇÃO ESTADUAL DO SUBST. TRIBUTÁRIO', ''), campo('CNPJ / CPF', fmtDoc(d.emit.cnpj ?? d.emit.cpf)), campo('CÓDIGO DO REGIME TRIBUTÁRIO', REGIMES[d.emit.crt as keyof typeof REGIMES])]]),
    ],
  }
}

export function gerarDanfe(d: DadosNfeXml): Promise<string> {
  const colunas: Array<[string, string]> = [
    ['CÓDIGO', 'left'], ['DESCRIÇÃO DO PRODUTO / SERVIÇO', 'left'], ['NCM/SH', 'center'], [d.emit.crt === '1' ? 'O/CSOSN' : 'O/CST', 'center'], ['CFOP', 'center'], ['UN', 'center'], ['QUANT.', 'right'],
    ['VALOR UNIT.', 'right'], ['VALOR TOTAL', 'right'], ['BC ICMS', 'right'], ['V. ICMS', 'right'], ['V. IPI', 'right'], ['% ICMS', 'right'], ['% IPI', 'right'],
  ]
  const linhasItens = d.itens.flatMap((i) => {
    const linha: any[] = [
      i.codigo, i.descricao, i.ncm, `${i.origem}${i.icms.cst ?? i.icms.csosn}`, i.cfop, i.unidade, fmtDecimal(i.quantidade, 2, 4),
      fmtDecimal(i.valorUnitario, 2, 10), fmtReal(i.valorTotal), fmtReal(i.icms.vBC ?? 0),
      fmtReal(i.icms.vICMS ?? 0), fmtReal(i.ipi?.vIPI ?? 0), fmtDecimal(i.icms.pICMS ?? 0, 2, 4), fmtDecimal(i.ipi?.pIPI ?? 0, 2, 4),
    ].map((text, c) => ({ text, fontSize: 5.5, alignment: colunas[c][1] }))
    const novosTributos = linhaIbsCbs(i)
    return novosTributos ? [linha, [{ text: novosTributos, fontSize: 5.5, colSpan: 14 }, ...Array(13).fill({})]] : [linha]
  })
  const dest = d.dest! // no modelo 55 e obrigatorio
  const s = d.totais

  const content: any[] = [
    titulo('DESTINATÁRIO / REMETENTE'),
    tabela(['*', 110, 75], [[campo('NOME / RAZÃO SOCIAL', dest.nome), campo('CNPJ / CPF', fmtDoc(dest.cnpj ?? dest.cpf)), campo('DATA DA EMISSÃO', fmtData(d.dhEmi))]]),
    tabela(['*', 120, 60, 75], [[campo('ENDEREÇO', enderecoLinha({ ...dest.endereco, bairro: undefined })), campo('BAIRRO / DISTRITO', dest.endereco?.bairro), campo('CEP', fmtCep(dest.endereco?.cep)), campo('DATA DA SAÍDA/ENTRADA', '')]]),
    tabela(['*', 90, 24, 110, 75], [[campo('MUNICÍPIO', dest.endereco?.municipio), campo('FONE / FAX', dest.fone), campo('UF', dest.endereco?.uf?.toUpperCase()), campo('INSCRIÇÃO ESTADUAL', dest.ie), campo('HORA DA SAÍDA/ENTRADA', '')]]),

    titulo('CÁLCULO DO IMPOSTO'),
    tabela(['*', '*', '*', '*', '*'], [[valor('BASE DE CÁLCULO DO ICMS', s.vBC), valor('VALOR DO ICMS', s.vICMS), valor('BASE DE CÁLC. DO ICMS ST', s.vBCST), valor('VALOR DO ICMS ST', s.vST), valor('VALOR TOTAL DOS PRODUTOS', s.vProd)]]),
    tabela(['*', '*', '*', '*', '*', '*'], [[valor('VALOR DO FRETE', s.vFrete), valor('VALOR DO SEGURO', s.vSeg), valor('DESCONTO', s.vDesc), valor('OUTRAS DESPESAS', s.vOutro), valor('VALOR DO IPI', s.vIPI), valor('VALOR TOTAL DA NOTA', d.valorTotal)]]),
    // Quadros condicionados: so saem quando o XML tem a informacao.
    ...(d.itens.some((i) => i.icmsUfDest) ? [tabela(['*', '*'], [[valor('VALOR DO DIFAL NA UF DE DESTINO', s.vICMSUFDest), valor('VALOR DO FCP NA UF DE DESTINO', s.vFCPUFDest)]])] : []),
    ...(s.temIbsCbs
      ? [
          titulo('TOTAL DO IBS / CBS / IS'),
          tabela(
            ['*', '*', '*', ...(s.vNFTot === undefined ? [] : ['*'])],
            [[valor('VALOR DA CBS', s.vCBS), valor('VALOR DO IBS UF', s.vIBSUF), valor('VALOR DO IBS MUNICÍPIO', s.vIBSMun), ...(s.vNFTot === undefined ? [] : [valor('VALOR TOTAL COM IBS/CBS', s.vNFTot)])]],
          ),
        ]
      : []),

    titulo('TRANSPORTADOR / VOLUMES TRANSPORTADOS'),
    tabela(['*', 115, 55, 55, 20, 85], [[campo('NOME / RAZÃO SOCIAL', ''), campo('FRETE POR CONTA', FRETES[d.modFrete]), campo('CÓDIGO ANTT', ''), campo('PLACA', ''), campo('UF', ''), campo('CNPJ / CPF', '')]]),
    tabela(['*', 150, 20, 85], [[campo('ENDEREÇO', ''), campo('MUNICÍPIO', ''), campo('UF', ''), campo('INSCRIÇÃO ESTADUAL', '')]]),
    tabela(['*', '*', '*', '*', '*', '*'], [[campo('QUANTIDADE', ''), campo('ESPÉCIE', ''), campo('MARCA', ''), campo('NUMERAÇÃO', ''), campo('PESO BRUTO', ''), campo('PESO LÍQUIDO', '')]]),

    titulo('DADOS DOS PRODUTOS / SERVIÇOS'),
    tabela(
      [34, '*', 32, 25, 18, 17, 34, 42, 42, 38, 34, 32, 21, 20],
      [colunas.map(([text, alignment]) => ({ text, alignment, fontSize: 4.5, bold: true, fillColor: '#e8e8e8' })), ...linhasItens],
      { headerRows: 1, dontBreakRows: true },
    ),

    titulo('DADOS ADICIONAIS'),
    tabela(
      ['*', 180],
      [
        [
          {
            stack: [
              { text: 'INFORMAÇÕES COMPLEMENTARES', fontSize: 5, color: '#555' },
              ...(d.chaveReferenciada ? [{ text: `NF-e referenciada: ${fmtChave(d.chaveReferenciada)}`, fontSize: 6.5 }] : []),
              { text: d.infAdic || ' ', fontSize: 6.5 },
              { text: 'NF-e EMITIDA EM AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL', fontSize: 6.5, bold: true, margin: [0, 3, 0, 0] },
            ],
          },
          { text: 'RESERVADO AO FISCO', fontSize: 5, color: '#555' },
        ],
      ],
      { heights: [45] },
    ),

    // Canhoto: nao pode partir entre duas folhas.
    {
      unbreakable: true,
      margin: [0, 8, 0, 0],
      ...tabela(
        [130, '*', 90],
        [
          [
            { text: `RECEBEMOS DE ${d.emit.nome ?? '-'} OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO`, fontSize: 5.5, colSpan: 2 },
            {},
            { text: `NF-e\nNº ${fmtNumero(d.numero)}\nSÉRIE ${fmtSerie(d.serie)}`, fontSize: 8, bold: true, alignment: 'center', rowSpan: 2 },
          ],
          [{ text: 'DATA DE RECEBIMENTO', fontSize: 5 }, { text: 'IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR', fontSize: 5 }, {}],
        ],
        { heights: [10, 24] },
      ),
    },
  ]

  return gerarPdfBase64({
    content,
    pageMargins: [18, ALTURA_CABECALHO, 18, 26],
    header: (folha: number, folhas: number) => cabecalho(d, folha, folhas),
  })
}
