// ─────────────────────────────────────────────
// Gerador de XML do MDF-e (modelo 58) no layout OFICIAL (mdfeProc).
// Espelhado de um MDF-e real: ide (infMunCarrega, infPercurso, dhIniViagem),
// emit, infModal>rodo>infANTT (RNTRC, infCIOT, valePed, infContratante),
// veicTracao (placa, prop, condutor), infDoc>infMunDescarga>infCTe,
// seg, prodPred, tot + infMDFeSupl(qrCode) + protMDFe.
// tpAmb = 2 (treinamento).
// ─────────────────────────────────────────────

import { limparDocumento } from '../utils/validadores'
import { CABECALHO_XML, AVISO_XML, t, bloco, n2, n4 } from './base-xml'
import { EnderecoXml } from './cte.xml'

// Proprietario so vem preenchido quando o veiculo NAO pertence ao emitente (regra do leiaute).
interface VeiculoXml {
  placa?: string
  renavam?: string
  tara?: number
  capKG?: number
  uf?: string
  tpCar: string
  proprietario?: { documento: string; rntrc?: string; nome?: string; ie?: string; uf?: string; tpProp: string }
}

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
  carregaPosterior?: boolean // indCarregaPosterior: NF-e entram depois, pelo evento 110115
  tpEmit: string
  tpTransp?: string
  emit: {
    cnpj?: string
    cpf?: string
    ie?: string
    nome?: string
    fantasia?: string
    fone?: string
    endereco?: EnderecoXml
  }
  rntrc?: string
  ciot?: string
  ciotResponsavel?: string // CNPJ/CPF de quem gerou o CIOT
  valePedagio?: {
    cnpjForn?: string
    docPagador?: string // CNPJ ou CPF
    tipo?: string // tpValePed: 01=TAG 04=Leitura de placa
    nCompra?: string
    valor?: number
    categoria?: string
  }
  contratante?: { nome?: string; documento?: string }
  pagamento?: {
    nome?: string
    documento: string
    componentes: Array<{ tipo: string; valor: number; descricao?: string }>
    valorContrato: number
    indicador: string
    adiantamento?: number
    parcelas?: Array<{ numero: string; vencimento: string; valor: number }>
    banco: { codBanco?: string; codAgencia?: string; cnpjIpef?: string; pix?: string }
  }
  lotacao?: { cepCarregamento: string; cepDescarregamento: string }
  veiculo?: VeiculoXml & { tpRod: string; condutores: Array<{ nome?: string; cpf?: string }> }
  reboques?: VeiculoXml[]
  documentos?: Array<{
    tipo: 'CTE' | 'NFE'
    chave: string
    cMunDescarga?: string
    xMunDescarga?: string
  }>
  seguros?: Array<{ seguradora?: string; cnpj?: string; apolice?: string; averbacao?: string }>
  produtoPredominante?: string
  ncm?: string
  vCarga?: number
  qCarga?: number
  xObs?: string
  protocolo: string
  dhRecbto: string
  cstat: string
  xMotivo: string
}

// Texto livre no formato TString do schema oficial: so caracteres Latin-1, sem
// quebras de linha nem espacos nas pontas/repetidos, no tamanho maximo do campo.
export function textoSefaz(valor: string | undefined, max: number): string {
  return (valor ?? '').replace(/[^!-ÿ]+/g, ' ').trim().slice(0, max).trim()
}
const tx = (nome: string, valor: string | undefined, max: number) => t(nome, textoSefaz(valor, max))

const digitos = (v?: string) => (v ?? '').replace(/\D/g, '')
// <CNPJ> ou <CPF> conforme o tamanho (sufixo: CNPJPg/CPFPg).
const doc = (v?: string, sufixo = '') => t((limparDocumento(v ?? '').length === 11 ? 'CPF' : 'CNPJ') + sufixo, limparDocumento(v ?? ''))

function montarEndereco(e?: EnderecoXml, foneEmitente?: string): string {
  if (!e) return ''
  const cep = digitos(e.cep)
  const fone = digitos(foneEmitente ?? e.fone)
  return bloco(
    'enderEmit',
    tx('xLgr', e.logradouro, 60) +
      tx('nro', e.numero, 60) +
      tx('xCpl', e.complemento, 60) +
      tx('xBairro', e.bairro, 60) +
      t('cMun', digitos(e.codMunicipio)) +
      tx('xMun', e.municipio, 60) +
      t('CEP', cep.length === 8 ? cep : '') +
      t('UF', e.uf?.toUpperCase()) +
      t('fone', /^\d{7,12}$/.test(fone) ? fone : ''),
  )
}

