// ─────────────────────────────────────────────
// Gerador de XML da NF-e (modelo 55) e da NFC-e (modelo 65) no layout OFICIAL (nfeProc).
// Estrutura padrao SEFAZ: nfeProc > NFe > infNFe (ide, emit, dest, det[],
// total, transp, pag, infAdic) + protNFe. Conferido com o XSD oficial
// (PL_010i): a unica diferenca e a falta da assinatura, que e proposital.
// infNFeSupl (QR Code) so na NFC-e: no modelo 55 e a rejeicao 393 do MOC.
// tpAmb = 2 (treinamento).
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2, n4 } from './base-xml'
import { ParticipanteXml } from './cte.xml'
import { aliquotaEfetiva, ItemComImpostos, pisCofinsNaoTributado, Totais } from '../../modules/nfe/nfe.impostos'

// Item ja completo (o service preenche o que o payload nao trouxe).
export interface ItemNfe extends ItemComImpostos {
  codigo: string
  descricao: string
  ncm: string
  cfop: string
  unidade: string
  quantidade: number
  valorUnitario: number
}

export interface PagamentoXml {
  meio: string // tPag
  descricao?: string // xPag
  valor: number
  cartao?: { integracao: string; cnpj?: string; bandeira?: string; autorizacao?: string }
}

export interface DadosNfeXml {
  modelo: '55' | '65'
  chave: string
  cUF: string
  cNF?: string
  cDV?: string
  natOp?: string
  serie?: string | number
  numero?: string | number
  finNFe: string
  tpNF: string
  idDest: string
  indFinal: string
  indPres: string
  modFrete: string
  dhEmi: string
  emit: ParticipanteXml & { crt: string }
  dest?: ParticipanteXml // na NFC-e o consumidor pode nao se identificar
  itens: ItemNfe[]
  totais: Totais
  valorTotal: number
  pagamentos: PagamentoXml[] // vazio = sem pagamento (tPag 90)
  troco?: number
  contingencia?: { dhCont: string; xJust: string } // NFC-e off-line (tpEmis 9)
  qrCode?: { url: string; urlChave: string } // NFC-e: leiaute 3 do QR Code (NT 2025.001)
  chaveReferenciada?: string
  infAdic?: string
  protocolo: string
  dhRecbto: string
  cstat: string
  xMotivo: string
}

const digitos = (v?: string) => (v ?? '').replace(/\D/g, '')
// O schema nao aceita espaco nas pontas nem quebra de linha.
const texto = (v?: string) => (v ?? '').replace(/\s+/g, ' ').trim()

// Valor unitario: de 2 a 10 casas decimais (vUnCom/vUnTrib).
export function valorUnitario(v: number): string {
  return v.toFixed(10).replace(/0{1,8}$/, '')
}

function montarEndereco(tag: string, p: ParticipanteXml): string {
  const e = p.endereco
  if (!e) return ''
  return bloco(
    tag,
    t('xLgr', texto(e.logradouro)) +
      t('nro', texto(e.numero)) +
      t('xCpl', texto(e.complemento)) +
      t('xBairro', texto(e.bairro)) +
      t('cMun', digitos(e.codMunicipio)) +
      t('xMun', texto(e.municipio)) +
      t('UF', e.uf?.toUpperCase()) +
      t('CEP', digitos(e.cep)) +
      t('cPais', '1058') +
      t('xPais', 'BRASIL') +
      t('fone', digitos(p.fone)),
  )
}

// indIEDest: 1=contribuinte 2=contribuinte isento de IE 9=nao contribuinte.
export function indIEDest(ie?: string): '1' | '2' | '9' {
  if ((ie ?? '').trim().toUpperCase() === 'ISENTO') return '2'
  return digitos(ie) ? '1' : '9'
}

// Emite as tags na ordem dada: p* com 4 casas, os demais numeros com 2, texto como veio.
function campos(grupo: object, ...tags: string[]): string {
  const dados = grupo as Record<string, string | number | undefined>
  return tags.map((tag) => t(tag, typeof dados[tag] === 'number' ? (tag[0] === 'p' ? n4(dados[tag]) : n2(dados[tag])) : dados[tag])).join('')
}

