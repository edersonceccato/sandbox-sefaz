// ─────────────────────────────────────────────
// Service do CT-e Simplificado (modelo 57, tpCTe 5 = Normal, 6 = Substituicao).
// Varias entregas (grupo det) para um unico tomador, com ICMS do documento
// inteiro e IBS/CBS por entrega. Regras: NT 2024.002 v1.05, com as mudancas da
// NT 2026.004 v1.02 (que tambem revogou a 370, destino unico).
// Eventos, cancelamento e status sao os mesmos do CT-e.
// ─────────────────────────────────────────────

import { RespostaEmissao } from '../../shared/motor/motor'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { CODIGO_UF } from '../../shared/utils/uf'
import { montarXmlCteSimplificado, DadosCteXml } from '../../shared/xml/cte.xml'
import { gerarDacte } from '../../shared/pdf/dacte.pdf'
import { participanteParaXml } from '../../shared/schemas/comuns'
import { DadosEmitirCteSimplificado } from './cte.schemas'
import { cteRepo } from './cte.repository'
import {
  AutorizacaoCte,
  LIMITE_VALOR_PRESTACAO,
  PAPEIS,
  autorizarCte,
  chaveDoModelo,
  docBase,
  faltaDesacordo,
  icmsDiverge,
  icmsForaDoSchema,
  mesmoDoc,
  numeroJaUsado,
  resolverIcms,
  resolverIndIeToma,
  rntrcInvalido,
  serieReservada,
  substituicaoForaDoPrazo,
  ufInexistente,
  validarCfop,
  validarEmitente,
  validarIndIeToma,
  validarMunicipio,
  validarParticipante,
} from './cte.service'

const PAPEIS_TOMADOR = ['remetente', 'expedidor', 'recebedor', 'destinatario', 'outros'] as const
const IDADE_MAXIMA_CHAVE_MESES = 6

const soma = (valores: number[]) => Math.round(valores.reduce((total, v) => total + v, 0) * 100) / 100
const siglaDoMunicipio = (codMunicipio: string) => Object.keys(CODIGO_UF).find((uf) => CODIGO_UF[uf] === somenteDigitos(codMunicipio).slice(0, 2))
const repetida = (chaves: string[]) => new Set(chaves).size !== chaves.length

// Ano/mes da chave anterior a 6 meses da autorizacao (943, 945 e 950).
function chaveAntiga(chave: string): boolean {
  const hoje = new Date()
  const meses = hoje.getFullYear() * 12 + hoje.getMonth() + 1 - ((2000 + Number(chave.slice(2, 4))) * 12 + Number(chave.slice(4, 6)))
  return meses > IDADE_MAXIMA_CHAVE_MESES
}

// Chaves sem mascara, UFs deduzidas do primeiro municipio e totais somados das entregas.
function completar(dados: DadosEmitirCteSimplificado) {
  const entregas = dados.entregas.map((e) => ({
    ...e,
    valorReceber: e.valorReceber ?? e.valor,
    nfes: e.nfes?.map(limparDocumento),
    ctesAnteriores: e.ctesAnteriores?.map((c) => ({ ...c, chave: limparDocumento(c.chave), nfes: c.nfes?.map(limparDocumento) })),
  }))
  return {
    ...dados,
    serie: String(Number(dados.serie)),
    chaveReferenciada: dados.chaveReferenciada ? limparDocumento(dados.chaveReferenciada) : undefined,
    entregas,
    ufInicio: (dados.ufInicio ?? siglaDoMunicipio(entregas[0].origem.codMunicipio))?.toUpperCase(),
    ufFim: (dados.ufFim ?? siglaDoMunicipio(entregas[0].destino.codMunicipio))?.toUpperCase(),
    valorTotal: soma(entregas.map((e) => e.valor)),
    valorReceber: soma(entregas.map((e) => e.valorReceber)),
  }
}
type DadosCompletos = ReturnType<typeof completar>

const icmsDe = (d: DadosCompletos) => resolverIcms({ ...d, inicioPrestacao: d.ufInicio ? { uf: d.ufInicio } : undefined })
// Documentos de cada entrega em texto, para comparar o substituto com o original item a item.
const porEntrega = (d: DadosCompletos, chaves: (e: DadosCompletos['entregas'][number]) => string[]) => d.entregas.map((e) => chaves(e).sort().join()).join('|')

