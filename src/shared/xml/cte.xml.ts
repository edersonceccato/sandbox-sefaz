// ─────────────────────────────────────────────
// Gerador de XML do CT-e (modelo 57) no layout OFICIAL (cteProc).
// Estrutura espelhada de um CT-e real:
//   cteProc > CTe > infCte (ide, compl, emit, rem, exped, receb, dest,
//   vPrest, imp, infCTeNorm) + infCTeSupl(qrCode) + protCTe
// tpAmb = 2 (treinamento). SEM assinatura digital real.
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2, n4 } from './base-xml'
import { CODIGO_UF } from '../utils/uf'

// Endereco generico usado por emit/rem/dest/etc.
export interface EnderecoXml {
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
  codMunicipio?: string
  municipio?: string
  cep?: string
  uf?: string
  cpais?: string
  pais?: string
  fone?: string
}

// Participante (emitente/remetente/destinatario/...).
export interface ParticipanteXml {
  cnpj?: string
  cpf?: string
  ie?: string
  nome?: string
  fantasia?: string
  fone?: string
  endereco?: EnderecoXml
}

// Grupo do ICMS ja resolvido pelo service (base, aliquota e valor coerentes entre si).
export interface IcmsCteXml {
  cst: string // 00, 20, 40, 41, 51, 60, 90 ou SN (Simples Nacional)
  outraUf?: boolean // CST 90 com inicio em UF diversa da do emitente -> ICMSOutraUF
  pRedBC?: number
  vBC: number
  pICMS: number
  vICMS: number
}

export interface DadosCteXml {
  chave: string
  cUF: string
  cCT: string
  cDV: string
  cfop: string
  natOp?: string
  serie: string | number
  numero?: string | number
  dhEmi: string
  tpCTe: string
  tpServico: string
  cMunIni?: string
  xMunIni?: string
  ufIni?: string
  cMunFim?: string
  xMunFim?: string
  ufFim?: string
  xObs?: string
  emit: ParticipanteXml
  rem?: ParticipanteXml
  exped?: ParticipanteXml
  receb?: ParticipanteXml
  dest?: ParticipanteXml
  // Tomador ja resolvido. toma: 0=rem 1=exped 2=receb 3=dest (toma3) 4=outros (toma4)
  toma: string
  tomador?: ParticipanteXml
  indIEToma: string
  vTPrest: number
  vRec: number
  componentes?: Array<{ nome: string; valor: number }>
  icms: IcmsCteXml
  vCarga?: number
  produtoPredominante?: string
  qCarga?: number
  documentos?: Array<{
    tipo: 'NFE' | 'CTE' | 'NF' | 'OUTROS'
    chave?: string
    numero?: string
    serie?: string
    dataEmissao?: string
    valor?: number
    cfop?: string
    containers?: Array<{ numero: string; lacres?: string[] }>
    unidadeTransporte?: { tipo?: string; id: string; lacres?: string[] }
  }>
  rntrc?: string
  chaveReferenciada?: string
  // So no CT-e Simplificado (tpCTe 5 e 6): as entregas (grupo det) e a troca de tomador na substituicao.
  entregas?: EntregaXml[]
  alteraTomador?: boolean
  protocolo: string
  dhRecbto: string
  cstat: string
  xMotivo: string
}

// Entrega do CT-e Simplificado (NT 2024.002, grupo det).
export interface EntregaXml {
  origem: { codMunicipio: string; municipio: string }
  destino: { codMunicipio: string; municipio: string }
  valor: number
  valorReceber: number
  componentes?: Array<{ nome: string; valor: number }>
  nfes?: string[]
  ctesAnteriores?: Array<{ chave: string; tpPrest: string; nfes?: string[] }>
}

