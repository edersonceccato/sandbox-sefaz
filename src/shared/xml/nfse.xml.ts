// ─────────────────────────────────────────────
// Gerador de XML da NFS-e no PADRAO NACIONAL (SEFIN Nacional / SPED).
// Espelhado de uma NFS-e real: NFSe > infNFSe (xLocEmi, nNFSe, cLocIncid,
// cStat, dhProc, nDFSe, emit, valores) contendo a DPS > infDPS (serie,
// nDPS, dCompet, prest, toma, serv>cServ, valores>trib).
// ambGer = 2 (homologacao/treinamento).
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2 } from './base-xml'

export interface DadosNfseXml {
  chaveNfse: string // 50 digitos (chave de acesso da NFS-e)
  idDps: string // Id da DPS
  nNFSe: string
  nDFSe?: string
  serie?: string
  nDPS: string
  localEmissao?: string
  localPrestacao?: string
  codMunIncidencia?: string // cLocIncid (IBGE)
  descTribNac?: string
  dhEmiNfse: string
  dhEmiDps: string
  competencia: string // AAAA-MM-DD
  cstat: string
  prestador: {
    cnpj?: string
    cpf?: string
    nome?: string
    im?: string
    fone?: string
    email?: string
    endereco?: { logradouro?: string; numero?: string; bairro?: string; codMunicipio?: string; uf?: string; cep?: string }
    optanteSimples?: string // 1=sim
  }
  tomador: {
    cnpj?: string
    cpf?: string
    nome?: string
    endereco?: { logradouro?: string; numero?: string; complemento?: string; bairro?: string; codMunicipio?: string; cep?: string }
  }
  servico: {
    codTribNacional?: string // cTribNac
    descricao?: string
    codMunPrestacao?: string
  }
  valores: {
    valorServico: number
    aliquota: number
    vBC?: number
    vISSQN?: number
    vLiquido?: number
    issRetido?: boolean
  }
}

function endNac(e?: { logradouro?: string; numero?: string; complemento?: string; bairro?: string; codMunicipio?: string; uf?: string; cep?: string }): string {
  if (!e) return ''
  return (
    bloco('enderNac', t('cMun', e.codMunicipio) + t('UF', e.uf) + t('CEP', e.cep)) +
    t('xLgr', e.logradouro) +
    t('nro', e.numero) +
    t('xBairro', e.bairro)
  )
}

