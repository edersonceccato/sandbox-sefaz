// ─────────────────────────────────────────────
// Service da NFS-e (padrao NACIONAL - Sefin Nacional, leiaute 1.02).
// As regras usam os codigos oficiais dos Anexos I e II (ver catalogos/nfse-regras).
// O sandbox emite sempre como: emitente = prestador (tpEmit 1), operacao
// tributavel (tribISSQN 1), sem regime especial e municipio conveniado.
// Prazo de cancelamento: cada municipio parametriza o seu (E0822); aqui e
// configuravel e o padrao e 30 dias.
// ─────────────────────────────────────────────

import { CATALOGO_NFSE, CATALOGO_NFSE_EVENTO, CODIGOS_NFSE } from '../../catalogos/nfse'
import { MUNICIPIOS_IBGE } from '../../catalogos/nfse-municipios'
import {
  SERVICOS_NACIONAIS,
  SERVICOS_COM_DEDUCAO_NO_SIMPLES,
  SERVICOS_ISS_NO_LOCAL_PRESTACAO,
  SERVICOS_SEM_MINIMO_DE_2,
} from '../../catalogos/nfse-servicos'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, rejeicao, rejeicaoCancelamento, resolverSimulacao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { justificativaValida, processarCancelamento } from '../../shared/motor/cancelamento'
import { DocumentoDoEvento } from '../../shared/motor/evento'
import { umPorVez } from '../../shared/motor/fila'
import { carimbarCancelado } from '../../shared/pdf/carimbo'
import { prazoExpirado } from '../../shared/utils/datas'
import { cnpjValido, cpfValido, limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { calcularDvModulo11, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { CODIGO_UF } from '../../shared/utils/uf'
import { DadosEndereco } from '../../shared/schemas/comuns'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { dataHoraSefaz, dataIso } from '../../shared/xml/base-xml'
import { montarXmlNfse, montarXmlEventoCancelamentoNfse, DadosNfseXml, EnderecoNfse } from '../../shared/xml/nfse.xml'
import { gerarDanfse } from '../../shared/pdf/danfse.pdf'
import { INDICADORES_OPERACAO } from '../../catalogos/nfse-ibscbs'
import { calcularIbsCbs, regraVioladaIbsCbs, resolverIbsCbs } from './nfse.ibscbs'
import { dpsJaUsada, gravarSubstituicao } from './nfse.repository'
import { DadosEmitirNfse, DadosCancelarNfse, DadosSubstituirNfse } from './nfse.schemas'

const AGUAS_MARITIMAS = '0000000'

// Subitens que exigem o grupo obra (E0370) ou o grupo atvEvento (E0390).
const SERVICOS_COM_OBRA = new Set([
  '070201', '070202', '070401', '070501', '070502', '070601', '070602',
  '070701', '070801', '071701', '071901', '141403', '141404',
])
const exigeEvento = (cTribNac: string) => cTribNac.startsWith('12') || cTribNac.startsWith('1710')

const ufDoMunicipio = (codigo: string) => Object.keys(CODIGO_UF).find((uf) => CODIGO_UF[uf] === codigo.slice(0, 2))
const municipioExiste = (codigo: string) => Object.hasOwn(MUNICIPIOS_IBGE, codigo)
const telefone = (fone?: string) => {
  const numeros = somenteDigitos(fone ?? '')
  return /^\d{6,20}$/.test(numeros) ? numeros : undefined
}

// Campos ja normalizados, usados tanto na validacao quanto na montagem do XML.
function normalizar(dados: DadosEmitirNfse) {
  const cTribNac = somenteDigitos(dados.servico.codTribNacional)
  const cLocEmi = somenteDigitos(dados.codMunicipio)
  return {
    opSimpNac: dados.prestador.opSimpNac ?? (dados.prestador.optanteSimples ? '3' : '1'),
    docPrestador: limparDocumento(dados.prestador.documento),
    docTomador: dados.tomador && limparDocumento(dados.tomador.documento),
    cTribNac,
    cLocEmi,
    cLocPrestacao: dados.servico.codMunPrestacao ? somenteDigitos(dados.servico.codMunPrestacao) : cLocEmi,
    competencia: dados.competencia ?? dataIso(new Date()),
  } as const
}

const contextoIbsCbs = (dados: DadosEmitirNfse) => {
  const { opSimpNac, competencia, cTribNac, cLocPrestacao } = normalizar(dados)
  return { pedido: dados.ibsCbs, opSimpNac, competencia, cTribNac, aguasMaritimas: cLocPrestacao === AGUAS_MARITIMAS }
}

// Calculo em centavos inteiros, para nao herdar erro de ponto flutuante.
// vLiq = vServ - descontos - ISSQN retido; vBC = vServ - desconto incondicionado - deducoes.
function calcularValores(v: DadosEmitirNfse['valores'], mei: boolean) {
  const centavos = (n = 0) => Math.round(n * 100)
  const servico = centavos(v.valorServico)
  const bc = servico - centavos(v.descontoIncondicionado) - centavos(v.deducoes)
  const issqn = mei ? 0 : Math.round((bc * centavos(v.aliquota)) / 10000)
  const retido = v.issRetido ? issqn : 0
  const liquido = servico - centavos(v.descontoIncondicionado) - centavos(v.descontoCondicionado) - retido
  return { vBC: bc / 100, vISSQN: issqn / 100, vTotalRet: retido / 100, vLiquido: liquido / 100 }
}

// Primeiro campo do endereco nacional que nao atende o XSD (null = endereco valido).
function campoInvalidoEndereco(e: DadosEndereco): string | null {
  const texto = (v: string | undefined, max: number) => {
    const s = (v ?? '').trim()
    return s.length <= max && /^[ -ÿ]+$/.test(s)
  }
  if (!/^\d{7}$/.test(somenteDigitos(e.codMunicipio ?? ''))) return 'endNac/cMun'
  if (!/^\d{8}$/.test(somenteDigitos(e.cep ?? ''))) return 'endNac/CEP'
  if (!texto(e.logradouro, 255)) return 'xLgr'
  if (!texto(e.numero, 60)) return 'nro'
  if (e.complemento?.trim() && !texto(e.complemento, 156)) return 'xCpl'
  if (!texto(e.bairro, 60)) return 'xBairro'
  return null
}

function enderecoParaXml(e: DadosEndereco): EnderecoNfse {
  const cMun = somenteDigitos(e.codMunicipio ?? '')
  return {
    logradouro: (e.logradouro ?? '').trim(),
    numero: (e.numero ?? '').trim(),
    complemento: e.complemento?.trim(),
    bairro: (e.bairro ?? '').trim(),
    codMunicipio: cMun,
    uf: ufDoMunicipio(cMun),
    cep: somenteDigitos(e.cep ?? ''),
  }
}

// Na Sefin o endereco do prestador vem do cadastro CNPJ. O sandbox nao tem cadastro:
// o que o payload nao trouxer sai preenchido, pois o grupo e obrigatorio na NFS-e.
function enderecoDoPrestador({ prestador }: DadosEmitirNfse, cLocEmi: string): DadosEndereco {
  const e = prestador.endereco
  return {
    ...e,
    logradouro: e?.logradouro?.trim() || 'NAO INFORMADO',
    numero: e?.numero?.trim() || 'S/N',
    bairro: e?.bairro?.trim() || 'NAO INFORMADO',
    cep: e?.cep || '00000000',
    codMunicipio: cLocEmi,
  }
}

// Codigo oficial da primeira regra violada (null = autorizada), na ordem do leiaute.
function regraVioladaNfse(dados: DadosEmitirNfse): { codigo: string; complemento?: string } | null {
  const { opSimpNac, docPrestador, docTomador, cTribNac, cLocEmi, cLocPrestacao } = normalizar(dados)
  const { prestador, tomador, servico, valores } = dados
  const mei = opSimpNac === '2'
  const codigo = (c: string, complemento?: string) => ({ codigo: c, complemento })

  // Identificacao da DPS. Faixa de serie de aplicativo proprio: 0 a 49999.
  if (Number(dados.serieDps ?? 1) > 49999) return codigo('E0010')
  if (dados.competencia && dados.competencia > dataIso(new Date())) return codigo('E0015')
  if (!municipioExiste(cLocEmi)) return codigo('E0037')

  // Prestador
  const prestadorPf = docPrestador.length === 11
  if (prestadorPf ? !cpfValido(docPrestador) : !cnpjValido(docPrestador)) return codigo(prestadorPf ? 'E0096' : 'E0080')
  const munPrestador = somenteDigitos(prestador.endereco?.codMunicipio ?? '')
  if (munPrestador && munPrestador !== cLocEmi) return codigo(opSimpNac !== '1' ? 'E0041' : prestadorPf ? 'E0099' : 'E0084')
  const campoPrestador = campoInvalidoEndereco(enderecoDoPrestador(dados, cLocEmi))
  if (campoPrestador) return codigo(CODIGOS_NFSE.SCHEMA_INVALIDO, `emit/enderNac/${campoPrestador.replace('endNac/', '')}`)

  // Tomador
  const endTomador = tomador?.endereco
  if (docTomador !== undefined) {
    const tomadorPf = docTomador.length === 11
    if (tomadorPf ? !cpfValido(docTomador) : !cnpjValido(docTomador)) return codigo(tomadorPf ? 'E0206' : 'E0188')
    if (!tomadorPf && docTomador === docPrestador) return codigo('E0202')
  } else if (valores.issRetido) return codigo('E0204')
  if (endTomador) {
    const campo = campoInvalidoEndereco(endTomador)
    if (campo) return codigo(CODIGOS_NFSE.SCHEMA_INVALIDO, `toma/end/${campo}`)
    if (!municipioExiste(somenteDigitos(endTomador.codMunicipio!))) return codigo('E0238')
  } else if (valores.issRetido) return codigo('E0237')
  else if (cTribNac === '170501') return codigo('E0241') // ISSQN devido no municipio do tomador

  // Servico
  if (cLocPrestacao !== AGUAS_MARITIMAS && !municipioExiste(cLocPrestacao)) return codigo('E0302')
  if (!Object.hasOwn(SERVICOS_NACIONAIS, cTribNac)) return codigo('E0310')
  // 99.XX.XX e sempre "nao incidencia", e o sandbox so emite operacao tributavel.
  if (cTribNac.startsWith('99')) return codigo('E0532')
  if (SERVICOS_COM_OBRA.has(cTribNac) !== Boolean(servico.obra)) return codigo(servico.obra ? 'E0372' : 'E0370')
  if (exigeEvento(cTribNac) !== Boolean(servico.evento)) return codigo(servico.evento ? 'E0392' : 'E0390')

  // Valores
  const { valorServico, descontoIncondicionado, descontoCondicionado, deducoes, aliquota, issRetido } = valores
  const { vBC, vLiquido } = calcularValores(valores, mei)
  if (descontoIncondicionado !== undefined && descontoIncondicionado >= valorServico) return codigo('E0431')
  if (descontoCondicionado !== undefined && descontoCondicionado >= valorServico) return codigo('E0432')
  if (vBC < 0) return codigo('E0427')
  if (vLiquido < 0) return codigo('E0428')
  if (deducoes !== undefined) {
    if (mei) return codigo('E0436')
    if (opSimpNac === '3' && !SERVICOS_COM_DEDUCAO_NO_SIMPLES.has(cTribNac)) return codigo('E0455')
    // O desconto incondicionado nao entra nessa conta (observacao da propria regra).
    const aliquotaEfetiva = ((valorServico - deducoes) * aliquota) / valorServico
    if (!SERVICOS_SEM_MINIMO_DE_2.has(cTribNac) && aliquotaEfetiva < 2) return codigo('E0447')
  }

  // Tributacao municipal
  if (mei && issRetido) return codigo('E0583')
  if (aliquota > 5) return codigo('E0595')
  if (mei && aliquota > 0) return codigo('E0600')
  if (opSimpNac === '3' && issRetido && aliquota < 1.8) return codigo('E0621')

  // IBS/CBS
  const violada = regraVioladaIbsCbs(contextoIbsCbs(dados), Boolean(endTomador))
  if (violada) return codigo(violada)
  if (dados.ibsCbs?.imovel && !municipioExiste(dados.ibsCbs.imovel.codMunicipio)) return codigo('E0929')
  return null
}

function validarNfse(dados: DadosEmitirNfse): Codigo | null {
  const violada = regraVioladaNfse(dados)
  if (!violada) return null
  const codigo = CATALOGO_NFSE[violada.codigo]
  return violada.complemento ? { ...codigo, mensagem: `${codigo.mensagem} (${violada.complemento})` } : codigo
}

// Tipo (1=CPF, 2=CNPJ) + inscricao federal com 14 posicoes, usados na chave e no Id da DPS.
const inscricaoFederal = (doc: string) => (doc.length === 11 ? '1' : '2') + doc.slice(0, 14).padStart(14, '0')

// Chave de 50 posicoes (NT 009, item 2.17): cMun(7) + ambGer(1) + tipo e inscricao
// federal(15) + nNFSe(13) + AAMM(4) + serie da DPS(5) + codigo aleatorio(4) + DV modulo 11.
function gerarChaveNfse(cMun: string, doc: string, nNFSe: string, serie: string, emissao: Date): string {
  const aamm = dataIso(emissao).slice(2, 7).replace('-', '')
  const aleatorio = String(Math.floor(Math.random() * 1e4)).padStart(4, '0')
  const base = cMun + '2' + inscricaoFederal(doc) + nNFSe.padStart(13, '0') + aamm + serie.padStart(5, '0') + aleatorio
  return base + calcularDvModulo11(base)
}

// Id da DPS: municipio + inscricao federal + serie(5) + numero(15).
const montarIdDps = (cMun: string, doc: string, serie: string, nDPS: string) =>
  `DPS${cMun}${inscricaoFederal(doc)}${serie.padStart(5, '0')}${nDPS.padStart(15, '0')}`

export function emitirNfse(dados: DadosEmitirNfse): Promise<RespostaEmissao> {
  return umPorVez(filaDoPrestador(dados), () => emitir(dados))
}

const filaDoPrestador = (dados: DadosEmitirNfse) => `NFSE|${limparDocumento(dados.prestador.documento)}`

interface Substituicao {
  original: DocumentoDoEvento
  dados: DadosSubstituirNfse['substituicao'] // com a chave ja normalizada
}

function emitir(dados: DadosEmitirNfse, substituicao?: Substituicao): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_NFSE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_NFSE.GERADA,
    validar: async () => {
      const violada = substituicao && regraVioladaSubstituicao(dados, substituicao)
      if (violada) return CATALOGO_NFSE[violada]
      const rejeitado = validarNfse(dados)
      if (rejeitado || dados.nDPS === undefined) return rejeitado
      const { cLocEmi, docPrestador } = normalizar(dados)
      const idDps = montarIdDps(cLocEmi, docPrestador, dados.serieDps ?? '1', String(Number(dados.nDPS)))
      return (await dpsJaUsada(docPrestador, idDps)) ? CATALOGO_NFSE.E0014 : null
    },
    persistir: async (cstat, codigo) => {
      const n = normalizar(dados)
      const { prestador, tomador, servico, valores } = dados
      const mei = n.opSimpNac === '2'
      const cMunEmissor = n.cLocEmi.slice(0, 7).padStart(7, '0')
      const serie = dados.serieDps ?? '1'

      // Numeracao auto-incremento por prestador + municipio (a chave oficial da duplicidade
      // tambem usa o municipio): nNFSe e nDFSe; e nDPS tambem por serie.
      const nNFSe = await resolverNumeroDocumento(`NFSE|${cMunEmissor}|${n.docPrestador}`)
      const nDPS = await resolverNumeroDocumento(`DPS|${Number(serie)}|${n.docPrestador}`, dados.nDPS)
      const nDFSe = await resolverNumeroDocumento(`DFSE|${cMunEmissor}|${n.docPrestador}`)
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()
      const chaveNfse = gerarChaveNfse(cMunEmissor, n.docPrestador, nNFSe, serie, dhEmi)

      const nomeMunicipio = (cod: string) =>
        cod === AGUAS_MARITIMAS ? 'ÁGUAS MARÍTIMAS' : (MUNICIPIOS_IBGE[cod] ?? dados.municipio)
      const endTomador = tomador?.endereco

      // Local de incidencia do ISSQN (LC 116, art. 3): prestacao, tomador ou prestador.
      let cLocIncid = cMunEmissor
      if (SERVICOS_ISS_NO_LOCAL_PRESTACAO.has(n.cTribNac) && n.cLocPrestacao !== AGUAS_MARITIMAS) cLocIncid = n.cLocPrestacao
      if (n.cTribNac === '170501' && endTomador?.codMunicipio) cLocIncid = somenteDigitos(endTomador.codMunicipio)

      const valoresNfse = { ...valores, ...calcularValores(valores, mei) }

      // IBS/CBS: o municipio de incidencia depende do cIndOp.
      const grupoIbsCbs = resolverIbsCbs(contextoIbsCbs(dados))
      const local = grupoIbsCbs?.cIndOp && INDICADORES_OPERACAO[grupoIbsCbs.cIndOp]
      const cLocIbs =
        local === 'PRESTADOR'
          ? cMunEmissor
          : local === 'PRESTACAO'
            ? n.cLocPrestacao
            : somenteDigitos(endTomador?.codMunicipio ?? '') || cMunEmissor

      const dadosNfse: DadosNfseXml = {
        chaveNfse,
        idDps: montarIdDps(cMunEmissor, n.docPrestador, serie, nDPS),
        nNFSe,
        nDFSe,
        serie,
        nDPS,
        substituicao: substituicao?.dados,
        codMunEmissor: cMunEmissor,
        localEmissao: nomeMunicipio(cMunEmissor),
        codMunPrestacao: n.cLocPrestacao,
        localPrestacao: nomeMunicipio(n.cLocPrestacao),
        codMunIncidencia: cLocIncid,
        localIncidencia: nomeMunicipio(cLocIncid),
        descTribNac: SERVICOS_NACIONAIS[n.cTribNac] ?? servico.descricaoTributacao ?? servico.descricao.slice(0, 600),
        dhEmiNfse: dataHoraSefaz(dhEmi),
        dhEmiDps: dataHoraSefaz(dhEmi),
        competencia: n.competencia,
        cstat: mei ? '107' : '100',
        prestador: {
          cnpj: n.docPrestador.length === 11 ? undefined : n.docPrestador,
          cpf: n.docPrestador.length === 11 ? n.docPrestador : undefined,
          nome: prestador.nome,
          im: prestador.inscricaoMunicipal,
          fone: telefone(prestador.fone ?? prestador.endereco?.fone),
          endereco: enderecoParaXml(enderecoDoPrestador(dados, cMunEmissor)),
          opSimpNac: n.opSimpNac,
        },
        tomador: tomador && {
          cnpj: n.docTomador!.length === 11 ? undefined : n.docTomador,
          cpf: n.docTomador!.length === 11 ? n.docTomador : undefined,
          nome: tomador.nome,
          fone: telefone(tomador.fone ?? endTomador?.fone),
          endereco: endTomador && enderecoParaXml(endTomador),
        },
        servico: { codTribNacional: n.cTribNac, descricao: servico.descricao, obra: servico.obra, evento: servico.evento },
        valores: valoresNfse,
        ibsCbs: grupoIbsCbs
          ? {
              ...grupoIbsCbs,
              ...calcularIbsCbs(grupoIbsCbs, n.competencia, valoresNfse),
              consumidorFinal: dados.ibsCbs?.consumidorFinal,
              imovel: dados.ibsCbs?.imovel,
              codMunIncidencia: cLocIbs,
              localIncidencia: nomeMunicipio(cLocIbs),
            }
          : undefined,
      }

      const xml = montarXmlNfse(dadosNfse)
      const pdfBase64 = await gerarDanfse(dadosNfse, endTomador && nomeMunicipio(somenteDigitos(endTomador.codMunicipio ?? '')))

      const novo = {
        tipo: 'NFSE',
        chaveAcesso: chaveNfse,
        numero: nNFSe,
        serie,
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: n.docPrestador,
        destinatarioDoc: n.docTomador,
        valorTotal: valores.valorServico,
        xml,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      }
      const documento = substituicao
        ? await gravarSubstituicao(novo, ...(await cancelarPorSubstituicao(substituicao, chaveNfse, dhEmi)))
        : await documentosRepo.criar(novo)

      return {
        documentoId: documento.id,
        chaveAcesso: chaveNfse,
        protocolo,
        xml,
        pdfBase64,
        dados: { nNFSe, nDPS, ...(substituicao && { chaveSubstituida: substituicao.dados.chaveSubstituida }) },
      }
    },
  })
}