// Texto no tipo TString do leiaute: so caracteres ate 0xFF, sem quebra de linha
// nem espaco nas pontas, cortado no tamanho maximo da tag.
export function textoCte(valor: string | undefined, max: number): string {
  return (valor ?? '')
    .replace(/[\u2012-\u2015]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^ -\u00ff]+/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
    .slice(0, max)
    .trim()
}
export const tx = (nome: string, valor: string | undefined, max: number) => t(nome, textoCte(valor, max))

export const digitos = (v?: string) => (v ?? '').replace(/\D/g, '')
const tIe = (ie?: string) => t('IE', (ie ?? '').trim().toUpperCase() === 'ISENTO' ? 'ISENTO' : digitos(ie))

// QR Code: endereco publicado pelo autorizador de cada UF (homologacao), conforme
// https://dfe-portal.svrs.rs.gov.br/CTe/Servicos. As demais UFs usam a SVRS.
const QR_SVSP = 'https://homologacao.nfe.fazenda.sp.gov.br/CTeConsulta/qrCode'
const QR_POR_UF: Record<string, string> = {
  SP: QR_SVSP, AP: QR_SVSP, PE: QR_SVSP, RR: QR_SVSP,
  MG: 'https://portalcte.fazenda.mg.gov.br/portalcte/sistema/qrcode.xhtml',
  MS: 'http://www.dfe.ms.gov.br/cte/qrcode',
  MT: 'https://homologacao.sefaz.mt.gov.br/cte/qrcode',
  PR: 'http://www.fazenda.pr.gov.br/cte/qrcode',
}
export function urlQrCodeCte(d: Pick<DadosCteXml, 'chave' | 'emit'>): string {
  const base = QR_POR_UF[(d.emit.endereco?.uf ?? 'SP').toUpperCase()] ?? 'https://dfe-portal.svrs.rs.gov.br/cte/qrCode'
  return `${base}?chCTe=${d.chave}&tpAmb=2`
}

// Endereco do emitente (TEndeEmi: com fone, sem pais) ou dos demais (TEndereco: com pais, sem fone).
function montarEndereco(tag: string, e?: EnderecoXml, fone?: string): string {
  if (!e) return ''
  const uf = e.uf?.toUpperCase()
  const exterior = uf === 'EX'
  const emitente = tag === 'enderEmit'
  return bloco(
    tag,
    tx('xLgr', e.logradouro, emitente ? 60 : 255) +
      tx('nro', e.numero, 60) +
      tx('xCpl', e.complemento, 60) +
      tx('xBairro', e.bairro, 60) +
      t('cMun', exterior ? '9999999' : digitos(e.codMunicipio)) +
      tx('xMun', exterior ? 'EXTERIOR' : e.municipio, 60) +
      t('CEP', digitos(e.cep)) +
      t('UF', uf) +
      (emitente ? t('fone', digitos(e.fone ?? fone)) : exterior ? '' : t('cPais', '1058') + t('xPais', 'BRASIL')),
  )
}

// Campos de um participante (rem/exped/receb/dest/toma4). Expedidor, recebedor
// e destinatario nao tem xFant no leiaute.
export function camposParticipante(p: ParticipanteXml, tagEndereco: string, comFantasia: boolean): string {
  return (
    (p.cnpj ? t('CNPJ', p.cnpj) : t('CPF', p.cpf)) +
    tIe(p.ie) +
    tx('xNome', p.nome, 60) +
    (comFantasia ? tx('xFant', p.fantasia, 60) : '') +
    t('fone', digitos(p.fone)) +
    montarEndereco(tagEndereco, p.endereco)
  )
}
const montarParticipante = (tag: string, tagEndereco: string, p?: ParticipanteXml): string =>
  p ? bloco(tag, camposParticipante(p, tagEndereco, tag === 'rem')) : ''

