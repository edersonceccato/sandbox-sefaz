// ─────────────────────────────────────────────
// Gerador de XML da NFS-e no PADRAO NACIONAL (Sefin Nacional), leiaute 1.02.
// Ordem e nomes conferidos com o XSD oficial (esquemas-xsd-v1.02-20261208.zip
// em gov.br/nfse). A unica divergencia intencional e a falta da Signature.
// tpAmb = 2 (homologacao/treinamento) e ambGer = 2 (Sefin Nacional).
// ─────────────────────────────────────────────

import { CABECALHO_XML, AVISO_XML, t, bloco, n2 } from './base-xml'

const NS = 'xmlns="http://www.sped.fazenda.gov.br/nfse"'
const VERSAO = 'versao="1.02"'
const VER_APLIC = 'SANDBOX-TREINAMENTO'

export interface EnderecoNfse {
  logradouro: string
  numero: string
  complemento?: string
  bairro: string
  codMunicipio: string
  uf?: string
  cep: string
}

export interface DadosNfseXml {
  chaveNfse: string // 50 posicoes (chave de acesso da NFS-e)
  idDps: string // Id da DPS
  nNFSe: string
  nDFSe: string
  serie: string
  nDPS: string
  codMunEmissor: string // cLocEmi (IBGE)
  localEmissao: string
  codMunPrestacao: string // cLocPrestacao (IBGE ou 0000000)
  localPrestacao: string
  codMunIncidencia: string // cLocIncid (IBGE)
  localIncidencia: string
  descTribNac: string
  dhEmiNfse: string
  dhEmiDps: string
  competencia: string // AAAA-MM-DD
  cstat: string // 100=gerada, 107=MEI
  prestador: {
    cnpj?: string
    cpf?: string
    nome: string
    im?: string
    fone?: string
    endereco: EnderecoNfse
    opSimpNac: '1' | '2' | '3' // 1=nao optante 2=MEI 3=ME/EPP
  }
  tomador?: {
    cnpj?: string
    cpf?: string
    nome: string
    fone?: string
    endereco?: EnderecoNfse
  }
  servico: {
    codTribNacional: string // cTribNac
    descricao: string
    obra?: { codigo: string }
    evento?: { nome: string; dataInicio: string; dataFim: string; identificacao: string }
  }
  valores: {
    valorServico: number
    descontoIncondicionado?: number
    descontoCondicionado?: number
    deducoes?: number
    aliquota: number
    vBC: number
    vISSQN: number
    vTotalRet: number
    vLiquido: number
    issRetido?: boolean
  }
}

const doc = (p: { cnpj?: string; cpf?: string }) => (p.cnpj ? t('CNPJ', p.cnpj) : t('CPF', p.cpf))
const dinheiro = (nome: string, valor?: number) => (valor === undefined ? '' : t(nome, n2(valor)))