// ── Substituicao: nova NFS-e e cancelamento da original (evento e105102) ──

export function substituirNfse(dados: DadosSubstituirNfse): Promise<RespostaEmissao> {
  const chaveSubstituida = limparDocumento(dados.substituicao.chaveSubstituida)
  // As duas filas: a da emissao e a do cancelamento/eventos da NFS-e substituida.
  return umPorVez(filaDoPrestador(dados), () =>
    umPorVez(`cancelar|${chaveSubstituida}`, async () => {
      const simulado = resolverSimulacao(CATALOGO_NFSE, dados._simular)
      if (simulado && !simulado.sucesso) return rejeicao(simulado)

      // Sem uma NFS-e valida para cancelar nao ha o que gravar, nem com o sucesso forcado.
      const { cLocEmi, docPrestador } = normalizar(dados)
      const chaveValida =
        /^\d{9}[0-9A-Z]{14}\d{22}[0-9A-Z]{4}\d$/.test(chaveSubstituida) &&
        calcularDvModulo11(chaveSubstituida.slice(0, 49)) === Number(chaveSubstituida[49]) &&
        chaveSubstituida.startsWith(cLocEmi) &&
        chaveSubstituida.slice(8, 23) === inscricaoFederal(docPrestador)
      if (!chaveValida) return rejeicao(CATALOGO_NFSE.E0042)
      const original = await documentosRepo.buscarPorChave(chaveSubstituida)
      if (!original || original.tipo !== 'NFSE') return rejeicao(CATALOGO_NFSE.E0044)
      if (original.status === 'CANCELADO') return rejeicao(CATALOGO_NFSE.E0046)

      return emitir(
        { ...dados, competencia: dados.competencia ?? competenciaDe(original) },
        { original, dados: { ...dados.substituicao, chaveSubstituida } },
      )
    }),
  )
}