// Um grupo por CST, como no leiaute (choice do TImp).
export function montarIcms(i: IcmsCteXml): string {
  const cst = t('CST', i.cst)
  const valores = t('vBC', n2(i.vBC)) + t('pICMS', n2(i.pICMS)) + t('vICMS', n2(i.vICMS))
  const reducao = i.pRedBC ? t('pRedBC', n2(i.pRedBC)) : ''
  if (i.cst === 'SN') return bloco('ICMSSN', t('CST', '90') + t('indSN', '1'))
  if (['40', '41', '51'].includes(i.cst)) return bloco('ICMS45', cst)
  if (i.cst === '20') return bloco('ICMS20', cst + reducao + valores)
  if (i.cst === '60') return bloco('ICMS60', cst + t('vBCSTRet', n2(i.vBC)) + t('vICMSSTRet', n2(i.vICMS)) + t('pICMSSTRet', n2(i.pICMS)))
  if (i.cst === '90' && i.outraUf) {
    return bloco(
      'ICMSOutraUF',
      cst + (i.pRedBC ? t('pRedBCOutraUF', n2(i.pRedBC)) : '') + t('vBCOutraUF', n2(i.vBC)) + t('pICMSOutraUF', n2(i.pICMS)) + t('vICMSOutraUF', n2(i.vICMS)),
    )
  }
  if (i.cst === '90') return bloco('ICMS90', cst + reducao + valores)
  return bloco('ICMS00', cst + valores)
}

// IBS/CBS (NT 2025.001 e 2026.002): em homologacao o grupo e obrigatorio para CRT=3
// (rejeicao 310) e nao e exigido do Simples Nacional. Tributacao integral (000/000001).
// Aliquotas de teste e vTotDFe sem IBS/CBS ate 28/02/2027 (NT 2027.001).
// A base exclui o ICMS (LC 214/2025, art. 12, par. 2, V).
const periodoDeTeste = (dhEmi: string) => dhEmi.slice(0, 10) < '2027-03-01'
const icmsDaBase = (i: IcmsCteXml) => (i.cst === '60' ? 0 : i.vICMS)

function calcularIbsCbs(dhEmi: string, vBC: number) {
  const [pUF, pMun, pCBS] = periodoDeTeste(dhEmi) ? [0.1, 0, 0.9] : [0.05, 0.05, 10.4]
  const valor = (p: number) => Number(n2((vBC * p) / 100))
  return { vBC, pUF, pMun, pCBS, vUF: valor(pUF), vMun: valor(pMun), vIBS: valor(pUF) + valor(pMun), vCBS: valor(pCBS) }
}

const blocoIbsCbs = (c: ReturnType<typeof calcularIbsCbs>) =>
  bloco(
    'IBSCBS',
    t('CST', '000') +
      t('cClassTrib', '000001') +
      bloco(
        'gIBSCBS',
        t('vBC', n2(c.vBC)) +
          bloco('gIBSUF', t('pIBSUF', n2(c.pUF)) + t('vIBSUF', n2(c.vUF))) +
          bloco('gIBSMun', t('pIBSMun', n2(c.pMun)) + t('vIBSMun', n2(c.vMun))) +
          t('vIBS', n2(c.vIBS)) +
          bloco('gCBS', t('pCBS', n2(c.pCBS)) + t('vCBS', n2(c.vCBS))),
      ),
  )

export function montarIbsCbs(d: DadosCteXml): string {
  if (d.icms.cst === 'SN') return ''
  const c = calcularIbsCbs(d.dhEmi, d.vTPrest - icmsDaBase(d.icms))
  return blocoIbsCbs(c) + t('vTotDFe', n2(periodoDeTeste(d.dhEmi) ? d.vTPrest : d.vTPrest + c.vIBS + c.vCBS))
}

type DocumentoXml = NonNullable<DadosCteXml['documentos']>[number]

