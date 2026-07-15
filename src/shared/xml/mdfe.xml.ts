// ─────────────────────────────────────────────
// Gerador de XML do MDF-e (modelo 58) no layout OFICIAL (mdfeProc).
// Espelhado de um MDF-e real: ide (infMunCarrega, infPercurso, dhIniViagem),
// emit, infModal>rodo>infANTT (RNTRC, infCIOT, valePed, infContratante),
// veicTracao (placa, prop, condutor), infDoc>infMunDescarga>infCTe,
// seg, prodPred, tot + infMDFeSupl(qrCode) + protMDFe.
// tpAmb = 2 (treinamento).
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2, n4 } from './base-xml'
import { EnderecoXml } from './cte.xml'

export interface DadosMdfeXml {
  chave: string
  cUF: string
  cMDF?: string
  cDV?: string
  serie?: string | number
  numero?: string | number
  modal?: string
  dhEmi: string
  ufIni: string
  ufFim: string
  cMunCarrega?: string
  xMunCarrega?: string
  percurso?: string[] // UFs de percurso
  dhIniViagem?: string
  emit: {
    cnpj?: string
    ie?: string
    nome?: string
    fantasia?: string
    email?: string
    endereco?: EnderecoXml
  }
  rntrc?: string
  ciot?: string
  ciotCnpj?: string
  valePedagio?: {
    cnpjForn?: string
    cnpjPg?: string
    nCompra?: string
    valor?: number
    categoria?: string
  }
  contratante?: { nome?: string; cnpj?: string }
  veiculo?: {
    placa?: string
    renavam?: string
    tara?: number
    uf?: string
    proprietario?: { cnpj?: string; cpf?: string; rntrc?: string; nome?: string; ie?: string; uf?: string }
    condutor?: { nome?: string; cpf?: string }
  }
  documentos?: Array<{
    tipo: 'CTE' | 'NFE'
    chave: string
    cMunDescarga?: string
    xMunDescarga?: string
  }>
  seguros?: Array<{ seguradora?: string; cnpj?: string; apolice?: string; averbacao?: string }>
  produtoPredominante?: string
  ncm?: string
  qCTe?: number
  qNFe?: number
  vCarga?: number
  qCarga?: number
  xObs?: string
  protocolo: string
  dhRecbto: string
  cstat: string
  xMotivo: string
}

function montarEndereco(e?: EnderecoXml): string {
  if (!e) return ''
  return bloco(
    'enderEmit',
    t('xLgr', e.logradouro) +
      t('nro', e.numero) +
      t('xCpl', e.complemento) +
      t('xBairro', e.bairro) +
      t('cMun', e.codMunicipio) +
      t('xMun', e.municipio) +
      t('CEP', e.cep) +
      t('UF', e.uf) +
      t('fone', e.fone),
  )
}