const TAGS_ST = ['modBCST', 'pMVAST', 'pRedBCST', 'vBCST', 'pICMSST', 'vICMSST']
const TAGS_ST_RETIDA = ['vBCSTRet', 'pST', 'vICMSSubstituto', 'vICMSSTRet']
const TAGS_CREDITO_SN = ['pCredSN', 'vCredICMSSN']
// Grupo do schema e campos de cada CST/CSOSN, na ordem do leiaute.
const GRUPOS_ICMS: Record<string, [string, string[]]> = {
  '00': ['ICMS00', ['modBC', 'vBC', 'pICMS', 'vICMS']],
  '10': ['ICMS10', ['modBC', 'vBC', 'pICMS', 'vICMS', ...TAGS_ST]],
  '20': ['ICMS20', ['modBC', 'pRedBC', 'vBC', 'pICMS', 'vICMS']],
  '30': ['ICMS30', TAGS_ST],
  '40': ['ICMS40', []],
  '41': ['ICMS40', []],
  '50': ['ICMS40', []],
  '60': ['ICMS60', TAGS_ST_RETIDA],
  '70': ['ICMS70', ['modBC', 'pRedBC', 'vBC', 'pICMS', 'vICMS', ...TAGS_ST]],
  '101': ['ICMSSN101', TAGS_CREDITO_SN],
  '102': ['ICMSSN102', []],
  '103': ['ICMSSN102', []],
  '201': ['ICMSSN201', [...TAGS_ST, ...TAGS_CREDITO_SN]],
  '202': ['ICMSSN202', TAGS_ST],
  '203': ['ICMSSN202', TAGS_ST],
  '300': ['ICMSSN102', []],
  '400': ['ICMSSN102', []],
  '500': ['ICMSSN500', TAGS_ST_RETIDA],
}

function montarIcms({ icms, origem }: ItemNfe): string {
  const codigo = icms.cst ?? icms.csosn!
  // CST 51, 90 e CSOSN 900: o bloco do ICMS proprio e opcional (existe quando ha vBC).
  const proprio = icms.vBC !== undefined
  const [grupo, tags] =
    codigo === '51' ? ['ICMS51', proprio ? ['modBC', 'pRedBC', 'vBC', 'pICMS', 'vICMSOp', 'pDif', 'vICMSDif', 'vICMS'] : []]
    : codigo === '90' || codigo === '900' ? [`ICMS${icms.csosn ? 'SN900' : '90'}`, [...(proprio ? ['modBC', 'vBC', 'pRedBC', 'pICMS', 'vICMS'] : []), ...(icms.vBCST === undefined ? [] : TAGS_ST), ...(icms.csosn ? TAGS_CREDITO_SN : [])]]
    : GRUPOS_ICMS[codigo] as [string, string[]]
  return bloco('ICMS', bloco(grupo as string, t('orig', origem) + t('CST', icms.cst) + t('CSOSN', icms.csosn) + campos(icms, ...(tags as string[]))))
}

function montarIpi({ ipi }: ItemNfe): string {
  if (!ipi) return ''
  const cst = t('CST', ipi.cst)
  return bloco('IPI', t('cEnq', ipi.cEnq) + (ipi.vBC === undefined ? bloco('IPINT', cst) : bloco('IPITrib', cst + campos(ipi, 'vBC', 'pIPI', 'vIPI'))))
}

// PIS e COFINS tem a mesma estrutura.
function montarContribuicao(nome: 'PIS' | 'COFINS', dados?: { cst: string }): string {
  if (!dados) return ''
  const cst = t('CST', dados.cst)
  if (pisCofinsNaoTributado(dados.cst)) return bloco(nome, bloco(`${nome}NT`, cst))
  return bloco(nome, bloco(`${nome}${['01', '02'].includes(dados.cst) ? 'Aliq' : 'Outr'}`, cst + campos(dados, 'vBC', `p${nome}`, `v${nome}`)))
}