async function validarDocumentos(d: DadosCompletos): Promise<string | null> {
  const nfes = d.entregas.flatMap((e) => e.nfes ?? [])
  const anteriores = d.entregas.flatMap((e) => e.ctesAnteriores ?? [])
  if (d.tpServico === '0' && d.entregas.some((e) => !e.nfes?.length)) return '941'
  if (d.tpServico !== '0' && d.entregas.some((e) => !e.ctesAnteriores?.length)) return '942'
  // Schema: cada entrega leva NF-e ou CT-e anterior, nunca os dois (choice do grupo det).
  if (d.entregas.some((e) => e.nfes?.length && e.ctesAnteriores?.length)) return '215'

  if (repetida(nfes)) return '527'
  if (nfes.some((c) => !chaveDoModelo(c, '55'))) return '843'
  if (nfes.some(chaveAntiga)) return '943'

  const chavesCte = anteriores.map((c) => c.chave)
  if (repetida(chavesCte)) return '543'
  if (chavesCte.some((c) => !chaveDoModelo(c, '57'))) return '844'
  if (chavesCte.some((c) => docBase(c.slice(6, 20)) !== docBase(d.tomador.documento))) return '944'
  if (chavesCte.some(chaveAntiga)) return '945'
  if (anteriores.some((c) => c.tpPrest === '2' && !c.nfes?.length)) return '946'
  if (anteriores.some((c) => c.tpPrest === '1' && c.nfes?.length)) return '947'
  const parciais = anteriores.flatMap((c) => c.nfes ?? [])
  if (repetida(parciais)) return '948'
  if (parciais.some((c) => !chaveDoModelo(c, '55'))) return '949'
  if (parciais.some(chaveAntiga)) return '950'

  // So rejeita o que esta na base do sandbox (inexistente -> 661/748/951 so via _simular).
  if (await cteRepo.buscarCancelado(nfes)) return '652'
  if (await cteRepo.buscarCancelado(chavesCte)) return '750'
  if (await cteRepo.buscarCancelado(parciais)) return '953'
  if (d.tpServico === '1') {
    for (const e of d.entregas) {
      for (const c of e.ctesAnteriores ?? []) {
        const anterior = (await documentosRepo.buscarPorChave(c.chave))?.payload as Record<'inicioPrestacao' | 'terminoPrestacao', { codMunicipio?: string } | undefined> | undefined
        const difere = (local: { codMunicipio?: string } | undefined, m: { codMunicipio: string }) =>
          Boolean(local?.codMunicipio && somenteDigitos(local.codMunicipio) !== somenteDigitos(m.codMunicipio))
        if (difere(anterior?.inicioPrestacao, e.origem) || difere(anterior?.terminoPrestacao, e.destino)) return '832'
      }
    }
  }
  return null
}

async function validarSubstituido(d: DadosCompletos): Promise<string | null> {
  const chave = d.chaveReferenciada ?? ''
  if (!chaveDoModelo(chave, '57')) return '847'
  const ref = await documentosRepo.buscarPorChave(chave)
  if (!ref || ref.tipo !== 'CTE') return '568'
  if (ref.status === 'CANCELADO') return '569'
  if (!['5', '6'].includes(ref.tpCTe ?? '0')) return '955'
  if (ref.emitenteCnpj !== limparDocumento(d.emitente.documento)) return '510'
  if (await cteRepo.contarReferencias(chave, ['3', '6'], ref.emitenteCnpj)) return '570'
  const orig = completar(ref.payload as unknown as DadosEmitirCteSimplificado)
  if (await faltaDesacordo(ref.id, orig.tomador)) return '739'
  if (somenteDigitos(orig.emitente.ie ?? '') !== somenteDigitos(d.emitente.ie ?? '')) return '553'
  if (orig.ufInicio !== d.ufInicio) return '559'
  if (orig.ufFim !== d.ufFim) return '560'
  if (orig.tpServico !== d.tpServico) return '834'
  const nfes = (x: DadosCompletos) => porEntrega(x, (e) => [...(e.nfes ?? [])])
  if (nfes(orig) !== nfes(d)) return '734'
  const ctes = (x: DadosCompletos) => porEntrega(x, (e) => (e.ctesAnteriores ?? []).map((c) => c.chave))
  if (ctes(orig) !== ctes(d)) return '956'
  if (substituicaoForaDoPrazo(ref)) return '563'
  if (!d.alteraTomador && orig.papelTomador !== d.papelTomador) return '738'
  return d.alteraTomador && mesmoDoc(orig.tomador, d.tomador) ? '742' : null
}