export function montarXmlMdfe(d: DadosMdfeXml): string {
  const percurso = (d.percurso ?? []).map((uf) => bloco('infPercurso', t('UFPer', uf))).join('')

  const ide =
    t('cUF', d.cUF) +
    t('tpAmb', '2') +
    t('tpEmit', '1') +
    t('tpTransp', '1') +
    t('mod', '58') +
    t('serie', d.serie ?? '1') +
    t('nMDF', d.numero) +
    t('cMDF', d.cMDF ?? '00000000') +
    t('cDV', d.cDV ?? '0') +
    t('modal', d.modal ?? '1') +
    t('dhEmi', d.dhEmi) +
    t('tpEmis', '1') +
    t('procEmi', '0') +
    t('verProc', 'SANDBOX-TREINAMENTO-1.0') +
    t('UFIni', d.ufIni) +
    t('UFFim', d.ufFim) +
    bloco('infMunCarrega', t('cMunCarrega', d.cMunCarrega) + t('xMunCarrega', d.xMunCarrega)) +
    percurso +
    t('dhIniViagem', d.dhIniViagem)

  const emit = bloco(
    'emit',
    t('CNPJ', d.emit.cnpj) +
      t('IE', d.emit.ie) +
      t('xNome', d.emit.nome) +
      t('xFant', d.emit.fantasia) +
      montarEndereco(d.emit.endereco ? { ...d.emit.endereco } : undefined) +
      // email dentro de enderEmit no layout real; adicionamos apos endereco
      '',
  )

  // infANTT (RNTRC, CIOT, vale-pedagio, contratante)
  const infCIOT = d.ciot ? bloco('infCIOT', t('CIOT', d.ciot) + t('CNPJ', d.ciotCnpj ?? d.emit.cnpj)) : ''
  const valePed = d.valePedagio
    ? bloco(
        'valePed',
        bloco(
          'disp',
          t('CNPJForn', d.valePedagio.cnpjForn) +
            t('CNPJPg', d.valePedagio.cnpjPg) +
            t('nCompra', d.valePedagio.nCompra) +
            t('vValePed', n2(d.valePedagio.valor ?? 0)),
        ) + t('categCombVeic', d.valePedagio.categoria ?? '06'),
      )
    : ''
  const contratante = d.contratante
    ? bloco('infContratante', t('xNome', d.contratante.nome) + t('CNPJ', d.contratante.cnpj))
    : ''
  const infANTT = bloco('infANTT', t('RNTRC', d.rntrc ?? '00000000') + infCIOT + valePed + contratante)

  // veicTracao (placa, renavam, proprietario, condutor)
  const prop = d.veiculo?.proprietario
    ? bloco(
        'prop',
        (d.veiculo.proprietario.cnpj ? t('CNPJ', d.veiculo.proprietario.cnpj) : t('CPF', d.veiculo.proprietario.cpf)) +
          t('RNTRC', d.veiculo.proprietario.rntrc) +
          t('xNome', d.veiculo.proprietario.nome) +
          t('IE', d.veiculo.proprietario.ie ?? 'ISENTO') +
          t('UF', d.veiculo.proprietario.uf) +
          t('tpProp', '0'),
      )
    : ''
  const condutor = d.veiculo?.condutor
    ? bloco('condutor', t('xNome', d.veiculo.condutor.nome) + t('CPF', d.veiculo.condutor.cpf))
    : ''
  const veicTracao = d.veiculo
    ? bloco(
        'veicTracao',
        t('placa', d.veiculo.placa) +
          t('RENAVAM', d.veiculo.renavam) +
          t('tara', d.veiculo.tara ?? 0) +
          prop +
          condutor +
          t('UF', d.veiculo.uf),
      )
    : ''

  const infModal = bloco('infModal', bloco('rodo', infANTT + veicTracao), 'versaoModal="3.00"')

  // infDoc agrupado por municipio de descarga
  const grupos = new Map<string, { xMun?: string; itens: string[] }>()
  for (const doc of d.documentos ?? []) {
    const chaveMun = doc.cMunDescarga ?? '0000000'
    if (!grupos.has(chaveMun)) grupos.set(chaveMun, { xMun: doc.xMunDescarga, itens: [] })
    const tagDoc = doc.tipo === 'CTE' ? 'infCTe' : 'infNFe'
    grupos.get(chaveMun)!.itens.push(bloco(tagDoc, t(doc.tipo === 'CTE' ? 'chCTe' : 'chNFe', doc.chave)))
  }
  const infDoc = bloco(
    'infDoc',
    [...grupos.entries()]
      .map(([cMun, g]) =>
        bloco('infMunDescarga', t('cMunDescarga', cMun) + t('xMunDescarga', g.xMun) + g.itens.join('')),
      )
      .join(''),
  )

  const segs = (d.seguros ?? [])
    .map((s) =>
      bloco(
        'seg',
        bloco('infResp', t('respSeg', '1') + t('CNPJ', d.emit.cnpj)) +
          bloco('infSeg', t('xSeg', s.seguradora) + t('CNPJ', s.cnpj ?? d.emit.cnpj)) +
          t('nApol', s.apolice) +
          t('nAver', s.averbacao),
      ),
    )
    .join('')

  const prodPred = d.produtoPredominante
    ? bloco('prodPred', t('tpCarga', '05') + t('xProd', d.produtoPredominante) + t('NCM', d.ncm))
    : ''

  const tot = bloco(
    'tot',
    t('qCTe', d.qCTe ?? (d.documentos ?? []).filter((x) => x.tipo === 'CTE').length) +
      t('qNFe', d.qNFe ?? (d.documentos ?? []).filter((x) => x.tipo === 'NFE').length) +
      t('vCarga', n2(d.vCarga ?? 0)) +
      t('cUnid', '01') +
      t('qCarga', n4(d.qCarga ?? 0)),
  )

  const infAdic = d.xObs ? bloco('infAdic', t('infCpl', d.xObs)) : ''

  const infMDFe = bloco(
    'infMDFe',
    ide + emit + infModal + infDoc + segs + prodPred + tot + infAdic,
    `versao="3.00" Id="MDFe${d.chave}"`,
  )

  const qrCode = `https://dfe-portal.svrs.rs.gov.br/mdfe/qrCode?chMDFe=${d.chave}&tpAmb=2`
  const infMDFeSupl = bloco('infMDFeSupl', `<qrCodMDFe><![CDATA[${qrCode}]]></qrCodMDFe>`)

  const mdfe = bloco('MDFe', infMDFe + infMDFeSupl, 'xmlns="http://www.portalfiscal.inf.br/mdfe"')

  const protMDFe = bloco(
    'protMDFe',
    bloco(
      'infProt',
      t('tpAmb', '2') +
        t('verAplic', 'SANDBOX-TREINAMENTO') +
        t('chMDFe', d.chave) +
        t('dhRecbto', d.dhRecbto) +
        t('nProt', d.protocolo) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo),
      `Id="MDFe${d.protocolo}"`,
    ),
    'versao="3.00"',
  )

  const mdfeProc = bloco(
    'mdfeProc',
    mdfe + protMDFe,
    'versao="3.00" xmlns="http://www.portalfiscal.inf.br/mdfe"',
  )

  return `${CABECALHO_XML}\n${AVISO_XML}\n${mdfeProc}`
}

