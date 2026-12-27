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
  substituicao?: { chaveSubstituida: string; codigoMotivo: string; motivo?: string }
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
  ibsCbs?: {
    cst: string
    cClassTrib: string
    cIndOp?: string
    consumidorFinal?: boolean
    imovel?: {
      codMunicipio: string
      unidades?: {
        inscricaoFiscal?: string
        cib?: string
        endereco?: { cep: string; logradouro: string; numero: string; complemento?: string; bairro: string }
      }[]
    }
    codMunIncidencia: string // cLocalidadeIncid (IBGE)
    localIncidencia: string
    vTotNF: number
    // So existe quando o cClassTrib indica tributacao.
    tributos?: { vBC: number; uf: TributoIbsCbs; mun: TributoIbsCbs; fed: TributoIbsCbs; vIBSTot: number }
  }
}

interface TributoIbsCbs {
  aliquota: number
  reducao: number
  efetiva: number
  valor: number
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

  const ibs = d.ibsCbs
  const ibsCbsDps = ibs
    ? bloco(
        'IBSCBS',
        (ibs.consumidorFinal === undefined ? '' : t('indFinal', ibs.consumidorFinal ? '1' : '0')) +
          t('cIndOp', ibs.cIndOp) +
          (ibs.imovel
            ? bloco(
                'imovel',
                t('cMun', ibs.imovel.codMunicipio) +
                  (ibs.imovel.unidades ?? [])
                    .map((u) =>
                      bloco(
                        'gUnidImob',
                        t('inscImobFisc', u.inscricaoFiscal) +
                          t('cCIB', u.cib) +
                          (u.endereco
                            ? bloco(
                                'end',
                                t('CEP', u.endereco.cep.replace('-', '')) +
                                  t('xLgr', u.endereco.logradouro) +
                                  t('nro', u.endereco.numero) +
                                  t('xCpl', u.endereco.complemento) +
                                  t('xBairro', u.endereco.bairro),
                              )
                            : ''),
                      ),
                    )
                    .join(''),
              )
            : '') +
          bloco('valores', bloco('trib', t('CST', ibs.cst) + t('cClassTrib', ibs.cClassTrib))),
      )
    : ''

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
      (d.substituicao
        ? bloco(
            'subst',
            t('chSubstda', d.substituicao.chaveSubstituida) +
              t('cMotivo', d.substituicao.codigoMotivo) +
              t('xMotivo', d.substituicao.motivo),
          )
        : '') +
      prest +
      toma +
      t('indDest', '0') +
      serv +
      valoresDps +
      ibsCbsDps,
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

  // Aliquotas e totais do IBS/CBS. Sem tributacao, so o vTotNF (E1518, E1524, E1562 e E1573).
  const tributo = (tag: string, sufixo: string, x: TributoIbsCbs) =>
    bloco(
      tag,
      t(`p${sufixo}`, n2(x.aliquota)) +
        (x.reducao ? t(`pRedAliq${sufixo.replace('IBS', '')}`, n2(x.reducao)) : '') +
        t(`pAliqEfet${sufixo.replace('IBS', '')}`, n2(x.efetiva)),
    )
  const trib = ibs?.tributos
  const ibsCbsNfse = ibs
    ? bloco(
        'IBSCBS',
        (trib
          ? t('cLocalidadeIncid', ibs.codMunIncidencia) +
            t('xLocalidadeIncid', ibs.localIncidencia) +
            bloco(
              'valores',
              t('vBC', n2(trib.vBC)) +
                tributo('uf', 'IBSUF', trib.uf) +
                tributo('mun', 'IBSMun', trib.mun) +
                tributo('fed', 'CBS', trib.fed),
            )
          : '') +
          bloco(
            'totCIBS',
            t('vTotNF', n2(ibs.vTotNF)) +
              (trib
                ? bloco(
                    'gIBS',
                    t('vIBSTot', n2(trib.vIBSTot)) +
                      bloco('gIBSUFTot', t('vIBSUF', n2(trib.uf.valor))) +
                      bloco('gIBSMunTot', t('vIBSMun', n2(trib.mun.valor))),
                  ) + bloco('gCBS', t('vCBS', n2(trib.fed.valor)))
                : ''),
          ),
      )
    : ''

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
      ibsCbsNfse +
      dps,
    `Id="NFS${d.chaveNfse}"`,
  )

  return `${CABECALHO_XML}\n${AVISO_XML}\n${bloco('NFSe', infNFSe, `${VERSAO} ${NS}`)}`
}

// ── Eventos e101101 (Cancelamento de NFS-e) e e105102 (Cancelamento por Substituicao,
// quando ha chaveSubstituta), Anexo II do leiaute 1.02 ──
export function montarXmlEventoCancelamentoNfse(d: {
  chaveNfse: string
  autor: { cnpj?: string; cpf?: string }
  dhEvento: string
  nDFSe: string
  codigoMotivo: string // e101101: 1=Erro na emissao 2=Servico nao prestado 9=Outros; e105102: 01 a 05 e 99
  justificativa?: string // obrigatoria so no e101101
  chaveSubstituta?: string
}): string {
  const tipo = d.chaveSubstituta ? '105102' : '101101'
  const idPedido = `${d.chaveNfse}${tipo}`
  const infPedReg = bloco(
    'infPedReg',
    t('tpAmb', '2') +
      t('verAplic', VER_APLIC) +
      t('dhEvento', d.dhEvento) +
      (d.autor.cnpj ? t('CNPJAutor', d.autor.cnpj) : t('CPFAutor', d.autor.cpf)) +
      t('chNFSe', d.chaveNfse) +
      bloco(
        `e${tipo}`,
        t('xDesc', d.chaveSubstituta ? 'Cancelamento de NFS-e por Substituição' : 'Cancelamento de NFS-e') +
          t('cMotivo', d.codigoMotivo) +
          t('xMotivo', d.justificativa) +
          t('chSubstituta', d.chaveSubstituta),
      ),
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