function montarDifal({ icmsUfDest: d }: ItemNfe): string {
  if (!d) return ''
  const fcp = d.pFCPUFDest !== undefined
  return bloco(
    'ICMSUFDest',
    campos({ ...d, vBCFCPUFDest: d.vBCUFDest }, 'vBCUFDest', ...(fcp ? ['vBCFCPUFDest', 'pFCPUFDest'] : []), 'pICMSUFDest') +
      t('pICMSInter', n2(d.pICMSInter)) + // enumeracao do schema: 4.00, 7.00 ou 12.00
      t('pICMSInterPart', '100.00') +
      campos(d, ...(fcp ? ['vFCPUFDest'] : []), 'vICMSUFDest') +
      t('vICMSUFRemet', '0.00'),
  )
}

// Grupo UB da NT 2025.002. gRed so existe no CST 200 (ind_gRed = 1).
function montarIbsCbs({ ibsCbs }: ItemNfe): string {
  if (!ibsCbs) return ''
  const g = ibsCbs.gIBSCBS
  const red = (p: number) => (ibsCbs.cst === '200' ? bloco('gRed', t('pRedAliq', n4(g!.pRedAliq)) + t('pAliqEfet', n4(aliquotaEfetiva(p, g!.pRedAliq)))) : '')
  return bloco(
    'IBSCBS',
    t('CST', ibsCbs.cst) +
      t('cClassTrib', ibsCbs.cClassTrib) +
      (g
        ? bloco(
            'gIBSCBS',
            t('vBC', n2(g.vBC)) +
              bloco('gIBSUF', t('pIBSUF', n4(g.pIBSUF)) + red(g.pIBSUF) + t('vIBSUF', n2(g.vIBSUF))) +
              bloco('gIBSMun', t('pIBSMun', n4(g.pIBSMun)) + red(g.pIBSMun) + t('vIBSMun', n2(g.vIBSMun))) +
              t('vIBS', n2(g.vIBS)) +
              bloco('gCBS', t('pCBS', n4(g.pCBS)) + red(g.pCBS) + t('vCBS', n2(g.vCBS))),
          )
        : ''),
  )
}

function montarTotais(d: DadosNfeXml): string {
  const s = d.totais
  const zeros = (...tags: string[]) => tags.map((tag) => t(tag, '0.00')).join('')
  const difal = d.itens.some((i) => i.icmsUfDest) ? t('vFCPUFDest', n2(s.vFCPUFDest)) + t('vICMSUFDest', n2(s.vICMSUFDest)) + t('vICMSUFRemet', '0.00') : ''
  const parcela = (nome: string) => zeros('vDif', 'vDevTrib') + campos(s, nome)
  const credito = zeros('vCredPres', 'vCredPresCondSus')
  return bloco(
    'total',
    bloco(
      'ICMSTot',
      campos(s, 'vBC', 'vICMS') + zeros('vICMSDeson') + difal + zeros('vFCP') + campos(s, 'vBCST', 'vST') + zeros('vFCPST', 'vFCPSTRet') +
        campos(s, 'vProd', 'vFrete', 'vSeg', 'vDesc') + zeros('vII') + campos(s, 'vIPI') + zeros('vIPIDevol') + campos(s, 'vPIS', 'vCOFINS', 'vOutro') +
        t('vNF', n2(d.valorTotal)),
    ) +
      (s.temIbsCbs
        ? bloco(
            'IBSCBSTot',
            campos(s, 'vBCIBSCBS') +
              bloco('gIBS', bloco('gIBSUF', parcela('vIBSUF')) + bloco('gIBSMun', parcela('vIBSMun')) + campos(s, 'vIBS') + credito) +
              bloco('gCBS', parcela('vCBS') + credito),
          ) + t('vNFTot', s.vNFTot === undefined ? undefined : n2(s.vNFTot))
        : ''),
  )
}

