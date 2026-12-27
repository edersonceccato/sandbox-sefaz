// ─────────────────────────────────────────────
// Service do CT-e OS (modelo 67). Regras: MOC CT-e 4.00, Anexo I, item 2.2
// (H013 a H120) e NT 2025.001, item 14. As que valem tambem para o CT-e vem
// de ../cte/cte.service. BP-e (63) e GTV-e (64) nao existem no sandbox: as
// rejeicoes que dependem da base deles (892-896, 883-885) so via _simular.
// ─────────────────────────────────────────────

import { RespostaEmissao } from '../../shared/motor/motor'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { DIVISAS } from '../../shared/utils/uf'
import { limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { DadosCteosXml, montarXmlCteos } from '../../shared/xml/cteos.xml'
import { gerarDacteos } from '../../shared/pdf/dacteos.pdf'
import { participanteParaXml } from '../../shared/schemas/comuns'
import { cteRepo } from '../cte/cte.repository'
import {
  AutorizacaoCte,
  LIMITE_COMPLEMENTOS,
  LIMITE_VALOR_PRESTACAO,
  PAPEIS,
  autorizarCte,
  cfopDeTransporte,
  chaveDoModelo,
  faltaDesacordo,
  icmsDiverge,
  icmsForaDoSchema,
  mesmoDoc,
  numeroJaUsado,
  resolverIcms,
  resolverIndIeToma,
  serieReservada,
  substituicaoForaDoPrazo,
  ufInexistente,
  validarEmitente,
  validarIndIeToma,
  validarMunicipio,
  validarParticipante,
} from '../cte/cte.service'
import { DadosEmitirCteos } from './cteos.schemas'

const PESSOAS = '6'
const VALORES = '7'
const BAGAGEM = '8'
const TOLERANCIA_GTVE = 0.1

const limpar = (chave?: string) => (chave ? limparDocumento(chave) : undefined)

// Chaves, UFs e placa sem mascara.
function completar(dados: DadosEmitirCteos) {
  const local = (l: DadosEmitirCteos['inicioPrestacao']) => l && { ...l, uf: l.uf.toUpperCase() }
  const { modal } = dados
  return {
    ...dados,
    serie: String(Number(dados.serie)),
    inicioPrestacao: local(dados.inicioPrestacao),
    terminoPrestacao: local(dados.terminoPrestacao),
    percurso: (dados.percurso ?? []).map((uf) => uf.toUpperCase()),
    modal: modal && {
      ...modal,
      taf: modal.taf?.trim(),
      numeroRegistroEstadual: modal.numeroRegistroEstadual?.trim(),
      veiculo: modal.veiculo && { ...modal.veiculo, placa: modal.veiculo.placa.replace(/[\s-]/g, '').toUpperCase() },
    },
    documentosReferenciados: dados.documentosReferenciados?.map((d) => ({ ...d, chaveBpe: limpar(d.chaveBpe) })),
    gtves: dados.gtves?.map((g) => ({ ...g, chave: limparDocumento(g.chave) })),
    chaveCteCancelado: limpar(dados.chaveCteCancelado),
    chaveReferenciada: limpar(dados.chaveReferenciada),
  }
}
type DadosCompletos = ReturnType<typeof completar>

// Falha no schema do modal (cteModalRodoviarioOS_v4.00.xsd): TAF ou registro estadual, nunca os dois.
function modalForaDoSchema(m: NonNullable<DadosCompletos['modal']>): boolean {
  if (Boolean(m.taf) === Boolean(m.numeroRegistroEstadual)) return true
  if (m.taf ? !/^\d{12}$/.test(m.taf) : !/^\d{25}$/.test(m.numeroRegistroEstadual!)) return true
  const { veiculo } = m
  if (!veiculo) return false
  return !/^([A-Z]{2,3}\d{4}|[A-Z]{3,4}\d{3}|[A-Z0-9]{7})$/.test(veiculo.placa) || Boolean(veiculo.renavam && !/^\d{9,11}$/.test(veiculo.renavam))
}

// Grupo do modal, H015 a H018 e H023 a H027.
function validarModal(d: DadosCompletos): string | null {
  if (d.tpServico === VALORES) return d.modal ? '829' : null
  if (!d.modal) return '798'
  if (d.tpServico === PESSOAS) {
    const ufIni = d.inicioPrestacao!.uf
    const ufFim = d.terminoPrestacao!.uf
    if (ufIni !== 'EX' && ufFim !== 'EX') {
      if (ufIni === ufFim && !d.modal.numeroRegistroEstadual) return '839'
      if (ufIni !== ufFim && !d.modal.taf) return '840'
    }
    if (!d.modal.fretamento) return '841'
  }
  const { fretamento } = d.modal
  if (fretamento?.tipo === '1' && !fretamento.dataHoraViagem) return '837'
  if (d.tpCTe === '0' && d.tpServico === PESSOAS && fretamento?.dataHoraViagem && new Date(fretamento.dataHoraViagem).getTime() <= Date.now()) return '838'
  return modalForaDoSchema(d.modal) ? '580' : null
}

// H021: do inicio ao fim, cada UF faz divisa com a seguinte. So pessoas e obrigado a informar.
function percursoInvalido(d: DadosCompletos): boolean {
  const ufIni = d.inicioPrestacao?.uf
  const ufFim = d.terminoPrestacao?.uf
  if (!ufIni || !ufFim || (!d.percurso.length && (ufIni === ufFim || d.tpServico !== PESSOAS))) return false
  const rota = [ufIni, ...d.percurso, ufFim]
  return rota.slice(1).some((uf, i) => uf !== 'EX' && rota[i] !== 'EX' && !DIVISAS[rota[i]].split(' ').includes(uf))
}

// CT-e OS cancelado que este refaz (refCTeCanc), H037 a H043.
async function validarCteCancelado(d: DadosCompletos): Promise<string | null> {
  if (!d.chaveCteCancelado) return null
  if (d.tpServico === PESSOAS) return '815'
  if (!chaveDoModelo(d.chaveCteCancelado, '67')) return '856'
  const ref = await documentosRepo.buscarPorChave(d.chaveCteCancelado)
  if (!ref || ref.tipo !== 'CTEOS') return '824'
  if (ref.status !== 'CANCELADO') return '826'
  if (ref.emitenteCnpj !== limparDocumento(d.emitente.documento)) return '827'
  return ref.tpServico !== d.tpServico ? '830' : null
}

// H045 a H053.
function validarGtves(d: DadosCompletos): string | null {
  if (!d.gtves?.length) return null
  if (d.tpServico !== VALORES) return '881'
  const chaves = d.gtves.map((g) => g.chave)
  if (chaves.some((c) => !chaveDoModelo(c, '64'))) return '882'
  if (chaves.some((c) => c.slice(6, 20) !== limparDocumento(d.emitente.documento))) return '886'
  if (new Set(chaves).size !== chaves.length) return '887'
  const componentes = d.gtves.flatMap((g) => g.componentes)
  if (componentes.some((c) => c.tipo === '6' && !c.nome?.trim())) return '898'
  const total = componentes.reduce((soma, c) => soma + c.valor, 0)
  return Math.abs(total - d.valorTotal) > TOLERANCIA_GTVE + 1e-6 ? '899' : null
}

// Complemento (H101 a H113) e Substituicao (H061 a H075) contra o CT-e OS referenciado.
async function validarReferenciado(d: DadosCompletos): Promise<string | null> {
  const complemento = d.tpCTe === '1'
  const chave = d.chaveReferenciada ?? ''
  if (!chaveDoModelo(chave, '67')) return complemento ? '859' : '858'
  const ref = await documentosRepo.buscarPorChave(chave)
  if (!ref || ref.tipo !== 'CTEOS') return complemento ? '267' : '568'
  if (ref.status === 'CANCELADO') return complemento ? '655' : '569'
  if (!['0', '3'].includes(ref.tpCTe ?? '0')) return complemento ? '491' : '571'
  if (ref.emitenteCnpj !== limparDocumento(d.emitente.documento)) return complemento ? '269' : '510'
  if (await cteRepo.contarReferencias(chave, ['3'], ref.emitenteCnpj)) return complemento ? '657' : '570'
  const complementos = await cteRepo.contarReferencias(chave, ['1'], ref.emitenteCnpj)
  if (complemento && complementos >= LIMITE_COMPLEMENTOS) return '520'
  if (!complemento && complementos > 0) return '659'

  const orig = completar(ref.payload as unknown as DadosEmitirCteos)
  if (!complemento && (await faltaDesacordo(ref.id, orig.tomador))) return '739'
  if (d.tomador && !mesmoDoc(orig.tomador, d.tomador)) return complemento ? '804' : '552'
  if (somenteDigitos(orig.emitente.ie ?? '') !== somenteDigitos(d.emitente.ie ?? '')) return complemento ? '805' : '553'
  if (orig.inicioPrestacao?.uf !== d.inicioPrestacao?.uf) return complemento ? '811' : '559'
  if (orig.terminoPrestacao?.uf !== d.terminoPrestacao?.uf) return complemento ? '812' : '560'
  if (orig.tpServico !== d.tpServico) return complemento ? '835' : '834'
  return !complemento && substituicaoForaDoPrazo(ref) ? '563' : null
}

async function regraViolada(d: DadosCompletos): Promise<string | null> {
  const { inicioPrestacao: inicio, terminoPrestacao: termino, tomador, tpServico } = d
  const normalOuSubst = d.tpCTe !== '1'
  const icms = resolverIcms(d)
  // Schema: o ICMS do CT-e OS nao tem o grupo da substituicao tributaria (CST 60).
  if (icmsForaDoSchema(icms) || icms.cst === '60') return '215'
  if (ufInexistente([d.emitente.endereco?.uf, tomador?.endereco?.uf, inicio?.uf, termino?.uf, d.modal?.veiculo?.uf]) || d.percurso.some((uf) => !(uf in DIVISAS))) return '215'
  if (serieReservada(d.serie)) return '670'
  if (normalOuSubst && !d.servico) return '458'

  const ufEmit = (d.emitente.endereco?.uf ?? inicio?.uf ?? 'SP').toUpperCase()
  const erroEmitente = validarEmitente(d.emitente, ufEmit)
  if (erroEmitente) return erroEmitente

  // Conforme o tipo de servico
  if (tpServico === PESSOAS) {
    if (!inicio?.uf || !termino?.uf) return '751'
    if (!inicio.codMunicipio || !termino.codMunicipio) return '752'
  }
  if (tpServico === VALORES && (!termino?.uf || !termino.codMunicipio)) return '380'
  const erroMunicipio = validarMunicipio(inicio?.codMunicipio, inicio?.uf, '541', '456') ?? validarMunicipio(termino?.codMunicipio, termino?.uf, '542', '414')
  if (erroMunicipio) return erroMunicipio
  if (percursoInvalido(d)) return '753'

  if (!tomador && tpServico !== BAGAGEM) return '757'
  if (tomador) {
    const erroTomador = validarParticipante(tomador, PAPEIS.tomadorOutros) ?? validarIndIeToma(d.indIEToma, tomador)
    if (erroTomador) return erroTomador
  }

  if (normalOuSubst) {
    const erroModal = validarModal(d)
    if (erroModal) return erroModal
  }
  if (tpServico === BAGAGEM) {
    if (normalOuSubst && !d.documentosReferenciados?.length) return '754'
    const bpes = (d.documentosReferenciados ?? []).flatMap((x) => x.chaveBpe ?? [])
    if (bpes.some((c) => !chaveDoModelo(c, '63'))) return '891'
    if (bpes.some((c) => c.slice(6, 20) !== limparDocumento(d.emitente.documento))) return '897'
  }
  if (normalOuSubst) {
    const erro = (await validarCteCancelado(d)) ?? validarGtves(d)
    if (erro) return erro
  }

  // Valores e CFOP (a matriz 5/6/7 do CT-e nao existe no CT-e OS)
  if (normalOuSubst && d.valorTotal > LIMITE_VALOR_PRESTACAO) return '650'
  if (icmsDiverge(icms)) return '675'
  if ((d.valorReceber ?? d.valorTotal) > d.valorTotal) return '531'
  if (tpServico === PESSOAS && tomador && limparDocumento(tomador.documento).length === 14 && d.tributosFederais?.inss === undefined) return '760'
  if (!cfopDeTransporte(d.cfop)) return '676'

  if (d.tpCTe !== '0') {
    const erro = await validarReferenciado(d)
    if (erro) return erro
  }
  return (await numeroJaUsado('CTEOS', d.emitente, d.serie, d.numero)) ? '204' : null
}

function montarDados(d: DadosCompletos, autorizacao: AutorizacaoCte): DadosCteosXml {
  const tomador = participanteParaXml(d.tomador)
  const viagem = d.modal?.fretamento?.dataHoraViagem
  return {
    ...autorizacao,
    cfop: d.cfop,
    natOp: d.naturezaOperacao,
    serie: d.serie,
    tpCTe: d.tpCTe,
    tpServico: d.tpServico,
    cMunIni: d.inicioPrestacao?.codMunicipio,
    xMunIni: d.inicioPrestacao?.municipio,
    ufIni: d.inicioPrestacao?.uf,
    cMunFim: d.terminoPrestacao?.codMunicipio,
    xMunFim: d.terminoPrestacao?.municipio,
    ufFim: d.terminoPrestacao?.uf,
    percurso: d.percurso,
    xObs: d.observacoes,
    emit: participanteParaXml(d.emitente)!,
    toma: '4',
    tomador,
    indIEToma: resolverIndIeToma(d.indIEToma, tomador),
    vTPrest: d.valorTotal,
    vRec: d.valorReceber ?? d.valorTotal,
    componentes: d.componentes,
    icms: resolverIcms(d),
    tributosFederais: d.tributosFederais,
    servico: d.servico,
    modal: d.modal && { ...d.modal, fretamento: d.modal.fretamento && { tipo: d.modal.fretamento.tipo, dhViagem: viagem && dataHoraSefaz(new Date(viagem)) } },
    documentosReferenciados: d.documentosReferenciados,
    seguros: d.seguros,
    chaveCteCancelado: d.chaveCteCancelado,
    gtves: d.gtves,
    chaveReferenciada: d.tpCTe === '0' ? undefined : d.chaveReferenciada,
  }
}

export function emitirCteos(recebido: DadosEmitirCteos): Promise<RespostaEmissao> {
  const dados = completar(recebido)
  return autorizarCte({
    tipo: 'CTEOS',
    dados,
    ufEmit: dados.emitente.endereco?.uf ?? dados.inicioPrestacao?.uf,
    validar: () => regraViolada(dados),
    montar: (autorizacao) => montarDados(dados, autorizacao),
    gerarXml: montarXmlCteos,
    gerarPdf: gerarDacteos,
    destinatario: dados.tomador,
    payload: { ...recebido, chaveReferenciada: dados.chaveReferenciada },
  })
}
