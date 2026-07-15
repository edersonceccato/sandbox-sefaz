// ─────────────────────────────────────────────
// Gerador de XML do CT-e (modelo 57) no layout OFICIAL (cteProc).
// Estrutura espelhada de um CT-e real:
//   cteProc > CTe > infCte (ide, compl, emit, rem, exped, receb, dest,
//   vPrest, imp, infCTeNorm) + infCTeSupl(qrCode) + protCTe
// tpAmb = 2 (treinamento). SEM assinatura digital real.
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2, n4, esc } from './base-xml'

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

export interface DadosCteXml {
  chave: string
  cUF: string
  cCT?: string
  cDV?: string
  cfop?: string
  natOp?: string
  serie?: string | number
  numero?: string | number
  dhEmi: string
  tpCTe: string
  tpServico: string
  modal?: string
  cMunEnv?: string
  xMunEnv?: string
  ufEnv?: string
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
  vTPrest: number
  vRec?: number
  componentes?: Array<{ nome: string; valor: number }>
  cstIcms?: string
  vBC?: number
  pICMS?: number
  vICMS?: number
  vCarga?: number
  produtoPredominante?: string
  qCarga?: number
  documentos?: Array<{
    tipo: 'NFE' | 'CTE' | 'NF' | 'OUTROS'
    chave?: string
    numero?: string
    containers?: Array<{ numero: string; lacres?: string[] }>
    unidadeTransporte?: { tipo?: string; id: string; lacres?: string[] }
  }>
  rntrc?: string
  chaveReferenciada?: string
  protocolo: string
  dhRecbto: string
  cstat: string
  xMotivo: string
}

// Monta o bloco de endereco com um nome de tag (enderEmit, enderReme, ...).
function montarEndereco(tag: string, e?: EnderecoXml): string {
  if (!e) return ''
  return bloco(
    tag,
    t('xLgr', e.logradouro) +
      t('nro', e.numero) +
      t('xCpl', e.complemento) +
      t('xBairro', e.bairro) +
      t('cMun', e.codMunicipio) +
      t('xMun', e.municipio) +
      t('CEP', e.cep) +
      t('UF', e.uf) +
      t('cPais', e.cpais ?? '1058') +
      t('xPais', e.pais ?? 'BRASIL'),
  )
}

// Monta um participante (rem/exped/receb/dest) com sua tag de endereco.
function montarParticipante(tag: string, tagEndereco: string, p?: ParticipanteXml): string {
  if (!p) return ''
  const doc = p.cnpj ? t('CNPJ', p.cnpj) : t('CPF', p.cpf)
  return bloco(
    tag,
    doc +
      t('IE', p.ie) +
      t('xNome', p.nome) +
      t('xFant', p.fantasia) +
      t('fone', p.fone) +
      montarEndereco(tagEndereco, p.endereco),
  )
}