function montarPagamento(d: DadosNfeXml): string {
  // 90 = sem pagamento, que exige vPag zerado (rejeicao 904).
  const pagamentos = d.pagamentos.length ? d.pagamentos : [{ meio: '90', valor: 0 } as PagamentoXml]
  return bloco(
    'pag',
    pagamentos
      .map((p) =>
        bloco(
          'detPag',
          t('tPag', p.meio) +
            t('xPag', texto(p.descricao)) +
            t('vPag', n2(p.valor)) +
            (p.cartao ? bloco('card', t('tpIntegra', p.cartao.integracao) + t('CNPJ', p.cartao.cnpj) + t('tBand', p.cartao.bandeira) + t('cAut', p.cartao.autorizacao)) : ''),
        ),
      )
      .join('') + t('vTroco', d.troco ? n2(d.troco) : undefined),
  )
}

export function montarXmlNfe(d: DadosNfeXml): string {
  const ide =
    t('cUF', d.cUF) +
    t('cNF', d.cNF ?? '00000000') +
    t('natOp', texto(d.natOp) || 'VENDA DE MERCADORIA') +
    t('mod', d.modelo) +
    t('serie', d.serie ?? '1') +
    t('nNF', d.numero) +
    t('dhEmi', d.dhEmi) +
    t('tpNF', d.tpNF) +
    t('idDest', d.idDest) +
    t('cMunFG', digitos(d.emit.endereco?.codMunicipio)) +
    t('tpImp', d.modelo === '65' ? '4' : '1') +
    t('tpEmis', d.contingencia ? '9' : '1') +
    t('cDV', d.cDV ?? '0') +
    t('tpAmb', '2') +
    t('finNFe', d.finNFe) +
    t('indFinal', d.indFinal) +
    // Complementar e ajuste nao tem operacao presencial (0 = nao se aplica).
    t('indPres', d.finNFe === '2' || d.finNFe === '3' ? '0' : d.indPres) +
    t('procEmi', '0') +
    t('verProc', 'SANDBOX-1.0') +
    t('dhCont', d.contingencia?.dhCont) +
    t('xJust', texto(d.contingencia?.xJust)) +
    // NF referenciada (obrigatoria na complementar finNFe=2)
    (d.chaveReferenciada ? bloco('NFref', t('refNFe', d.chaveReferenciada)) : '')

  const emit = bloco(
    'emit',
    t('CNPJ', d.emit.cnpj) +
      t('CPF', d.emit.cpf) +
      t('xNome', texto(d.emit.nome)) +
      t('xFant', texto(d.emit.fantasia)) +
      montarEndereco('enderEmit', d.emit) +
      t('IE', digitos(d.emit.ie)) +
      t('CRT', d.emit.crt),
  )

  const dest = d.dest
    ? bloco(
        'dest',
        (d.dest.cnpj ? t('CNPJ', d.dest.cnpj) : t('CPF', d.dest.cpf)) +
          t('xNome', texto(d.dest.nome)) +
          montarEndereco('enderDest', d.dest) +
          t('indIEDest', indIEDest(d.dest.ie)) +
          t('IE', digitos(d.dest.ie)),
      )
    : ''

  const dets = d.itens
    .map((item, i) => {
      const vUnit = valorUnitario(item.valorUnitario)
      const prod =
        t('cProd', texto(item.codigo)) +
        t('cEAN', 'SEM GTIN') +
        t('xProd', texto(item.descricao)) +
        t('NCM', item.ncm) +
        t('CEST', digitos(item.cest)) +
        t('CFOP', item.cfop) +
        t('uCom', texto(item.unidade)) +
        t('qCom', n4(item.quantidade)) +
        t('vUnCom', vUnit) +
        t('vProd', n2(item.valorTotal)) +
        t('cEANTrib', 'SEM GTIN') +
        t('uTrib', texto(item.unidade)) +
        t('qTrib', n4(item.quantidade)) +
        t('vUnTrib', vUnit) +
        [['vFrete', item.frete], ['vSeg', item.seguro], ['vDesc', item.desconto], ['vOutro', item.outrasDespesas]].map(([tag, v]) => (v ? t(tag as string, n2(v)) : '')).join('') +
        t('indTot', '1')
      const imposto = bloco(
        'imposto',
        montarIcms(item) + montarIpi(item) + montarContribuicao('PIS', item.pis) + montarContribuicao('COFINS', item.cofins) + montarDifal(item) + montarIbsCbs(item),
      )
      return bloco('det', bloco('prod', prod) + imposto + t('vItem', d.totais.vNFTot === undefined ? undefined : n2(item.vItem)), `nItem="${i + 1}"`)
    })
    .join('')

  const transp = bloco('transp', t('modFrete', d.modFrete))
  const infAdic = bloco('infAdic', t('infCpl', texto(d.infAdic)))

  const infNFe = bloco(
    'infNFe',
    bloco('ide', ide) + emit + dest + dets + montarTotais(d) + transp + montarPagamento(d) + infAdic,
    `Id="NFe${d.chave}" versao="4.00"`,
  )

  const infNFeSupl = d.qrCode ? bloco('infNFeSupl', t('qrCode', d.qrCode.url) + t('urlChave', d.qrCode.urlChave)) : ''
  const nfe = bloco('NFe', infNFe + infNFeSupl, 'xmlns="http://www.portalfiscal.inf.br/nfe"')

  const protNFe = bloco(
    'protNFe',
    bloco(
      'infProt',
      t('tpAmb', '2') +
        t('verAplic', 'SANDBOX-TREINAMENTO') +
        t('chNFe', d.chave) +
        t('dhRecbto', d.dhRecbto) +
        t('nProt', d.protocolo) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo),
    ),
    'versao="4.00"',
  )

  const nfeProc = bloco('nfeProc', nfe + protNFe, 'versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${nfeProc}`
}