// Container = infUnidCarga (tpUnidCarga=1). No leiaute, ou os containers ficam direto
// no documento, ou dentro da unidade de transporte (infUnidTransp) que os leva.
function montarUnidades(doc: DocumentoXml): string {
  const lacres = (tag: string, l?: string[]) => (l ?? []).map((n) => bloco(tag, tx('nLacre', n, 20))).join('')
  const unidCarga = (doc.containers ?? [])
    .map((c) => bloco('infUnidCarga', t('tpUnidCarga', '1') + tx('idUnidCarga', c.numero, 20) + lacres('lacUnidCarga', c.lacres)))
    .join('')
  const u = doc.unidadeTransporte
  if (!u) return unidCarga
  return bloco('infUnidTransp', t('tpUnidTransp', u.tipo ?? '1') + tx('idUnidTransp', u.id, 20) + lacres('lacUnidTransp', u.lacres) + unidCarga)
}

// Documentos transportados: NF-e por chave, NF em papel ou outros.
function montarInfDoc(d: DadosCteXml): string {
  return (d.documentos ?? [])
    .map((doc) => {
      const unidades = montarUnidades(doc)
      const dEmi = doc.dataEmissao ?? d.dhEmi.slice(0, 10)
      if (doc.tipo === 'NFE') return bloco('infNFe', t('chave', doc.chave) + unidades)
      if (doc.tipo === 'NF') {
        const zero = ['vBC', 'vICMS', 'vBCST', 'vST'].map((tag) => t(tag, '0.00')).join('')
        return bloco(
          'infNF',
          t('mod', '01') + tx('serie', doc.serie ?? '1', 3) + tx('nDoc', doc.numero, 20) + t('dEmi', dEmi) + zero + t('vProd', n2(doc.valor)) + t('vNF', n2(doc.valor)) + t('nCFOP', doc.cfop) + unidades,
        )
      }
      if (doc.tipo === 'OUTROS') {
        return bloco('infOutros', t('tpDoc', '99') + t('descOutros', 'OUTROS') + tx('nDoc', doc.numero, 20) + t('dEmi', dEmi) + (doc.valor ? t('vDocFisc', n2(doc.valor)) : '') + unidades)
      }
      return ''
    })
    .join('')
}

// CT-e informados: documento anterior (subcontratacao/redespacho) ou CT-e multimodal.
// O emissor do documento anterior tem o CNPJ base do tomador (regra 745), dai IE e nome.
function montarDocAnt(d: DadosCteXml): string {
  const chaves = (d.documentos ?? []).filter((doc) => doc.tipo === 'CTE').map((doc) => doc.chave ?? '')
  if (d.tpServico === '4' || !chaves.length) return ''
  const porEmissor = new Map<string, string[]>()
  for (const c of chaves) porEmissor.set(c.slice(6, 20), [...(porEmissor.get(c.slice(6, 20)) ?? []), c])
  const grupos = [...porEmissor].map(([cnpj, lista]) =>
    bloco(
      'emiDocAnt',
      t('CNPJ', cnpj) +
        t('IE', digitos(d.tomador?.ie)) +
        t('UF', siglaUf(lista[0].slice(0, 2))) +
        tx('xNome', d.tomador?.nome, 60) +
        bloco('idDocAnt', lista.map((c) => bloco('idDocAntEle', t('chCTe', c))).join('')),
    ),
  )
  return bloco('docAnt', grupos.join(''))
}
const siglaUf = (cUF: string) => Object.keys(CODIGO_UF).find((uf) => CODIGO_UF[uf] === cUF)

// ── Partes iguais no CT-e, no CT-e Simplificado e no CT-e OS ──

export const naturezaCte = (d: DadosCteXml) => textoCte(d.natOp, 60) || 'PRESTACAO DE SERVICO DE TRANSPORTE'

// Comeco do ide, ate tpServ.
export function camposIde(d: DadosCteXml, modelo: '57' | '67'): string {
  const end = d.emit.endereco
  return (
    t('cUF', d.cUF) +
    t('cCT', d.cCT) +
    t('CFOP', d.cfop) +
    t('natOp', naturezaCte(d)) +
    t('mod', modelo) +
    t('serie', d.serie) +
    t('nCT', d.numero) +
    t('dhEmi', d.dhEmi) +
    t('tpImp', '1') +
    t('tpEmis', '1') +
    t('cDV', d.cDV) +
    t('tpAmb', '2') +
    t('tpCTe', d.tpCTe) +
    t('procEmi', '0') +
    t('verProc', 'SANDBOX-1.0') +
    // Municipio de envio = municipio do emitente
    t('cMunEnv', digitos(end?.codMunicipio)) +
    tx('xMunEnv', end?.municipio, 60) +
    t('UFEnv', end?.uf?.toUpperCase()) +
    t('modal', '01') +
    t('tpServ', d.tpServico)
  )
}

