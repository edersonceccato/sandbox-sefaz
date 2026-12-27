// ─────────────────────────────────────────────
// DANFSe v2.1 - Documento Auxiliar da NFS-e (PADRAO NACIONAL).
// Leiaute da Nota Tecnica SE/CGNFS-e 008 v1.03.01 (Anexo I e item 2.4):
//   https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/nt-008-se-cgnfse-danfse-20261215-v-1-03-01.pdf
// Uma unica pagina, 4 colunas, textos cortados com reticencias nos limites da
// NT e traco nos campos sem informacao no XML. Fica de fora a logomarca oficial.
// ─────────────────────────────────────────────

import { gerarPdfBase64 } from './base-pdf'
import { fmtDoc, fmtCep, fmtReal, enderecoLinha } from './formatar'
import { qrSvg } from './codigos-visuais'
import { DadosNfseXml, EnderecoNfse } from '../xml/nfse.xml'
import { CODIGO_UF } from '../utils/uf'

const CINZA = '#f2f2f2' // sombreamento de 5% da NT

const SIMPLES_NACIONAL = {
  '1': 'Não Optante',
  '2': 'Optante - Microempreendedor Individual (MEI)',
  '3': 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)',
}
const SITUACAO: Record<string, string> = { '100': 'NFS-e Gerada', '107': 'NFS-e MEI' }

const cortar = (texto: string, max: number) => (texto.length > max ? `${texto.slice(0, max)}...` : texto)
const reais = (v?: number) => (v === undefined ? '-' : `R$ ${fmtReal(v)}`)
const porcento = (v: number) => `${fmtReal(v)} %`
const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const dataHoraBr = (iso: string) => `${dataBr(iso)} ${iso.slice(11, 19)}`

// "Municipio / UF" a partir do nome e do codigo IBGE (aguas maritimas nao tem UF).
function municipioUf(nome: string, codigo: string): string {
  const uf = Object.keys(CODIGO_UF).find((sigla) => CODIGO_UF[sigla] === codigo.slice(0, 2))
  return uf ? `${nome} / ${uf}` : nome
}

// Celula padrao: titulo de 6pt em negrito e conteudo de 7pt.
function celula(titulo: string, valor?: string, extra: object = {}): any {
  return {
    stack: [
      { text: titulo, fontSize: 6, bold: true },
      { text: valor || '-', fontSize: 7 },
    ],
    ...extra,
  }
}
const largo = { colSpan: 2 }
const tituloBloco = (texto: string) => ({ text: texto, fontSize: 7, bold: true, fillColor: CINZA })

// Bloco de campos em 4 colunas, separado do anterior por uma linha de 0,5pt.
function quadro(linhas: any[][]): any {
  return {
    table: { widths: ['25%', '25%', '25%', '25%'], body: linhas },
    layout: {
      hLineWidth: (i: number) => (i === 0 ? 0.5 : 0),
      vLineWidth: () => 0,
      paddingLeft: () => 3,
      paddingRight: () => 3,
      paddingTop: () => 1.5,
      paddingBottom: () => 1.5,
    },
  }
}
const aviso = (texto: string) => quadro([[{ text: texto, fontSize: 7, bold: true, fillColor: CINZA, colSpan: 4 }, {}, {}, {}]])

function linhasPessoa(
  titulo: string,
  p: { cnpj?: string; cpf?: string; im?: string; fone?: string; nome: string; endereco?: EnderecoNfse },
  municipio?: string,
): any[][] {
  const e = p.endereco
  return [
    [
      tituloBloco(titulo),
      celula('CNPJ / CPF / NIF', fmtDoc(p.cnpj ?? p.cpf)),
      celula('Indicador Municipal (Inscrição)', p.im),
      celula('Telefone', p.fone),
    ],
    [
      celula('Nome / Nome Empresarial', cortar(p.nome, 77), largo),
      {},
      celula('Município / Sigla UF', e && municipio && municipioUf(municipio, e.codMunicipio)),
      celula('Código IBGE / CEP', e && `${e.codMunicipio} / ${fmtCep(e.cep)}`),
    ],
    [celula('Endereço', e && cortar(enderecoLinha(e), 77), largo), {}, celula('E-mail', undefined, largo), {}],
  ]
}