const competenciaDe = (nfse: DocumentoDoEvento) =>
  (nfse.payload as unknown as DadosEmitirNfse).competencia ?? dataIso(nfse.emitidoEm)

// Prazo, motivo e campos que a substituta nao pode alterar (E0050 a E0078). As regras E0056 e
// E0058 dependem de parametro do municipio e ficam desligadas.
function regraVioladaSubstituicao(dados: DadosEmitirNfse, { original, dados: subst }: Substituicao): string | null {
  // Desenquadramento e enquadramento no Simples (01 e 02) nao tem prazo.
  const semPrazo = subst.codigoMotivo === '01' || subst.codigoMotivo === '02'
  if (!semPrazo && prazoExpirado(original.emitidoEm, ambiente.PRAZO_CANCELAMENTO_NFSE_HORAS)) return 'E0050'

  const payload = original.payload as unknown as DadosEmitirNfse
  const antes = normalizar({ ...payload, competencia: competenciaDe(original) })
  const depois = normalizar(dados)
  const mudouServico =
    antes.competencia !== depois.competencia ||
    antes.cTribNac !== depois.cTribNac ||
    antes.cLocPrestacao !== depois.cLocPrestacao
  const mudouTomadorOuValor =
    antes.competencia !== depois.competencia ||
    (antes.docTomador !== undefined && antes.docTomador !== depois.docTomador) ||
    payload.valores.valorServico !== dados.valores.valorServico

  if (depois.opSimpNac === '1') {
    if (mudouServico) return { '1': 'E0059', '2': 'E0062', '3': 'E0064' }[antes.opSimpNac]
  } else if (mudouTomadorOuValor) return { '1': 'E0060', '2': 'E0061', '3': 'E0063' }[antes.opSimpNac]

  if (subst.codigoMotivo === '99' && !subst.motivo) return 'E0078'
  return null
}