export function montarXmlNfse(d: DadosNfseXml): string {
  const { prestador, tomador, servico, valores } = d
  const mei = prestador.opSimpNac === '2'

  // ── DPS (Declaracao de Prestacao de Servicos) ──
  // Nome e endereco do prestador nao entram: sao vedados quando ele e o emitente (E0121/E0128).
  const prest = bloco(
    'prest',
    doc(prestador) +
      t('IM', prestador.im) +
      t('fone', prestador.fone) +
      bloco(
        'regTrib',
        t('opSimpNac', prestador.opSimpNac) + (prestador.opSimpNac === '3' ? t('regApTribSN', '1') : '') + t('regEspTrib', '0'),
      ),
  )

  const end = tomador?.endereco
  const toma = tomador
    ? bloco(
        'toma',
        doc(tomador) +
          t('xNome', tomador.nome) +
          (end
            ? bloco(
                'end',
                bloco('endNac', t('cMun', end.codMunicipio) + t('CEP', end.cep)) +
                  t('xLgr', end.logradouro) +
                  t('nro', end.numero) +
                  t('xCpl', end.complemento) +
                  t('xBairro', end.bairro),
              )
            : '') +
          t('fone', tomador.fone),
      )
    : ''

  const { obra, evento } = servico
  const serv = bloco(
    'serv',
    bloco('locPrest', t('cLocPrestacao', d.codMunPrestacao)) +
      bloco('cServ', t('cTribNac', servico.codTribNacional) + t('xDescServ', servico.descricao)) +
      (obra ? bloco('obra', t('cObra', obra.codigo)) : '') +
      (evento
        ? bloco(
            'atvEvento',
            t('xNome', evento.nome) +
              t('dtIni', evento.dataInicio) +
              t('dtFim', evento.dataFim) +
              t('idAtvEvt', evento.identificacao),
          )
        : ''),
  )

  // Total aproximado de tributos (Lei 12.741): o campo permitido depende do Simples
  // (E0710, E0712 e E0713). O sandbox nao calcula a carga, so informa zero.
  const totTrib = mei
    ? t('indTotTrib', '0')
    : prestador.opSimpNac === '3'
      ? t('pTotTribSN', '0.00')
      : bloco('pTotTrib', t('pTotTribFed', '0.00') + t('pTotTribEst', '0.00') + t('pTotTribMun', '0.00'))

  // pAliq nao sai na DPS: em municipio conveniado a aliquota vem da parametrizacao (E0617/E0625).
  // Excecao: ME/EPP com ISSQN retido, em que ela e obrigatoria (E0621).
  const pAliq = prestador.opSimpNac === '3' && valores.issRetido ? t('pAliq', n2(valores.aliquota)) : ''

  const valoresDps = bloco(
    'valores',
    bloco('vServPrest', t('vServ', n2(valores.valorServico))) +
      bloco(
        'vDescCondIncond',
        dinheiro('vDescIncond', valores.descontoIncondicionado) + dinheiro('vDescCond', valores.descontoCondicionado),
      ) +
      bloco('vAjusteBC', dinheiro('vAjusteBCISSQN', valores.deducoes)) +
      bloco(
        'trib',
        // tpRetISSQN: 1=nao retido, 2=retido pelo tomador
        bloco('tribMun', t('tribISSQN', '1') + t('tpRetISSQN', valores.issRetido ? '2' : '1') + pAliq) +
          bloco('totTrib', totTrib),
      ),
  )

  const infDPS = bloco(
    'infDPS',
    t('tpAmb', '2') +
      t('dhEmi', d.dhEmiDps) +
      t('verAplic', VER_APLIC) +
      t('serie', d.serie) +
      t('nDPS', d.nDPS) +
      t('dCompet', d.competencia) +
      t('tpEmit', '1') +
      t('finNFSe', '0') +
      t('cLocEmi', d.codMunEmissor) +
      prest +
      toma +
      t('indDest', '0') +
      serv +
      valoresDps,
    `Id="${d.idDps}"`,
  )
  const dps = bloco('DPS', infDPS, `${NS} ${VERSAO}`)

  // ── infNFSe (envolve a DPS) ──
  const endPrest = prestador.endereco
  const emit = bloco(
    'emit',
    doc(prestador) +
      t('IM', prestador.im) +
      t('xNome', prestador.nome) +
      bloco(
        'enderNac',
        t('xLgr', endPrest.logradouro) +
          t('nro', endPrest.numero) +
          t('xCpl', endPrest.complemento) +
          t('xBairro', endPrest.bairro) +
          t('cMun', endPrest.codMunicipio) +
          t('UF', endPrest.uf) +
          t('CEP', endPrest.cep),
      ) +
      t('fone', prestador.fone),
  )

  // MEI: so o valor liquido pode ser informado (E1302).
  const valoresNfse = bloco(
    'valores',
    (mei
      ? ''
      : t('vBC', n2(valores.vBC)) +
        t('pAliqAplic', n2(valores.aliquota)) +
        t('vISSQN', n2(valores.vISSQN)) +
        t('vTotalRet', n2(valores.vTotalRet))) + t('vLiq', n2(valores.vLiquido)),
  )

  const infNFSe = bloco(
    'infNFSe',
    t('xLocEmi', d.localEmissao) +
      t('xLocPrestacao', d.localPrestacao) +
      t('nNFSe', d.nNFSe) +
      t('cLocIncid', d.codMunIncidencia) +
      t('xLocIncid', d.localIncidencia) +
      t('xTribNac', d.descTribNac) +
      t('verAplic', VER_APLIC) +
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

  return `${CABECALHO_XML}\n${AVISO_XML}\n${bloco('NFSe', infNFSe, `${VERSAO} ${NS}`)}`
}

// ── Evento e101101 (Cancelamento de NFS-e), Anexo II do leiaute 1.02 ──
export function montarXmlEventoCancelamentoNfse(d: {
  chaveNfse: string
  autor: { cnpj?: string; cpf?: string }
  dhEvento: string
  nDFSe: string
  codigoMotivo: string // 1=Erro na emissao 2=Servico nao prestado 9=Outros
  justificativa: string
}): string {
  const idPedido = `${d.chaveNfse}101101`
  const infPedReg = bloco(
    'infPedReg',
    t('tpAmb', '2') +
      t('verAplic', VER_APLIC) +
      t('dhEvento', d.dhEvento) +
      (d.autor.cnpj ? t('CNPJAutor', d.autor.cnpj) : t('CPFAutor', d.autor.cpf)) +
      t('chNFSe', d.chaveNfse) +
      bloco('e101101', t('xDesc', 'Cancelamento de NFS-e') + t('cMotivo', d.codigoMotivo) + t('xMotivo', d.justificativa)),
    `Id="PRE${idPedido}"`,
  )
  const infEvento = bloco(
    'infEvento',
    t('verAplic', VER_APLIC) +
      t('ambGer', '2') +
      t('nSeqEvento', '001') +
      t('dhProc', d.dhEvento) +
      t('nDFSe', d.nDFSe) +
      bloco('pedRegEvento', infPedReg, VERSAO),
    `Id="EVT${idPedido}001"`,
  )
  return `${CABECALHO_XML}\n${AVISO_XML}\n${bloco('evento', infEvento, `${VERSAO} ${NS}`)}`
}