export function gerarDanfse(d: DadosNfseXml, municipioTomador?: string): Promise<string> {
  const { prestador, tomador, servico, valores } = d
  const mei = prestador.opSimpNac === '2'
  const ibs = d.ibsCbs
  const trib = ibs?.tributos
  const temAjustes = valores.deducoes !== undefined || valores.descontoIncondicionado !== undefined
  const complementares = [
    d.substituicao && `NFS-e Subst.: ${d.substituicao.chaveSubstituida}`,
    servico.obra && `Inf. Obra - Cód. Obra: ${servico.obra.codigo}`,
    servico.evento && `Cod. Evt.: ${servico.evento.identificacao}`,
    ...(ibs?.imovel?.unidades ?? []).flatMap((u) => [
      u.inscricaoFiscal && `Insc. Imob.: ${u.inscricaoFiscal}`,
      u.cib && `Inf. Imóvel - CIB: ${u.cib}`,
      u.endereco && `Inf. Imóvel - CEP: ${u.endereco.cep}`,
    ]),
  ].filter(Boolean)

  const content: any[] = [
    // ── Cabecalho ──
    {
      table: {
        widths: ['25%', '50%', '25%'],
        body: [
          [
            { text: 'NFS-e', fontSize: 16, bold: true, fillColor: CINZA, margin: [3, 4, 0, 0] },
            {
              stack: [
                { text: 'DANFSe v2.1', bold: true, fontSize: 9 },
                { text: 'Documento Auxiliar da NFS-e', bold: true, fontSize: 9 },
                { text: 'NFS-e SEM VALIDADE JURÍDICA', bold: true, fontSize: 9, color: '#ff0000' },
              ],
              alignment: 'center',
              fillColor: CINZA,
            },
            {
              stack: [
                { text: `Município: ${municipioUf(d.localEmissao, d.codMunEmissor)}`, fontSize: 8 },
                { text: 'Ambiente Gerador: Sefin Nacional NFS-e', fontSize: 6 },
                { text: 'Tipo de Ambiente: Homologação', fontSize: 6 },
              ],
              fillColor: CINZA,
            },
          ],
        ],
      },
      layout: 'noBorders',
    },

    // ── Dados da NFS-e + QR Code ──
    quadro([
      [
        celula('CHAVE DE ACESSO DA NFS-e', d.chaveNfse, { colSpan: 3 }),
        {},
        {},
        {
          rowSpan: 4,
          stack: [
            {
              svg: qrSvg(`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${d.chaveNfse}`, 48),
              width: 48, // a NT pede no minimo 1,52 cm (43pt)
              alignment: 'center',
            },
            {
              text: 'A autenticidade desta NFS-e pode ser verificada pela leitura deste código QR ou pela consulta da chave de acesso no portal nacional da NFS-e',
              fontSize: 6,
              margin: [0, 2, 0, 0],
            },
          ],
        },
      ],
      [
        celula('NÚMERO DA NFS-e', d.nNFSe),
        celula('COMPETÊNCIA DA NFS-e', dataBr(d.competencia)),
        celula('DATA E HORA DA EMISSÃO DA NFS-e', dataHoraBr(d.dhEmiNfse)),
        {},
      ],
      [
        celula('NÚMERO DA DPS', d.nDPS),
        celula('SÉRIE DA DPS', d.serie),
        celula('DATA E HORA DA EMISSÃO DA DPS', dataHoraBr(d.dhEmiDps)),
        {},
      ],
      [
        celula('EMITENTE DA NFS-e', 'Prestador', { fillColor: CINZA }),
        celula('SITUAÇÃO DA NFS-e', SITUACAO[d.cstat]),
        celula('FINALIDADE', 'NFS-e regular'),
        {},
      ],
    ]),

    // ── Prestador ──
    quadro([
      ...linhasPessoa('PRESTADOR / FORNECEDOR', prestador, d.localEmissao),
      [
        celula('Simples Nacional na Data de Competência', cortar(SIMPLES_NACIONAL[prestador.opSimpNac], 37)),
        celula(
          'Regime de Apuração Tributária pelo SN',
          prestador.opSimpNac === '3' ? 'Regime de apuração dos tributos federais e municipal pelo Simples Nacional' : undefined,
          largo,
        ),
        {},
        celula('Reg. Apur. Tributária pelo SN para IBS/CBS'),
      ],
    ]),

    // ── Tomador, destinatario e intermediario ──
    tomador
      ? quadro(linhasPessoa('TOMADOR / ADQUIRENTE', tomador, municipioTomador))
      : aviso('TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e'),
    aviso(
      tomador
        ? 'O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO'
        : 'DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e',
    ),
    aviso('INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e'),

    // ── Servico prestado ── (quebras de linha viram espaco, para caber em uma pagina)
    quadro([
      [
        tituloBloco('SERVIÇO PRESTADO'),
        celula(
          'Código de Tributação Nacional / Municipal',
          `${servico.codTribNacional.replace(/^(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3')} / -`,
        ),
        celula('Código da NBS'),
        celula('Local da Prestação / Sigla UF / País', `${municipioUf(d.localPrestacao, d.codMunPrestacao)} / BR`),
      ],
      [{ text: cortar(d.descTribNac, 167), fontSize: 7, colSpan: 4 }, {}, {}, {}],
      [celula('Descrição do Serviço', cortar(servico.descricao.replace(/\s+/g, ' '), 1297), { colSpan: 4 }), {}, {}, {}],
    ]),

    // ── Tributacao municipal ──
    quadro([
      [
        tituloBloco('TRIBUTAÇÃO MUNICIPAL (ISSQN)'),
        celula('Tipo de Tributação do ISSQN', 'Operação Tributável'),
        celula(
          'Município / Sigla UF / País de Incidência do ISSQN',
          `${municipioUf(d.localIncidencia, d.codMunIncidencia)} / BR`,
          largo,
        ),
        {},
      ],
      // Linha suprimida quando nenhum dos campos existe no XML (nota 6 da NT).
      ...(temAjustes
        ? [
            [
              celula('Benefício Municipal'),
              celula('Cálculo do BM'),
              celula('Total de Ajustes (Deduções/Reduções)', reais(valores.deducoes)),
              celula('Desconto Incondicionado', reais(valores.descontoIncondicionado)),
            ],
          ]
        : []),
      [
        celula('BC ISSQN', mei ? undefined : reais(valores.vBC)),
        celula('Alíquota Aplicada', mei ? undefined : `${fmtReal(valores.aliquota)} %`),
        celula('Retenção do ISSQN', valores.issRetido ? 'Retido pelo Tomador' : 'Não Retido'),
        celula('ISSQN Apurado', mei ? undefined : reais(valores.vISSQN)),
      ],
    ]),

    // ── Tributacao federal (o sandbox nao emite) e IBS/CBS ──
    quadro([
      [
        tituloBloco('TRIBUTAÇÃO FEDERAL (EXCETO CBS)'),
        celula('IRRF'),
        celula('Contribuição Previdenciária - Retida'),
        celula('Contribuições Sociais - Retidas'),
      ],
    ]),
    quadro([
      [
        tituloBloco('TRIBUTAÇÃO IBS / CBS'),
        celula('CST / cClassTrib', ibs && `${ibs.cst} / ${ibs.cClassTrib}`),
        celula(
          'Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF',
          trib && `${ibs!.cIndOp} / ${ibs!.codMunIncidencia} / ${municipioUf(ibs!.localIncidencia, ibs!.codMunIncidencia)}`,
          largo,
        ),
        {},
      ],
      [
        celula('Ajustes da Base de Cálculo', trib && reais((valores.descontoIncondicionado ?? 0) + valores.vISSQN)),
        celula('Base de Cálculo Após Ajustes', reais(trib?.vBC)),
        // As tres reducoes (IBS UF / IBS Mun / CBS) dividem a mesma celula.
        celula(
          'Red. Alíquota IBS / Red. Alíquota CBS',
          trib && [trib.uf, trib.mun, trib.fed].map((x) => (x.reducao ? porcento(x.reducao) : '-')).join(' / '),
        ),
        celula('Alíquota - IBS UF / IBS Mun', trib && `${porcento(trib.uf.aliquota)} / ${porcento(trib.mun.aliquota)}`),
      ],
      [
        celula('Alíq. Efetiva Municipal - IBS', trib && porcento(trib.mun.efetiva)),
        celula('Valor Apurado Municipal - IBS', reais(trib?.mun.valor)),
        celula('Alíq. Efetiva Estadual - IBS', trib && porcento(trib.uf.efetiva)),
        celula('Valor Apurado Estadual - IBS', reais(trib?.uf.valor)),
      ],
      [
        celula('Valor Total Apurado - IBS', reais(trib?.vIBSTot)),
        celula('Alíquota - CBS', trib && porcento(trib.fed.aliquota)),
        celula('Alíquota Efetiva - CBS', trib && porcento(trib.fed.efetiva)),
        celula('Valor Total Apurado - CBS', reais(trib?.fed.valor)),
      ],
    ]),

    // ── Valor total (sem o grupo IBSCBS, o total final repete o vLiq) ──
    quadro([
      [
        tituloBloco('VALOR TOTAL DA NFS-e'),
        celula('VALOR DA OPERAÇÃO / SERVIÇO', reais(valores.valorServico)),
        celula('Desconto Incondicionado', reais(valores.descontoIncondicionado)),
        celula('Desconto Condicionado', reais(valores.descontoCondicionado)),
      ],
      [
        celula('Total das Retenções (ISSQN / Federais)', mei ? undefined : reais(valores.vTotalRet)),
        celula('VALOR LÍQUIDO DA NFS-e', reais(valores.vLiquido)),
        celula('Total do IBS/CBS', reais(trib && trib.vIBSTot + trib.fed.valor)),
        celula('VALOR LÍQUIDO DA NFS-e + IBS/CBS', reais(ibs?.vTotNF ?? valores.vLiquido), { fillColor: CINZA }),
      ],
    ]),

    // ── Informacoes complementares ──
    quadro([
      [
        {
          colSpan: 4,
          stack: [
            { text: 'INFORMAÇÕES COMPLEMENTARES', fontSize: 7, bold: true },
            ...(complementares.length ? [{ text: complementares.join(' | '), fontSize: 7 }] : []),
            {
              text:
                prestador.opSimpNac === '3'
                  ? 'Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: Alíquota no Simples Nacional: 0,00 %'
                  : `Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: ${mei ? '-' : 'Federais: 0,00 %; Estaduais: 0,00 %; Municipais: 0,00 %'}`,
              fontSize: 7,
            },
          ],
        },
        {},
        {},
        {},
      ],
    ]),
  ]

  return gerarPdfBase64({ content, pageMargins: [9, 9, 9, 22] })
}