// ── Evento de encerramento do MDF-e (tpEvento 110112) ──
export function montarXmlEventoEncerramentoMdfe(d: {
  chave: string
  cOrgao: string
  cnpj?: string
  dhEvento: string
  nProtEncerrado: string
  cMunEncerramento?: string
  ufEncerramento?: string
  nProtEvento: string
  cstat: string
  xMotivo: string
}): string {
  const id = `ID110112${d.chave}01`
  const infEvento = bloco(
    'infEvento',
    t('cOrgao', d.cOrgao) +
      t('tpAmb', '2') +
      t('CNPJ', d.cnpj) +
      t('chMDFe', d.chave) +
      t('dhEvento', d.dhEvento) +
      t('tpEvento', '110112') +
      t('nSeqEvento', '1') +
      bloco(
        'detEvento',
        bloco(
          'evEncMDFe',
          t('descEvento', 'Encerramento') +
            t('nProt', d.nProtEncerrado) +
            t('dtEnc', d.dhEvento.slice(0, 10)) +
            t('cUF', d.cOrgao) +
            t('cMun', d.cMunEncerramento),
        ),
        'versaoEvento="3.00"',
      ),
    `Id="${id}"`,
  )
  const evento = bloco('eventoMDFe', infEvento, 'xmlns="http://www.portalfiscal.inf.br/mdfe" versao="3.00"')
  const ret = bloco(
    'retEventoMDFe',
    bloco(
      'infEvento',
      t('tpAmb', '2') +
        t('verAplic', 'SANDBOX-TREINAMENTO') +
        t('cOrgao', d.cOrgao) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo) +
        t('chMDFe', d.chave) +
        t('tpEvento', '110112') +
        t('nSeqEvento', '1') +
        t('dhRegEvento', d.dhEvento) +
        t('nProt', d.nProtEvento),
    ),
    'versao="3.00" xmlns="http://www.portalfiscal.inf.br/mdfe"',
  )
  const proc = bloco('procEventoMDFe', evento + ret, 'versao="3.00" xmlns="http://www.portalfiscal.inf.br/mdfe"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}

// ── Evento de cancelamento do MDF-e (tpEvento 110111) ──
export function montarXmlEventoCancelamentoMdfe(d: {
  chave: string
  cOrgao: string
  cnpj?: string
  dhEvento: string
  nProtCancelado: string
  justificativa: string
  nProtEvento: string
  cstat: string
  xMotivo: string
}): string {
  const id = `ID110111${d.chave}01`
  const infEvento = bloco(
    'infEvento',
    t('cOrgao', d.cOrgao) +
      t('tpAmb', '2') +
      t('CNPJ', d.cnpj) +
      t('chMDFe', d.chave) +
      t('dhEvento', d.dhEvento) +
      t('tpEvento', '110111') +
      t('nSeqEvento', '1') +
      bloco(
        'detEvento',
        bloco(
          'evCancMDFe',
          t('descEvento', 'Cancelamento') + t('nProt', d.nProtCancelado) + t('xJust', d.justificativa),
        ),
        'versaoEvento="3.00"',
      ),
    `Id="${id}"`,
  )
  const evento = bloco('eventoMDFe', infEvento, 'xmlns="http://www.portalfiscal.inf.br/mdfe" versao="3.00"')
  const ret = bloco(
    'retEventoMDFe',
    bloco(
      'infEvento',
      t('tpAmb', '2') +
        t('cOrgao', d.cOrgao) +
        t('cStat', d.cstat) +
        t('xMotivo', d.xMotivo) +
        t('chMDFe', d.chave) +
        t('tpEvento', '110111') +
        t('nProt', d.nProtEvento),
    ),
    'versao="3.00" xmlns="http://www.portalfiscal.inf.br/mdfe"',
  )
  const proc = bloco('procEventoMDFe', evento + ret, 'versao="3.00" xmlns="http://www.portalfiscal.inf.br/mdfe"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}