// Evento e105102 e a mudanca na NFS-e substituida.
async function cancelarPorSubstituicao({ original, dados }: Substituicao, chaveSubstituta: string, dhEvento: Date) {
  const protocolo = gerarProtocolo()
  const { cstat, mensagem } = CATALOGO_NFSE[CODIGOS_NFSE.CANCELAMENTO_HOMOLOGADO]
  const xmlEvento = xmlDoEvento(original, protocolo, dhEvento, dados.codigoMotivo, dados.motivo, chaveSubstituta)
  const evento = {
    documentoId: original.id,
    tpEvento: '105102',
    descricao: DESCRICAO_SUBSTITUICAO,
    sequencia: 1,
    protocolo,
    cstat,
    xml: xmlEvento,
    dados: { ...dados, chaveSubstituta },
    criadoEm: dhEvento,
  }
  const mudanca = {
    pdfBase64: original.pdfBase64 && (await carimbarCancelado(original.pdfBase64, 'SUBSTITUÍDA')), // NT 008, 2.5.2
    status: 'CANCELADO',
    cstat,
    motivo: mensagem,
    canceladoEm: dhEvento,
    justificativaCancelamento: dados.motivo ?? DESCRICAO_SUBSTITUICAO,
    protocoloCancelamento: protocolo,
    xmlEvento,
  }
  return [evento, mudanca] as const
}