export const montarEmit = (d: DadosCteXml) =>
  bloco(
    'emit',
    t('CNPJ', d.emit.cnpj) +
      tIe(d.emit.ie) +
      tx('xNome', d.emit.nome, 60) +
      tx('xFant', d.emit.fantasia, 60) +
      montarEndereco('enderEmit', d.emit.endereco, d.emit.fone) +
      t('CRT', d.icms.cst === 'SN' ? '1' : '3'),
  )

export const montarComponentes = (componentes: DadosCteXml['componentes']) =>
  (componentes ?? []).map((c) => bloco('Comp', tx('xNome', c.nome, 15) + t('vComp', n2(c.valor)))).join('')

// Documento completo com o protocolo: cteProc > CTe, cteSimpProc > CTeSimp ou cteOSProc > CTeOS.
export function montarProcCte(d: DadosCteXml, tagProc: string, tagCte: string, conteudo: string, atributos = ''): string {
  const infCte = bloco('infCte', conteudo, `Id="CTe${d.chave}" versao="4.00"`)
  const infCTeSupl = bloco('infCTeSupl', `<qrCodCTe><![CDATA[${urlQrCodeCte(d)}]]></qrCodCTe>`)
  const cte = bloco(tagCte, infCte + infCTeSupl, `xmlns="http://www.portalfiscal.inf.br/cte"${atributos}`)
  const protCTe = bloco(
    'protCTe',
    bloco(
      'infProt',
      t('tpAmb', '2') +
        t('verAplic', 'SANDBOX-TREINAMENTO') +
        t('chCTe', d.chave) +
        t('dhRecbto', d.dhRecbto) +
        t('nProt', d.protocolo) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo),
      `Id="CTe${d.protocolo}"`,
    ),
    'versao="4.00"',
  )
  return `${CABECALHO_XML}\n${AVISO_XML}\n${bloco(tagProc, cte + protCTe, 'versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte"')}`
}

// tpMed e texto livre no CT-e e codigo (02 = Peso Bruto da NF-e) no Simplificado.
const montarInfCarga = (d: DadosCteXml, tpMed = 'PESO BRUTO') =>
  bloco(
    'infCarga',
    t('vCarga', n2(d.vCarga ?? d.vTPrest)) +
      (tx('proPred', d.produtoPredominante, 60) || t('proPred', 'OUTROS')) +
      bloco('infQ', t('cUnid', '01') + t('tpMed', tpMed) + t('qCarga', n4(d.qCarga ?? 0))) +
      t('vCargaAverb', n2(d.vCarga ?? d.vTPrest)),
  )
const montarRodo = (d: DadosCteXml) => bloco('infModal', bloco('rodo', t('RNTRC', (d.rntrc ?? '').trim())), 'versaoModal="4.00"')