function montarProprietario(p: VeiculoXml['proprietario']): string {
  if (!p) return ''
  // IE e UF formam um grupo opcional: ou vao as duas, ou nenhuma.
  const ie = p.ie?.trim().toUpperCase() === 'ISENTO' ? 'ISENTO' : digitos(p.ie)
  return bloco(
    'prop',
    doc(p.documento) + t('RNTRC', p.rntrc) + tx('xNome', p.nome, 60) + (ie && p.uf ? t('IE', ie) + t('UF', p.uf.toUpperCase()) : '') + t('tpProp', p.tpProp),
  )
}

export function montarXmlMdfe(d: DadosMdfeXml): string {
  const percurso = (d.percurso ?? []).map((uf) => bloco('infPercurso', t('UFPer', uf))).join('')

  const ide =
    t('cUF', d.cUF) +
    t('tpAmb', '2') +
    t('tpEmit', d.tpEmit) +
    t('tpTransp', d.tpTransp) +
    t('mod', '58') +
    t('serie', d.serie ?? '1') +
    t('nMDF', d.numero) +
    t('cMDF', d.cMDF ?? '00000000') +
    t('cDV', d.cDV ?? '0') +
    t('modal', d.modal ?? '1') +
    t('dhEmi', d.dhEmi) +
    t('tpEmis', '1') +
    t('procEmi', '0') +
    t('verProc', 'SANDBOX-TREINO-1.0') +
    t('UFIni', d.ufIni) +
    t('UFFim', d.ufFim) +
    bloco('infMunCarrega', t('cMunCarrega', digitos(d.cMunCarrega)) + tx('xMunCarrega', d.xMunCarrega, 60)) +
    percurso +
    t('dhIniViagem', d.dhIniViagem) +
    t('indCarregaPosterior', d.carregaPosterior ? '1' : '')

  const emit = bloco(
    'emit',
    doc(d.emit.cpf ?? d.emit.cnpj) +
      t('IE', digitos(d.emit.ie)) +
      tx('xNome', d.emit.nome, 60) +
      tx('xFant', d.emit.fantasia, 60) +
      montarEndereco(d.emit.endereco, d.emit.fone),
  )

  // infANTT (RNTRC, CIOT, vale-pedagio, contratante)
  const infCIOT = d.ciot ? bloco('infCIOT', t('CIOT', d.ciot) + doc(d.ciotResponsavel)) : ''
  const valePed = d.valePedagio
    ? bloco(
        'valePed',
        bloco(
          'disp',
          t('CNPJForn', limparDocumento(d.valePedagio.cnpjForn ?? '')) +
            doc(d.valePedagio.docPagador, 'Pg') +
            t('nCompra', digitos(d.valePedagio.nCompra)) + // so digitos no leiaute (IDVPO)
            t('vValePed', n2(d.valePedagio.valor ?? 0)) +
            t('tpValePed', d.valePedagio.tipo),
        ) + t('categCombVeic', d.valePedagio.categoria),
      )
    : ''
  const contratante = d.contratante ? bloco('infContratante', tx('xNome', d.contratante.nome, 60) + doc(d.contratante.documento)) : ''
  const pg = d.pagamento
  const infPag = pg
    ? bloco(
        'infPag',
        tx('xNome', pg.nome, 60) +
          doc(pg.documento) +
          pg.componentes.map((c) => bloco('Comp', t('tpComp', c.tipo) + t('vComp', n2(c.valor)) + tx('xComp', c.descricao, 60))).join('') +
          t('vContrato', n2(pg.valorContrato)) +
          t('indPag', pg.indicador) +
          (pg.adiantamento ? t('vAdiant', n2(pg.adiantamento)) : '') +
          (pg.parcelas ?? []).map((p) => bloco('infPrazo', t('nParcela', p.numero) + t('dVenc', p.vencimento) + t('vParcela', n2(p.valor)))).join('') +
          bloco(
            'infBanc',
            pg.banco.codBanco && pg.banco.codAgencia
              ? tx('codBanco', pg.banco.codBanco, 5) + tx('codAgencia', pg.banco.codAgencia, 10)
              : pg.banco.cnpjIpef
                ? t('CNPJIPEF', limparDocumento(pg.banco.cnpjIpef ?? ''))
                : tx('PIX', pg.banco.pix, 60),
          ),
      )
    : ''
  const infANTT = bloco('infANTT', t('RNTRC', d.rntrc) + infCIOT + valePed + contratante + infPag)

  // Veiculo de tracao e reboques
  const v = d.veiculo
  const veicTracao = v
    ? bloco(
        'veicTracao',
        t('placa', v.placa) +
          t('RENAVAM', digitos(v.renavam)) +
          t('tara', v.tara ?? 0) +
          montarProprietario(v.proprietario) +
          v.condutores.map((c) => bloco('condutor', tx('xNome', c.nome, 60) + t('CPF', digitos(c.cpf)))).join('') +
          t('tpRod', v.tpRod) +
          t('tpCar', v.tpCar) +
          t('UF', v.uf),
      )
    : ''
  const reboques = (d.reboques ?? [])
    .map((r) =>
      bloco(
        'veicReboque',
        t('placa', r.placa) + t('RENAVAM', digitos(r.renavam)) + t('tara', r.tara ?? 0) + t('capKG', r.capKG ?? 0) + montarProprietario(r.proprietario) + t('tpCar', r.tpCar) + t('UF', r.uf),
      ),
    )
    .join('')

  const infModal = bloco('infModal', bloco('rodo', infANTT + veicTracao + reboques), 'versaoModal="3.00"')

  // infDoc agrupado por municipio de descarga (no leiaute, infCTe vem antes de infNFe)
  const documentos = d.documentos ?? []
  const municipios = [...new Set(documentos.map((x) => x.cMunDescarga))]
  const infDoc = bloco(
    'infDoc',
    // Carregamento posterior: so o municipio de descarga, igual ao de carregamento (regra 703).
    (d.carregaPosterior && !documentos.length ? bloco('infMunDescarga', t('cMunDescarga', digitos(d.cMunCarrega)) + tx('xMunDescarga', d.xMunCarrega, 60)) : '') +
      municipios
      .map((cMun) => {
        const docs = documentos.filter((x) => x.cMunDescarga === cMun)
        const chaves = (tipo: string, grupo: string, tag: string) => docs.filter((x) => x.tipo === tipo).map((x) => bloco(grupo, t(tag, x.chave))).join('')
        return bloco('infMunDescarga', t('cMunDescarga', cMun) + tx('xMunDescarga', docs[0].xMunDescarga, 60) + chaves('CTE', 'infCTe', 'chCTe') + chaves('NFE', 'infNFe', 'chNFe'))
      })
      .join(''),
  )

  const segs = (d.seguros ?? [])
    .map((s) =>
      bloco(
        'seg',
        bloco('infResp', t('respSeg', '1') + doc(d.emit.cpf ?? d.emit.cnpj)) +
          bloco('infSeg', tx('xSeg', s.seguradora, 30) + t('CNPJ', limparDocumento(s.cnpj ?? ''))) +
          tx('nApol', s.apolice, 20) +
          tx('nAver', s.averbacao, 40),
      ),
    )
    .join('')

  const infLotacao = d.lotacao
    ? bloco('infLotacao', bloco('infLocalCarrega', t('CEP', digitos(d.lotacao.cepCarregamento))) + bloco('infLocalDescarrega', t('CEP', digitos(d.lotacao.cepDescarregamento))))
    : ''
  const prodPred = d.produtoPredominante
    ? bloco('prodPred', t('tpCarga', '05') + tx('xProd', d.produtoPredominante, 120) + t('NCM', d.ncm) + infLotacao)
    : ''

  const tot = bloco(
    'tot',
    t('qCTe', documentos.filter((x) => x.tipo === 'CTE').length || '') +
      t('qNFe', documentos.filter((x) => x.tipo === 'NFE').length || '') +
      t('vCarga', n2(d.vCarga ?? 0)) +
      t('cUnid', '01') +
      t('qCarga', n4(d.qCarga ?? 0)),
  )

  const infAdic = d.xObs ? bloco('infAdic', tx('infCpl', d.xObs, 5000)) : ''

  const infMDFe = bloco(
    'infMDFe',
    bloco('ide', ide) + emit + infModal + infDoc + segs + prodPred + tot + infAdic,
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

// Dados comuns aos eventos do MDF-e.
interface DadosEventoMdfe {
  chave: string
  autor?: string // CNPJ ou CPF do emitente
  dhEvento: string
  nProtMdfe: string // protocolo de autorizacao do MDF-e
  nProtEvento: string
  nSeqEvento?: number // padrao 1; so os eventos de inclusao se repetem
}

function montarProcEvento(d: DadosEventoMdfe, tpEvento: string, descEvento: string, detalhe: string): string {
  const cOrgao = d.chave.slice(0, 2)
  const nSeqEvento = d.nSeqEvento ?? 1
  const infEvento = bloco(
    'infEvento',
    t('cOrgao', cOrgao) + t('tpAmb', '2') + doc(d.autor) + t('chMDFe', d.chave) + t('dhEvento', d.dhEvento) + t('tpEvento', tpEvento) + t('nSeqEvento', nSeqEvento) + bloco('detEvento', detalhe, 'versaoEvento="3.00"'),
    `Id="ID${tpEvento}${d.chave}${String(nSeqEvento).padStart(2, '0')}"`,
  )
  const retorno = bloco(
    'infEvento',
    t('tpAmb', '2') +
      t('verAplic', 'SANDBOX-TREINAMENTO') +
      t('cOrgao', cOrgao) +
      t('cStat', '135') +
      t('xMotivo', 'Evento registrado e vinculado ao MDF-e') +
      t('chMDFe', d.chave) +
      t('tpEvento', tpEvento) +
      t('xEvento', descEvento) +
      t('nSeqEvento', nSeqEvento) +
      t('dhRegEvento', d.dhEvento) +
      t('nProt', d.nProtEvento),
  )
  const ns = 'versao="3.00" xmlns="http://www.portalfiscal.inf.br/mdfe"'
  return `${CABECALHO_XML}\n${AVISO_XML}\n${bloco('procEventoMDFe', bloco('eventoMDFe', infEvento, ns) + bloco('retEventoMDFe', retorno, ns), ns)}`
}

// ── Evento de encerramento do MDF-e (tpEvento 110112) ──
export function montarXmlEventoEncerramentoMdfe(d: DadosEventoMdfe & { cUF: string; cMun?: string }): string {
  return montarProcEvento(
    d,
    '110112',
    'Encerramento',
    bloco('evEncMDFe', t('descEvento', 'Encerramento') + t('nProt', d.nProtMdfe) + t('dtEnc', d.dhEvento.slice(0, 10)) + t('cUF', d.cUF) + t('cMun', d.cMun)),
  )
}

// ── Evento de cancelamento do MDF-e (tpEvento 110111) ──
export function montarXmlEventoCancelamentoMdfe(d: DadosEventoMdfe & { justificativa?: string }): string {
  return montarProcEvento(
    d,
    '110111',
    'Cancelamento',
    bloco('evCancMDFe', t('descEvento', 'Cancelamento') + t('nProt', d.nProtMdfe) + tx('xJust', d.justificativa, 255)),
  )
}

// ── Evento de inclusao de condutor (tpEvento 110114) ──
export function montarXmlEventoCondutorMdfe(d: DadosEventoMdfe & { condutor: { nome: string; cpf: string } }): string {
  return montarProcEvento(
    d,
    '110114',
    'Inclusao Condutor',
    bloco('evIncCondutorMDFe', t('descEvento', 'Inclusao Condutor') + bloco('condutor', tx('xNome', d.condutor.nome, 60) + t('CPF', digitos(d.condutor.cpf)))),
  )
}

// ── Evento de inclusao de DF-e (tpEvento 110115): so NF-e no leiaute ──
export function montarXmlEventoDfeMdfe(
  d: DadosEventoMdfe & { cMunCarrega: string; xMunCarrega: string; documentos: Array<{ chave: string; cMunDescarga: string; xMunDescarga: string }> },
): string {
  return montarProcEvento(
    d,
    '110115',
    'Inclusao DF-e',
    bloco(
      'evIncDFeMDFe',
      t('descEvento', 'Inclusao DF-e') +
        t('nProt', d.nProtMdfe) +
        t('cMunCarrega', digitos(d.cMunCarrega)) +
        tx('xMunCarrega', d.xMunCarrega, 60) +
        d.documentos.map((x) => bloco('infDoc', t('cMunDescarga', digitos(x.cMunDescarga)) + tx('xMunDescarga', x.xMunDescarga, 60) + t('chNFe', limparDocumento(x.chave)))).join(''),
    ),
  )
}

// ── Retornos das consultas (status do servico e MDF-e nao encerrados) ──
// cUF 43: o MDF-e e autorizado para o pais inteiro pela SEFAZ Virtual do RS (SVRS).
export const CUF_AUTORIZADOR_MDFE = '43'

function montarRetornoConsulta(raiz: string, cstat: string, xMotivo: string, detalhe: string): string {
  const cabecalho = t('tpAmb', '2') + t('verAplic', 'SANDBOX-TREINAMENTO') + t('cStat', cstat) + t('xMotivo', xMotivo) + t('cUF', CUF_AUTORIZADOR_MDFE)
  return `${CABECALHO_XML}\n${AVISO_XML}\n${bloco(raiz, cabecalho + detalhe, 'versao="3.00" xmlns="http://www.portalfiscal.inf.br/mdfe"')}`
}

export function montarXmlStatusMdfe(cstat: string, xMotivo: string, dhRecbto: string): string {
  return montarRetornoConsulta('retConsStatServMDFe', cstat, xMotivo, t('dhRecbto', dhRecbto))
}

export function montarXmlNaoEncerradosMdfe(cstat: string, xMotivo: string, infMDFe: Array<{ chMDFe: string; nProt: string }>): string {
  return montarRetornoConsulta('retConsMDFeNaoEnc', cstat, xMotivo, infMDFe.map((m) => bloco('infMDFe', t('chMDFe', m.chMDFe) + t('nProt', m.nProt))).join(''))
}