const DESCRICAO_SUBSTITUICAO = 'Cancelamento de NFS-e por Substituição'

function xmlDoEvento(
  nfse: DocumentoDoEvento,
  protocolo: string,
  dhEvento: Date,
  codigoMotivo: string,
  justificativa?: string,
  chaveSubstituta?: string,
) {
  const autor = nfse.emitenteCnpj ?? ''
  return montarXmlEventoCancelamentoNfse({
    chaveNfse: nfse.chaveAcesso!,
    autor: autor.length === 11 ? { cpf: autor } : { cnpj: autor },
    dhEvento: dataHoraSefaz(dhEvento),
    // O sandbox nao numera eventos: reaproveita o final do protocolo simulado.
    nDFSe: protocolo.slice(-13),
    codigoMotivo,
    justificativa,
    chaveSubstituta,
  })
}

export async function cancelarNfse(dados: DadosCancelarNfse): Promise<RespostaCancelamento> {
  // A falta da justificativa nao tem codigo proprio: xMotivo e obrigatorio no XSD (E1235).
  if (!dados._simular && !justificativaValida(dados.justificativa)) {
    const schema = CATALOGO_NFSE_EVENTO[CODIGOS_NFSE.SCHEMA_INVALIDO]
    return rejeicaoCancelamento({ ...schema, mensagem: `${schema.mensagem} (e101101/xMotivo: de 15 a 255 caracteres)` })
  }

  const resposta = await processarCancelamento({
    tipo: 'NFSE',
    catalogo: CATALOGO_NFSE_EVENTO,
    chaveAcesso: limparDocumento(dados.chaveAcesso),
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_NFSE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_NFSE.NAO_ENCONTRADA,
    codigoJaCancelado: CODIGOS_NFSE.JA_CANCELADA,
    codigoPrazoExcedido: CODIGOS_NFSE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_NFSE.SCHEMA_INVALIDO,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_NFSE_HORAS,
    // A justificativa so falta quando o sucesso foi forcado com _simular.
    gerarEventoXml: (nfse, protocolo, dhEvento) =>
      xmlDoEvento(nfse, protocolo, dhEvento, dados.codigoMotivo ?? '9', dados.justificativa?.trim() || 'Cancelamento de treinamento'),
  })

  // O E0840 cita o evento ja vinculado, que pode ser o da substituicao.
  if (resposta.cstat === CODIGOS_NFSE.JA_CANCELADA && !dados._simular) {
    const nfse = await documentosRepo.buscarPorChave(limparDocumento(dados.chaveAcesso))
    if (nfse?.xmlEvento?.includes('<e105102>')) {
      resposta.mensagem = resposta.mensagem.replace('evento de Cancelamento de NFS-e', `evento de ${DESCRICAO_SUBSTITUICAO}`)
    }
  }
  return resposta
}