export function montarXmlCte(d: DadosCteXml): string {
  const ide = bloco(
    'ide',
    camposIde(d, '57') +
      t('cMunIni', d.ufIni === 'EX' ? '9999999' : digitos(d.cMunIni)) +
      tx('xMunIni', d.ufIni === 'EX' ? 'EXTERIOR' : d.xMunIni, 60) +
      t('UFIni', d.ufIni) +
      t('cMunFim', d.ufFim === 'EX' ? '9999999' : digitos(d.cMunFim)) +
      tx('xMunFim', d.ufFim === 'EX' ? 'EXTERIOR' : d.xMunFim, 60) +
      t('UFFim', d.ufFim) +
      t('retira', '0') +
      t('indIEToma', d.indIEToma) +
      (d.toma === '4' && d.tomador
        ? bloco('toma4', t('toma', '4') + camposParticipante(d.tomador, 'enderToma', true))
        : bloco('toma3', t('toma', d.toma))),
  )

  const compl = bloco('compl', tx('xObs', d.xObs, 2000))

  const participantes =
    montarParticipante('rem', 'enderReme', d.rem) +
    montarParticipante('exped', 'enderExped', d.exped) +
    montarParticipante('receb', 'enderReceb', d.receb) +
    montarParticipante('dest', 'enderDest', d.dest)

  const vPrest = bloco('vPrest', t('vTPrest', n2(d.vTPrest)) + t('vRec', n2(d.vRec)) + montarComponentes(d.componentes))

  const imp = bloco('imp', bloco('ICMS', montarIcms(d.icms)) + t('vTotTrib', n2(d.icms.vICMS)) + montarIbsCbs(d))

  // Complementar (tpCTe=1) leva so a chave do CT-e complementado; Normal e
  // Substituto levam o grupo infCTeNorm (o Substituto com infCteSub).
  const multimodal = (d.documentos ?? []).filter((doc) => doc.tipo === 'CTE')
  const conteudo =
    d.tpCTe === '1'
      ? bloco('infCteComp', t('chCTe', d.chaveReferenciada))
      : bloco(
          'infCTeNorm',
          montarInfCarga(d) +
            bloco('infDoc', montarInfDoc(d)) +
            montarDocAnt(d) +
            montarRodo(d) +
            (d.tpCTe === '3' ? bloco('infCteSub', t('chCte', d.chaveReferenciada) + (d.alteraTomador ? t('indAlteraToma', '1') : '')) : '') +
            (d.tpServico === '4'
              ? bloco('infServVinc', multimodal.map((m) => bloco('infCTeMultimodal', t('chCTeMultimodal', m.chave))).join(''))
              : ''),
        )

  return montarProcCte(d, 'cteProc', 'CTe', ide + compl + montarEmit(d) + participantes + vPrest + imp + conteudo)
}