// ── Eventos da NF-e e da NFC-e (procEventoNFe) ──
export function montarXmlEventoNfe(d: {
  tpEvento: string // 110110, 110111, 110112, 110130, 110131, 2102xx
  nSeqEvento?: number
  descEvento: string // descricao oficial, sem acento
  xEvento?: string // descricao do evento registrado, no retorno
  detalhe: string // tags do detEvento depois do descEvento
  chave: string
  cOrgao: string // UF da chave ou 91 (Ambiente Nacional)
  autor: string // CNPJ ou CPF do emitente (ou do destinatario, na manifestacao)
  dhEvento: string
  protocolo: string
  cstat: string
  xMotivo: string
}): string {
  const nSeq = d.nSeqEvento ?? 1
  const infEvento = bloco(
    'infEvento',
    t('cOrgao', d.cOrgao) +
      t('tpAmb', '2') +
      t(d.autor.length === 11 ? 'CPF' : 'CNPJ', d.autor) +
      t('chNFe', d.chave) +
      t('dhEvento', d.dhEvento) +
      t('tpEvento', d.tpEvento) +
      t('nSeqEvento', nSeq) +
      t('verEvento', '1.00') +
      bloco('detEvento', t('descEvento', d.descEvento) + d.detalhe, 'versao="1.00"'),
    `Id="ID${d.tpEvento}${d.chave}${String(nSeq).padStart(2, '0')}"`,
  )
  const evento = bloco('evento', infEvento, 'xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"')
  const ret = bloco(
    'retEvento',
    bloco(
      'infEvento',
      t('tpAmb', '2') +
        t('verAplic', 'SANDBOX-TREINAMENTO') +
        t('cOrgao', d.cOrgao) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo) +
        t('chNFe', d.chave) +
        t('tpEvento', d.tpEvento) +
        t('xEvento', d.xEvento) +
        t('nSeqEvento', nSeq) +
        t('dhRegEvento', d.dhEvento) +
        t('nProt', d.protocolo),
    ),
    'versao="1.00"',
  )
  const proc = bloco('procEventoNFe', evento + ret, 'versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}

export const detalheCancelamento = (nProt: string, justificativa: string) => t('nProt', nProt) + t('xJust', texto(justificativa))

// Texto fixo do leiauteCCe_v1.00.xsd (a versao sem acentos, tambem prevista no schema).
const COND_USO_CCE =
  'A Carta de Correcao e disciplinada pelo paragrafo 1o-A do art. 7o do Convenio S/N, de 15 de dezembro de 1970 e pode ser utilizada para regularizacao de erro ocorrido na emissao de documento fiscal, desde que o erro nao esteja relacionado com: I - as variaveis que determinam o valor do imposto tais como: base de calculo, aliquota, diferenca de preco, quantidade, valor da operacao ou da prestacao; II - a correcao de dados cadastrais que implique mudanca do remetente ou do destinatario; III - a data de emissao ou de saida.'
export const detalheCartaCorrecao = (correcao: string) => t('xCorrecao', texto(correcao)) + t('xCondUso', COND_USO_CCE)

// Autor do evento: a empresa emitente (tpAutor 1).
const autorEmitente = (cUF: string) => t('cOrgaoAutor', cUF) + t('tpAutor', '1') + t('verAplic', 'SANDBOX-TREINAMENTO')

export function detalheComprovanteEntrega(d: {
  cUF: string
  dhEntrega: string
  documento: string
  nome: string
  latitude?: number
  longitude?: number
  hash: string
  dhHash: string
}): string {
  return (
    autorEmitente(d.cUF) +
    t('dhEntrega', d.dhEntrega) +
    t('nDoc', texto(d.documento)) +
    t('xNome', texto(d.nome)) +
    t('latGPS', d.latitude?.toFixed(6)) +
    t('longGPS', d.longitude?.toFixed(6)) +
    t('hashComprovante', d.hash) +
    t('dhHashComprovante', d.dhHash)
  )
}

export const detalheCancelamentoEntrega = (cUF: string, nProtEvento: string) => autorEmitente(cUF) + t('nProtEvento', nProtEvento)

export const detalheManifestacao = (justificativa?: string) => t('xJust', texto(justificativa))

export const detalheCancelamentoSubstituicao = (cUF: string, nProt: string, justificativa: string, chaveSubstituta: string) =>
  autorEmitente(cUF) + detalheCancelamento(nProt, justificativa) + t('chNFeRef', chaveSubstituta)

// ── Inutilizacao de numeracao (ProcInutNFe) ──
export function montarXmlInutilizacao(d: {
  cUF: string
  ano: number
  cnpj: string
  modelo: string
  serie: string
  numeroInicial: number
  numeroFinal: number
  justificativa: string
  protocolo: string
  dhRecbto: string
  cstat: string
  xMotivo: string
}): string {
  const ano = String(d.ano).padStart(2, '0')
  const nNF = (n: number) => String(n).padStart(9, '0')
  const faixa = t('ano', ano) + t('CNPJ', d.cnpj) + t('mod', d.modelo) + t('serie', d.serie) + t('nNFIni', d.numeroInicial) + t('nNFFin', d.numeroFinal)
  const pedido = bloco(
    'infInut',
    t('tpAmb', '2') + t('xServ', 'INUTILIZAR') + t('cUF', d.cUF) + faixa + t('xJust', texto(d.justificativa)),
    `Id="ID${d.cUF}${ano}${d.cnpj}${d.modelo}${d.serie.padStart(3, '0')}${nNF(d.numeroInicial)}${nNF(d.numeroFinal)}"`,
  )
  const retorno = bloco(
    'infInut',
    t('tpAmb', '2') + t('verAplic', 'SANDBOX-TREINAMENTO') + t('cStat', d.cstat) + t('xMotivo', d.xMotivo) + t('cUF', d.cUF) + faixa + t('dhRecbto', d.dhRecbto) + t('nProt', d.protocolo),
  )
  const proc = bloco('ProcInutNFe', bloco('inutNFe', pedido, 'versao="4.00"') + bloco('retInutNFe', retorno, 'versao="4.00"'), 'versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}

// ── Retorno da consulta de status do servico (NFeStatusServico4) ──
export function montarXmlStatusNfe(d: { cstat: string; xMotivo: string; cUF: string; dhRecbto: string }): string {
  const retorno =
    t('tpAmb', '2') + t('verAplic', 'SANDBOX-TREINAMENTO') + t('cStat', d.cstat) + t('xMotivo', d.xMotivo) + t('cUF', d.cUF) + t('dhRecbto', d.dhRecbto) + t('tMed', '1')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${bloco('retConsStatServ', retorno, 'versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"')}`
}