export function montarXmlNfse(d: DadosNfseXml): string {
  // ── DPS (Declaracao de Prestacao de Servicos) ──
  const prest = bloco(
    'prest',
    (d.prestador.cnpj ? t('CNPJ', d.prestador.cnpj) : t('CPF', d.prestador.cpf)) +
      t('fone', d.prestador.fone) +
      bloco('regTrib', t('opSimpNac', d.prestador.optanteSimples ?? '1') + t('regEspTrib', '0')),
  )

  const tomaEnd = d.tomador.endereco
    ? bloco(
        'end',
        bloco('endNac', t('cMun', d.tomador.endereco.codMunicipio) + t('CEP', d.tomador.endereco.cep)) +
          t('xLgr', d.tomador.endereco.logradouro) +
          t('nro', d.tomador.endereco.numero) +
          t('xCpl', d.tomador.endereco.complemento) +
          t('xBairro', d.tomador.endereco.bairro),
      )
    : ''
  const toma = bloco(
    'toma',
    (d.tomador.cnpj ? t('CNPJ', d.tomador.cnpj) : t('CPF', d.tomador.cpf)) + t('xNome', d.tomador.nome) + tomaEnd,
  )

  const serv = bloco(
    'serv',
    bloco('locPrest', t('cLocPrestacao', d.servico.codMunPrestacao ?? d.codMunIncidencia)) +
      bloco('cServ', t('cTribNac', d.servico.codTribNacional) + t('xDescServ', d.servico.descricao)),
  )

  const valoresDps = bloco(
    'valores',
    bloco('vServPrest', t('vServ', n2(d.valores.valorServico))) +
      bloco(
        'trib',
        bloco('tribMun', t('tribISSQN', '1') + t('tpRetISSQN', d.valores.issRetido ? '1' : '2')),
      ),
  )

  const infDPS = bloco(
    'infDPS',
    t('tpAmb', '2') +
      t('dhEmi', d.dhEmiDps) +
      t('verAplic', 'SANDBOX-TREINAMENTO') +
      t('serie', d.serie ?? '1') +
      t('nDPS', d.nDPS) +
      t('dCompet', d.competencia) +
      t('tpEmit', '1') +
      t('cLocEmi', d.codMunIncidencia) +
      prest +
      toma +
      serv +
      valoresDps,
    `Id="${d.idDps}"`,
  )
  const dps = bloco('DPS', infDPS, 'xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"')

  // ── infNFSe (envolve a DPS) ──
  const emit = bloco(
    'emit',
    (d.prestador.cnpj ? t('CNPJ', d.prestador.cnpj) : t('CPF', d.prestador.cpf)) +
      t('xNome', d.prestador.nome) +
      endNac(d.prestador.endereco) +
      t('fone', d.prestador.fone) +
      t('email', d.prestador.email),
  )

  const valoresNfse = bloco(
    'valores',
    t('vBC', n2(d.valores.vBC ?? d.valores.valorServico)) +
      t('pAliqAplic', n2(d.valores.aliquota)) +
      t('vISSQN', n2(d.valores.vISSQN ?? 0)) +
      t('vLiq', n2(d.valores.vLiquido ?? d.valores.valorServico)),
  )

  const infNFSe = bloco(
    'infNFSe',
    t('xLocEmi', d.localEmissao) +
      t('xLocPrestacao', d.localPrestacao ?? d.localEmissao) +
      t('nNFSe', d.nNFSe) +
      t('cLocIncid', d.codMunIncidencia) +
      t('xLocIncid', d.localEmissao) +
      t('xTribNac', d.descTribNac) +
      t('verAplic', 'SANDBOX-TREINAMENTO') +
      t('ambGer', '2') +
      t('tpEmis', '1') +
      t('procEmi', '1') +
      t('cStat', d.cstat) +
      t('dhProc', d.dhEmiNfse) +
      t('nDFSe', d.nDFSe) +
      emit +
      valoresNfse +
      dps,
    `Id="NFS${d.chaveNfse}"`,
  )

  const nfse = bloco('NFSe', infNFSe, 'versao="1.01" xmlns="http://www.sped.fazenda.gov.br/nfse"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${nfse}`
}

// ── Cancelamento de NFS-e (evento nacional simplificado) ──
export function montarXmlEventoCancelamentoNfse(d: {
  chaveNfse: string
  cnpj?: string
  dhEvento: string
  justificativa?: string
  cstat: string
  xMotivo: string
}): string {
  const infPedReg = bloco(
    'infPedReg',
    t('tpAmb', '2') +
      t('dhProc', d.dhEvento) +
      t('CNPJAutor', d.cnpj) +
      t('chNFSe', d.chaveNfse) +
      bloco('pedRegEvento', t('tpEvento', '101101') + t('xMotivo', d.justificativa ?? 'Cancelamento')),
  )
  const evento = bloco('pedRegEvento', infPedReg, `Id="PRE${d.chaveNfse}"`)
  const ret = bloco(
    'retEvento',
    t('cStat', d.cstat) + t('xMotivo', d.xMotivo) + t('chNFSe', d.chaveNfse) + t('dhProc', d.dhEvento),
  )
  const proc = bloco('procEventoNFSe', evento + ret, 'versao="1.00" xmlns="http://www.sped.fazenda.gov.br/nfse"')
  return `${CABECALHO_XML}\n${AVISO_XML}\n${proc}`
}