// ── CT-e Simplificado (NT 2024.002 v1.05; IBS/CBS por entrega e totais da NT 2026.004) ──
export function montarXmlCteSimplificado(d: DadosCteXml): string {
  const entregas = d.entregas ?? []
  const municipio = (sufixo: 'Ini' | 'Fim', m: EntregaXml['origem'], exterior: boolean) =>
    t(`cMun${sufixo}`, exterior ? '9999999' : digitos(m.codMunicipio)) + tx(`xMun${sufixo}`, exterior ? 'EXTERIOR' : m.municipio, 60)

  // O ICMS e um so para o documento: sai da base do IBS/CBS de cada entrega na proporcao
  // do valor dela, e a ultima leva a diferenca de arredondamento.
  let icmsRestante = icmsDaBase(d.icms)
  const tributos = entregas.map((e, i) => {
    const icms = i === entregas.length - 1 ? icmsRestante : Number(n2(d.vTPrest ? (icmsDaBase(d.icms) * e.valor) / d.vTPrest : 0))
    icmsRestante -= icms
    return calcularIbsCbs(d.dhEmi, Number(n2(e.valor - icms)))
  })
  const soma = (campo: 'vBC' | 'vUF' | 'vMun' | 'vIBS' | 'vCBS') => tributos.reduce((total, c) => total + c[campo], 0)
  const comIbsCbs = d.icms.cst !== 'SN'

  const det = entregas
    .map((e, i) =>
      bloco(
        'det',
        municipio('Ini', e.origem, d.ufIni === 'EX') +
          municipio('Fim', e.destino, d.ufFim === 'EX') +
          t('vPrest', n2(e.valor)) +
          t('vRec', n2(e.valorReceber)) +
          montarComponentes(e.componentes) +
          (comIbsCbs ? blocoIbsCbs(tributos[i]) : '') +
          (e.nfes ?? []).map((chave) => bloco('infNFe', t('chNFe', chave))).join('') +
          (e.ctesAnteriores ?? [])
            .map((c) => bloco('infDocAnt', t('chCTe', c.chave) + t('tpPrest', c.tpPrest) + (c.nfes ?? []).map((n) => bloco('infNFeTranspParcial', t('chNFe', n))).join('')))
            .join(''),
        `nItem="${i + 1}"`,
      ),
    )
    .join('')

  const zerados = t('vDif', '0.00') + t('vDevTrib', '0.00')
  const total = bloco(
    'total',
    t('vTPrest', n2(d.vTPrest)) +
      t('vTRec', n2(d.vRec)) +
      (comIbsCbs
        ? bloco(
            'IBSCBSTot',
            t('vBCIBSCBS', n2(soma('vBC'))) +
              bloco(
                'gIBS',
                bloco('gIBSUF', zerados + t('vIBSUF', n2(soma('vUF')))) + bloco('gIBSMun', zerados + t('vIBSMun', n2(soma('vMun')))) + t('vIBS', n2(soma('vIBS'))),
              ) +
              bloco('gCBS', zerados + t('vCBS', n2(soma('vCBS')))),
          ) + t('vTotDFe', n2(periodoDeTeste(d.dhEmi) ? d.vTPrest : d.vTPrest + soma('vIBS') + soma('vCBS')))
        : ''),
  )

  return montarProcCte(
    d,
    'cteSimpProc',
    'CTeSimp',
    bloco('ide', camposIde(d, '57') + t('UFIni', d.ufIni) + t('UFFim', d.ufFim) + t('retira', '0')) +
      bloco('compl', tx('xObs', d.xObs, 2000)) +
      montarEmit(d) +
      bloco('toma', t('toma', d.toma) + t('indIEToma', d.indIEToma) + (d.tomador ? camposParticipante(d.tomador, 'enderToma', false) : '')) +
      montarInfCarga(d, '02') +
      det +
      montarRodo(d) +
      (d.tpCTe === '6' ? bloco('infCteSub', t('chCte', d.chaveReferenciada) + (d.alteraTomador ? t('indAlteraToma', '1') : '')) : '') +
      bloco('imp', bloco('ICMS', montarIcms(d.icms)) + t('vTotTrib', n2(d.icms.vICMS))) +
      total,
  )
}

// ── Evento do CT-e/CT-e OS (procEventoCTe). "detalhe" e o conteudo da tag do evento. ──
export interface EventoCteXml {
  chave: string
  autor: string // CNPJ ou CPF
  dhEvento: string
  tpEvento: string
  nSeqEvento: number
  tag: string // ex.: evCancCTe
  descricao: string // descEvento
  detalhe: string
  nProtEvento: string
  cstat: string
  xMotivo: string
}

