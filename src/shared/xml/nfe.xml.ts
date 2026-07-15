// ─────────────────────────────────────────────
// Gerador de XML da NF-e (modelo 55) no layout OFICIAL (nfeProc).
// Estrutura padrao SEFAZ: nfeProc > NFe > infNFe (ide, emit, dest, det[],
// total, transp, pag, infAdic) + infNFeSupl(qrCode) + protNFe.
// tpAmb = 2 (treinamento). SEM assinatura real.
// (Sem arquivo de referencia do usuario - montado pelo padrao oficial.)
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2, n4 } from './base-xml'
import { EnderecoXml, ParticipanteXml } from './cte.xml'

export interface ItemNfe {
  codigo?: string
  descricao: string
  ncm?: string
  cfop?: string
  unidade?: string
  quantidade?: number
  valorUnitario?: number
  valorTotal?: number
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
  dhEmi: string
  emit: ParticipanteXml & { crt?: string }
  dest: ParticipanteXml
  itens?: ItemNfe[]
  valorTotal: number
  chaveReferenciada?: string
  infAdic?: string
  protocolo: string
  dhRecbto: string
  cstat: string
  xMotivo: string
}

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
      t('UF', e.uf) +
      t('CEP', e.cep) +
      t('cPais', e.cpais ?? '1058') +
      t('xPais', e.pais ?? 'BRASIL') +
      t('fone', e.fone),
  )
}

export function montarXmlNfe(d: DadosNfeXml): string {
  const ide =
    t('cUF', d.cUF) +
    t('cNF', d.cNF ?? '00000000') +
    t('natOp', d.natOp ?? 'VENDA DE MERCADORIA') +
    t('mod', '55') +
    t('serie', d.serie ?? '1') +
    t('nNF', d.numero) +
    t('dhEmi', d.dhEmi) +
    t('tpNF', '1') +
    t('idDest', '1') +
    t('tpImp', '1') +
    t('tpEmis', '1') +
    t('cDV', d.cDV ?? '0') +
    t('tpAmb', '2') +
    t('finNFe', d.finNFe) +
    t('indFinal', '1') +
    t('indPres', '1') +
    t('procEmi', '0') +
    t('verProc', 'SANDBOX-TREINAMENTO-1.0') +
    // NF referenciada (obrigatoria na complementar finNFe=2)
    (d.chaveReferenciada ? bloco('NFref', t('refNFe', d.chaveReferenciada)) : '')

  const emit = bloco(
    'emit',
    t('CNPJ', d.emit.cnpj) +
      t('CPF', d.emit.cpf) +
      t('xNome', d.emit.nome) +
      t('xFant', d.emit.fantasia) +
      montarEndereco('enderEmit', d.emit.endereco) +
      t('IE', d.emit.ie) +
      t('CRT', d.emit.crt ?? '3'),
  )

  const dest = bloco(
    'dest',
    (d.dest.cnpj ? t('CNPJ', d.dest.cnpj) : t('CPF', d.dest.cpf)) +
      t('xNome', d.dest.nome) +
      montarEndereco('enderDest', d.dest.endereco) +
      t('indIEDest', d.dest.ie ? '1' : '9') +
      t('IE', d.dest.ie),
  )

  // Itens (det). Se nao vierem, cria 1 item com o valor total.
  const itens: ItemNfe[] =
    d.itens && d.itens.length > 0
      ? d.itens
      : [{ descricao: 'ITEM DE TREINAMENTO', quantidade: 1, valorUnitario: d.valorTotal, valorTotal: d.valorTotal }]

  const dets = itens
    .map((item, i) => {
      const vProd = item.valorTotal ?? (item.valorUnitario ?? 0) * (item.quantidade ?? 1)
      const prod =
        t('cProd', item.codigo ?? String(i + 1)) +
        t('cEAN', 'SEM GTIN') +
        t('xProd', item.descricao) +
        t('NCM', item.ncm ?? '00000000') +
        t('CFOP', item.cfop ?? '5102') +
        t('uCom', item.unidade ?? 'UN') +
        t('qCom', n4(item.quantidade ?? 1)) +
        t('vUnCom', n2(item.valorUnitario ?? vProd)) +
        t('vProd', n2(vProd)) +
        t('cEANTrib', 'SEM GTIN') +
        t('uTrib', item.unidade ?? 'UN') +
        t('qTrib', n4(item.quantidade ?? 1)) +
        t('vUnTrib', n2(item.valorUnitario ?? vProd)) +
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

  const total = bloco(
    'total',
    bloco(
      'ICMSTot',
      t('vBC', '0.00') +
        t('vICMS', '0.00') +
        t('vProd', n2(d.valorTotal)) +
        t('vNF', n2(d.valorTotal)) +
        t('vTotTrib', '0.00'),
    ),
  )

  const transp = bloco('transp', t('modFrete', '9'))
  const pag = bloco('pag', bloco('detPag', t('tPag', '90') + t('vPag', n2(d.valorTotal))))
  const infAdic = d.infAdic ? bloco('infAdic', t('infCpl', d.infAdic)) : ''

  const infNFe = bloco(
    'infNFe',
    ide + emit + dest + dets + total + transp + pag + infAdic,
    `Id="NFe${d.chave}" versao="4.00"`,
  )

  const qrCode = `https://www.nfe.fazenda.sp.gov.br/qrcode?chNFe=${d.chave}&tpAmb=2`
  const infNFeSupl = bloco(
    'infNFeSupl',
    `<qrCode><![CDATA[${qrCode}]]></qrCode>` + t('urlChave', 'www.nfe.fazenda.sp.gov.br/consulta'),
  )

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

// ── Evento de cancelamento da NF-e (tpEvento 110111) ──
export function montarXmlEventoCancelamentoNfe(d: {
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
      t('chNFe', d.chave) +
      t('dhEvento', d.dhEvento) +
      t('tpEvento', '110111') +
      t('nSeqEvento', '1') +
      t('verEvento', '1.00') +
      bloco(
        'detEvento',
        t('descEvento', 'Cancelamento') + t('nProt', d.nProtCancelado) + t('xJust', d.justificativa),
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
