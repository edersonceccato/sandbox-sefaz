// ─────────────────────────────────────────────
// Gerador de XML da NF-e (modelo 55) no layout OFICIAL (nfeProc).
// Estrutura padrao SEFAZ: nfeProc > NFe > infNFe (ide, emit, dest, det[],
// total, transp, pag, infAdic) + protNFe. Conferido com o XSD oficial
// (PL_010i): a unica diferenca e a falta da assinatura, que e proposital.
// Sem infNFeSupl: QR Code no modelo 55 e a rejeicao 393 do MOC.
// tpAmb = 2 (treinamento).
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2, n4 } from './base-xml'
import { ParticipanteXml } from './cte.xml'

// Item ja completo (o service preenche o que o payload nao trouxe).
export interface ItemNfe {
  codigo: string
  descricao: string
  ncm: string
  cfop: string
  unidade: string
  quantidade: number
  valorUnitario: number
  valorTotal: number
}

export interface DadosNfeXml {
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
  dhEmi: string
  emit: ParticipanteXml & { crt: string }
  dest: ParticipanteXml
  itens: ItemNfe[]
  valorTotal: number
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
function ieDestinatario(ie?: string): string {
  if ((ie ?? '').trim().toUpperCase() === 'ISENTO') return t('indIEDest', '2')
  return t('indIEDest', digitos(ie) ? '1' : '9') + t('IE', digitos(ie))
}

export function montarXmlNfe(d: DadosNfeXml): string {
  const ide =
    t('cUF', d.cUF) +
    t('cNF', d.cNF ?? '00000000') +
    t('natOp', texto(d.natOp) || 'VENDA DE MERCADORIA') +
    t('mod', '55') +
    t('serie', d.serie ?? '1') +
    t('nNF', d.numero) +
    t('dhEmi', d.dhEmi) +
    t('tpNF', d.tpNF) +
    t('idDest', d.idDest) +
    t('cMunFG', digitos(d.emit.endereco?.codMunicipio)) +
    t('tpImp', '1') +
    t('tpEmis', '1') +
    t('cDV', d.cDV ?? '0') +
    t('tpAmb', '2') +
    t('finNFe', d.finNFe) +
    t('indFinal', '1') +
    // Complementar e ajuste nao tem operacao presencial (0 = nao se aplica).
    t('indPres', d.finNFe === '2' || d.finNFe === '3' ? '0' : '1') +
    t('procEmi', '0') +
    t('verProc', 'SANDBOX-1.0') +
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

  const dest = bloco(
    'dest',
    (d.dest.cnpj ? t('CNPJ', d.dest.cnpj) : t('CPF', d.dest.cpf)) +
      t('xNome', texto(d.dest.nome)) +
      montarEndereco('enderDest', d.dest) +
      ieDestinatario(d.dest.ie),
  )

  const dets = d.itens
    .map((item, i) => {
      const vUnit = valorUnitario(item.valorUnitario)
      const prod =
        t('cProd', texto(item.codigo)) +
        t('cEAN', 'SEM GTIN') +
        t('xProd', texto(item.descricao)) +
        t('NCM', item.ncm) +
        t('CFOP', item.cfop) +
        t('uCom', texto(item.unidade)) +
        t('qCom', n4(item.quantidade)) +
        t('vUnCom', vUnit) +
        t('vProd', n2(item.valorTotal)) +
        t('cEANTrib', 'SEM GTIN') +
        t('uTrib', texto(item.unidade)) +
        t('qTrib', n4(item.quantidade)) +
        t('vUnTrib', vUnit) +
        t('indTot', '1')
      const imposto = bloco(
        'imposto',
        bloco('ICMS', bloco('ICMSSN102', t('orig', '0') + t('CSOSN', '102'))) +
          bloco('PIS', bloco('PISNT', t('CST', '07'))) +
          bloco('COFINS', bloco('COFINSNT', t('CST', '07'))),
      )
      return bloco('det', bloco('prod', prod) + imposto, `nItem="${i + 1}"`)
    })
    .join('')

  const zeros = (...tags: string[]) => tags.map((tag) => t(tag, '0.00')).join('')
  const total = bloco(
    'total',
    bloco(
      'ICMSTot',
      zeros('vBC', 'vICMS', 'vICMSDeson', 'vFCP', 'vBCST', 'vST', 'vFCPST', 'vFCPSTRet') +
        t('vProd', n2(d.itens.reduce((soma, i) => soma + i.valorTotal, 0))) +
        zeros('vFrete', 'vSeg', 'vDesc', 'vII', 'vIPI', 'vIPIDevol', 'vPIS', 'vCOFINS', 'vOutro') +
        t('vNF', n2(d.valorTotal)),
    ),
  )

  const transp = bloco('transp', t('modFrete', '9'))
  // 90 = sem pagamento, que exige vPag zerado (rejeicao 904).
  const pag = bloco('pag', bloco('detPag', t('tPag', '90') + t('vPag', '0.00')))
  const infAdic = bloco('infAdic', t('infCpl', texto(d.infAdic)))

  const infNFe = bloco(
    'infNFe',
    bloco('ide', ide) + emit + dest + dets + total + transp + pag + infAdic,
    `Id="NFe${d.chave}" versao="4.00"`,
  )

  const nfe = bloco('NFe', infNFe, 'xmlns="http://www.portalfiscal.inf.br/nfe"')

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

// ── Evento de cancelamento da NF-e (tpEvento 110111) ──
export function montarXmlEventoCancelamentoNfe(d: {
  chave: string
  cOrgao: string
  autor: string // CNPJ ou CPF do emitente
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
      t(d.autor.length === 11 ? 'CPF' : 'CNPJ', d.autor) +
      t('chNFe', d.chave) +
      t('dhEvento', d.dhEvento) +
      t('tpEvento', '110111') +
      t('nSeqEvento', '1') +
      t('verEvento', '1.00') +
      bloco(
        'detEvento',
        t('descEvento', 'Cancelamento') + t('nProt', d.nProtCancelado) + t('xJust', texto(d.justificativa)),
        'versao="1.00"',
      ),
    `Id="${id}"`,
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
        t('tpEvento', '110111') +
        t('nSeqEvento', '1') +
        t('dhRegEvento', d.dhEvento) +
        t('nProt', d.nProtEvento),
    ),
    'versao="1.00"',
  )
  const proc = bloco('procEventoNFe', evento + ret, 'versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}