async function regraViolada(d: DadosCompletos): Promise<string | null> {
  const icms = icmsDe(d)
  if (icmsForaDoSchema(icms)) return '215'
  if (ufInexistente([d.emitente.endereco?.uf, d.tomador.endereco?.uf, d.ufInicio, d.ufFim])) return '215'
  if (serieReservada(d.serie)) return '670'

  const ufEmit = (d.emitente.endereco?.uf ?? d.ufInicio ?? 'SP').toUpperCase()
  const erro = validarEmitente(d.emitente, ufEmit) ?? validarParticipante(d.tomador, PAPEIS.tomadorOutros) ?? validarIndIeToma(d.indIEToma, d.tomador)
  if (erro) return erro

  // Todas as entregas ficam nas UFs de inicio e fim do documento.
  for (const e of d.entregas) {
    const mun = validarMunicipio(e.origem.codMunicipio, d.ufInicio, '541', '456') ?? validarMunicipio(e.destino.codMunicipio, d.ufFim, '542', '414')
    if (mun) return mun
  }
  const erroCfop = validarCfop(d.cfop, ufEmit, d.ufInicio ?? ufEmit, d.ufFim, '954')
  if (erroCfop) return erroCfop

  if (d.valorReceber > d.valorTotal) return '531'
  if (d.valorTotal > LIMITE_VALOR_PRESTACAO) return '650'
  if (icmsDiverge(icms)) return '675'

  const erroDocumentos = await validarDocumentos(d)
  if (erroDocumentos) return erroDocumentos
  if (rntrcInvalido(d.rntrc)) return '580'
  if (d.tpCTe === '6') {
    const erroSubstituicao = await validarSubstituido(d)
    if (erroSubstituicao) return erroSubstituicao
  }
  return (await numeroJaUsado('CTE', d.emitente, d.serie, d.numero)) ? '204' : null
}

function montarDados(d: DadosCompletos, autorizacao: AutorizacaoCte): DadosCteXml {
  const tomador = participanteParaXml(d.tomador)
  // Componentes de todas as entregas, somados por nome (quadro do DACTE).
  const componentes = new Map<string, number>()
  for (const c of d.entregas.flatMap((e) => e.componentes ?? [])) componentes.set(c.nome, (componentes.get(c.nome) ?? 0) + c.valor)
  return {
    ...autorizacao,
    cfop: d.cfop,
    natOp: d.naturezaOperacao,
    serie: d.serie,
    tpCTe: d.tpCTe,
    tpServico: d.tpServico,
    ufIni: d.ufInicio,
    ufFim: d.ufFim,
    xObs: d.observacoes,
    emit: participanteParaXml(d.emitente)!,
    toma: String(PAPEIS_TOMADOR.indexOf(d.papelTomador)),
    tomador,
    indIEToma: resolverIndIeToma(d.indIEToma, tomador),
    vTPrest: d.valorTotal,
    vRec: d.valorReceber,
    componentes: [...componentes].map(([nome, valor]) => ({ nome, valor })),
    icms: icmsDe(d),
    vCarga: d.carga.valorCarga,
    produtoPredominante: d.carga.produtoPredominante,
    qCarga: d.carga.pesoKg,
    documentos: d.entregas.flatMap((e) => [
      ...(e.nfes ?? []).map((chave) => ({ tipo: 'NFE' as const, chave })),
      ...(e.ctesAnteriores ?? []).map((c) => ({ tipo: 'CTE' as const, chave: c.chave })),
    ]),
    rntrc: d.rntrc,
    chaveReferenciada: d.tpCTe === '6' ? d.chaveReferenciada : undefined,
    entregas: d.entregas,
    alteraTomador: d.alteraTomador,
  }
}

export function emitirCteSimplificado(recebido: DadosEmitirCteSimplificado): Promise<RespostaEmissao> {
  const dados = completar(recebido)
  return autorizarCte({
    tipo: 'CTE',
    dados,
    ufEmit: dados.emitente.endereco?.uf ?? dados.ufInicio,
    validar: () => regraViolada(dados),
    montar: (autorizacao) => montarDados(dados, autorizacao),
    gerarXml: montarXmlCteSimplificado,
    gerarPdf: gerarDacte,
    payload: { ...recebido, chaveReferenciada: dados.chaveReferenciada },
  })
}