export function montarXmlCte(d: DadosCteXml): string {
  const ide =
    t('cUF', d.cUF) +
    t('cCT', d.cCT ?? '00000000') +
    t('CFOP', d.cfop ?? '5353') +
    t('natOp', d.natOp ?? 'PRESTACAO DE SERVICO DE TRANSPORTE') +
    t('mod', '57') +
    t('serie', d.serie ?? '1') +
    t('nCT', d.numero) +
    t('dhEmi', d.dhEmi) +
    t('tpImp', '1') +
    t('tpEmis', '1') +
    t('cDV', d.cDV ?? '0') +
    t('tpAmb', '2') +
    t('tpCTe', d.tpCTe) +
    t('procEmi', '0') +
    t('verProc', 'SANDBOX-TREINAMENTO-1.0') +
    t('cMunEnv', d.cMunEnv) +
    t('xMunEnv', d.xMunEnv) +
    t('UFEnv', d.ufEnv) +
    t('modal', d.modal ?? '01') +
    t('tpServ', d.tpServico) +
    t('cMunIni', d.cMunIni) +
    t('xMunIni', d.xMunIni) +
    t('UFIni', d.ufIni) +
    t('cMunFim', d.cMunFim) +
    t('xMunFim', d.xMunFim) +
    t('UFFim', d.ufFim) +
    t('retira', '0') +
    t('indIEToma', '1')

  const compl = bloco('compl', t('xEmi', d.emit.nome) + t('xObs', d.xObs))

  const emit = bloco(
    'emit',
    t('CNPJ', d.emit.cnpj) +
      t('IE', d.emit.ie) +
      t('xNome', d.emit.nome) +
      t('xFant', d.emit.fantasia) +
      montarEndereco('enderEmit', d.emit.endereco) +
      t('CRT', '3'),
  )

  const rem = montarParticipante('rem', 'enderReme', d.rem)
  const exped = montarParticipante('exped', 'enderExped', d.exped)
  const receb = montarParticipante('receb', 'enderReceb', d.receb)
  const dest = montarParticipante('dest', 'enderDest', d.dest)

  const comps = (d.componentes ?? [])
    .map((c) => bloco('Comp', t('xNome', c.nome) + t('vComp', n2(c.valor))))
    .join('')
  const vPrest = bloco(
    'vPrest',
    t('vTPrest', n2(d.vTPrest)) + t('vRec', n2(d.vRec ?? d.vTPrest)) + comps,
  )

  const imp = bloco(
    'imp',
    bloco(
      'ICMS',
      bloco(
        'ICMS00',
        t('CST', d.cstIcms ?? '00') +
          t('vBC', n2(d.vBC ?? d.vTPrest)) +
          t('pICMS', n2(d.pICMS ?? 0)) +
          t('vICMS', n2(d.vICMS ?? 0)),
      ),
    ) + t('vTotTrib', n2(d.vICMS ?? 0)),
  )

  // Container = infUnidCarga (tpUnidCarga=1). Unidade de transporte = infUnidTransp.
  const montarUnidades = (doc: NonNullable<DadosCteXml['documentos']>[number]): string => {
    const unidCarga = (doc.containers ?? [])
      .map((c) =>
        bloco(
          'infUnidCarga',
          t('tpUnidCarga', '1') +
            t('idUnidCarga', c.numero) +
            (c.lacres ?? []).map((l) => bloco('lacUnidCarga', t('nLacre', l))).join(''),
        ),
      )
      .join('')
    const unidTransp = doc.unidadeTransporte
      ? bloco(
          'infUnidTransp',
          t('tpUnidTransp', doc.unidadeTransporte.tipo ?? '1') +
            t('idUnidTransp', doc.unidadeTransporte.id) +
            (doc.unidadeTransporte.lacres ?? []).map((l) => bloco('lacUnidTransp', t('nLacre', l))).join(''),
        )
      : ''
    return unidCarga + unidTransp
  }

  // Documentos transportados (NF-e por chave, ou generico) + container/lacre.
  const infDoc = (d.documentos ?? [])
    .map((doc) => {
      const unidades = montarUnidades(doc)
      if (doc.tipo === 'NFE') return bloco('infNFe', t('chave', doc.chave) + unidades)
      if (doc.tipo === 'CTE') return bloco('infDCTe', t('chave', doc.chave) + unidades)
      return bloco('infNF', t('nDoc', doc.numero) + unidades)
    })
    .join('')

  const infCTeNorm = bloco(
    'infCTeNorm',
    bloco(
      'infCarga',
      t('vCarga', n2(d.vCarga ?? d.vTPrest)) +
        t('proPred', d.produtoPredominante ?? 'OUTROS') +
        bloco('infQ', t('cUnid', '01') + t('tpMed', 'PESO BRUTO') + t('qCarga', n4(d.qCarga ?? 0))) +
        t('vCargaAverb', n2(d.vCarga ?? d.vTPrest)),
    ) +
      bloco('infDoc', infDoc) +
      bloco('infModal', bloco('rodo', t('RNTRC', d.rntrc ?? '00000000')), 'versaoModal="4.00"'),
  )

  const qrCode =
    `https://nfe.fazenda.sp.gov.br/CTeConsulta/qrCode?chCTe=${d.chave}&tpAmb=2`
  const infCTeSupl = bloco('infCTeSupl', `<qrCodCTe><![CDATA[${qrCode}]]></qrCodCTe>`)

  const infCte = bloco(
    'infCte',
    ide + compl + emit + rem + exped + receb + dest + vPrest + imp + infCTeNorm,
    `Id="CTe${d.chave}" versao="4.00"`,
  )

  const cte = bloco(
    'CTe',
    infCte + infCTeSupl,
    'xmlns="http://www.portalfiscal.inf.br/cte"',
  )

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

  const cteProc = bloco(
    'cteProc',
    cte + protCTe,
    'versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte"',
  )

  return `${CABECALHO_XML}\n${AVISO_XML}\n${cteProc}`
}

// ── Evento de cancelamento do CT-e (procEventoCTe, tpEvento 110111) ──
export function montarXmlEventoCancelamentoCte(d: {
  chave: string
  cOrgao: string
  cnpj?: string
  dhEvento: string
  nSeqEvento?: number
  nProtCancelado: string
  justificativa: string
  nProtEvento: string
  cstat: string
  xMotivo: string
}): string {
  const seq = d.nSeqEvento ?? 1
  const id = `ID110111${d.chave}${String(seq).padStart(2, '0')}`
  const infEvento = bloco(
    'infEvento',
    t('cOrgao', d.cOrgao) +
      t('tpAmb', '2') +
      t('CNPJ', d.cnpj) +
      t('chCTe', d.chave) +
      t('dhEvento', d.dhEvento) +
      t('tpEvento', '110111') +
      t('nSeqEvento', seq) +
      bloco(
        'detEvento',
        bloco(
          'evCancCTe',
          t('descEvento', 'Cancelamento') + t('nProt', d.nProtCancelado) + t('xJust', d.justificativa),
        ),
        'versaoEvento="4.00"',
      ),
    `Id="${id}"`,
  )
  const eventoCTe = bloco('eventoCTe', infEvento, 'xmlns="http://www.portalfiscal.inf.br/cte" versao="4.00"')
  const retEventoCTe = bloco(
    'retEventoCTe',
    bloco(
      'infEvento',
      t('tpAmb', '2') +
        t('verAplic', 'SANDBOX-TREINAMENTO') +
        t('cOrgao', d.cOrgao) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo) +
        t('chCTe', d.chave) +
        t('tpEvento', '110111') +
        t('xEvento', 'Cancelamento') +
        t('nSeqEvento', seq) +
        t('dhRegEvento', d.dhEvento) +
        t('nProt', d.nProtEvento),
    ),
    'versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte"',
  )
  const proc = bloco(
    'procEventoCTe',
    eventoCTe + retEventoCTe,
    'versao="4.00" xmlns="http://www.portalfiscal.inf.br/cte"',
  )
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}