export function montarXmlEventoCte(d: EventoCteXml): string {
  const cOrgao = d.chave.slice(0, 2)
  const id = `ID${d.tpEvento}${d.chave}${String(d.nSeqEvento).padStart(3, '0')}` // nSeqEvento com 3 digitos no leiaute 4.00
  const infEvento = bloco(
    'infEvento',
    t('cOrgao', cOrgao) +
      t('tpAmb', '2') +
      t(d.autor.length === 11 ? 'CPF' : 'CNPJ', d.autor) +
      t('chCTe', d.chave) +
      t('dhEvento', d.dhEvento) +
      t('tpEvento', d.tpEvento) +
      t('nSeqEvento', d.nSeqEvento) +
      bloco('detEvento', bloco(d.tag, t('descEvento', d.descricao) + d.detalhe), 'versaoEvento="4.00"'),
    `Id="${id}"`,
  )
  const eventoCTe = bloco('eventoCTe', infEvento, 'xmlns="http://www.portalfiscal.inf.br/cte" versao="4.00"')
  const retEventoCTe = bloco(
    'retEventoCTe',
    bloco(
      'infEvento',
      t('tpAmb', '2') +
        t('verAplic', 'SANDBOX-TREINAMENTO') +
        t('cOrgao', cOrgao) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo) +
        t('chCTe', d.chave) +
        t('tpEvento', d.tpEvento) +
        t('xEvento', d.descricao) +
        t('nSeqEvento', d.nSeqEvento) +
        t('dhRegEvento', d.dhEvento) +
        t('nProt', d.nProtEvento),
    ),
    'versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte"',
  )
  const proc = bloco('procEventoCTe', eventoCTe + retEventoCTe, 'versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}

// Condicao de uso da carta de correcao: texto fixo do leiaute (evCCeCTe_v4.00.xsd).
const COND_USO_CCE =
  'A Carta de Correção é disciplinada pelo Art. 58-B do CONVÊNIO/SINIEF 06/89: Fica permitida a utilização de carta de correção, para regularização de erro ocorrido na emissão de documentos fiscais relativos à prestação de serviço de transporte, desde que o erro não esteja relacionado com: I - as variáveis que determinam o valor do imposto tais como: base de cálculo, alíquota, diferença de preço, quantidade, valor da prestação;II - a correção de dados cadastrais que implique mudança do emitente, tomador, remetente ou do destinatário;III - a data de emissão ou de saída.'

// Conteudo de cada evento, na ordem do leiaute.
export const detalheCancelamento = (nProt: string, justificativa: string) => t('nProt', nProt) + tx('xJust', justificativa, 255)
export const detalheCartaCorrecao = (correcoes: Array<{ grupo: string; campo: string; valor: string; item?: number }>) =>
  correcoes
    .map((c) =>
      bloco('infCorrecao', tx('grupoAlterado', c.grupo, 20) + tx('campoAlterado', c.campo, 20) + tx('valorAlterado', c.valor, 500) + (c.item ? t('nroItemAlterado', String(c.item).padStart(2, '0')) : '')),
    )
    .join('') + t('xCondUso', COND_USO_CCE)
export const detalheComprovanteEntrega = (d: {
  nProt: string
  dhEntrega: string
  documento: string
  nome: string
  latitude?: number
  longitude?: number
  hash: string
  dhHash: string
  nfes: string[]
}) =>
  t('nProt', d.nProt) +
  t('dhEntrega', d.dhEntrega) +
  tx('nDoc', d.documento, 20) +
  tx('xNome', d.nome, 60) +
  (d.latitude === undefined ? '' : t('latitude', d.latitude.toFixed(6))) +
  (d.longitude === undefined ? '' : t('longitude', d.longitude.toFixed(6))) +
  t('hashEntrega', d.hash) +
  t('dhHashEntrega', d.dhHash) +
  d.nfes.map((chave) => bloco('infEntrega', t('chNFe', chave))).join('')
export const detalheCancelamentoComprovante = (nProt: string, nProtCE: string) => t('nProt', nProt) + t('nProtCE', nProtCE)
export const detalheDesacordo = (observacao: string) => t('indDesacordoOper', '1') + tx('xObs', observacao, 255)
export const detalheCancelamentoDesacordo = (nProtEvPrestDes: string) => t('nProtEvPrestDes', nProtEvPrestDes)

// ── Retorno da consulta de status do servico (retConsStatServCTe, MOC 4.6) ──
export function montarXmlStatusCte(d: { cUF: string; cstat: string; xMotivo: string; dhRecbto: string }): string {
  const ret = bloco(
    'retConsStatServCTe',
    t('tpAmb', '2') + t('verAplic', 'SANDBOX-TREINAMENTO') + t('cStat', d.cstat) + t('xMotivo', d.xMotivo) + t('cUF', d.cUF) + t('dhRecbto', d.dhRecbto) + t('tMed', 1),
    'versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte"',
  )
  return `${CABECALHO_XML}\n${AVISO_XML}\n${ret}`
}
