// ─────────────────────────────────────────────
// Service do CT-e (modelo 57).
// Regras reais:
//   - prazo de cancelamento: 7 dias (168h)
//   - so cancela se o MDF-e vinculado ja estiver ENCERRADO;
//     se houver MDF-e AUTORIZADO (ativo) -> bloqueia com cStat 528
//   - Substituto (574) e CT-e com substituto (576) ou complementar (660) nao cancelam
//   - Complemento/Substituto exigem CT-e referenciado existente
// Gera XML fiel (cteProc) + DACTE (pdfmake).
// ─────────────────────────────────────────────

import { umPorVez } from '../../shared/motor/fila'
import { CATALOGO_CTE, CODIGOS_CTE } from '../../catalogos/cte'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { eventosRepo } from '../../shared/repositorio/eventos.repository'
import { processarEmissao, rejeicaoCancelamento, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento, justificativaValida } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfValido, limparDocumento, municipioIbgeValido, somenteDigitos } from '../../shared/utils/validadores'
import { ieValida } from '../../shared/utils/inscricao-estadual'
import { chaveAcessoValida, gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { CODIGO_UF, codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlCte, montarXmlEventoCte, detalheCancelamento, DadosCteXml, IcmsCteXml } from '../../shared/xml/cte.xml'
import { gerarDacte } from '../../shared/pdf/dacte.pdf'
import { participanteParaXml, DadosParticipante } from '../../shared/schemas/comuns'
import { DadosEmitirCte, DadosCancelarCte } from './cte.schemas'
import { cteRepo } from './cte.repository'

// ── Validacao fiscal do CT-e ──
// Cada regra abaixo e uma regra do MOC CT-e 4.00 (Anexo I) e devolve o
// cStat oficial (ver src/catalogos/cte-moc400.ts). A ordem segue o manual:
// gerais -> emitente -> participantes -> tomador -> prestacao -> CFOP ->
// valores -> documentos -> modal -> CT-e referenciado -> banco (duplicidade).
// Regras que dependem de cadastro/base que o sandbox nao tem (IE ativa na UF,
// NF-e de outros sistemas, etc.) ficam disponiveis so via _simular.

const UFS_IBGE = Object.values(CODIGO_UF)
// CFOPs aceitos na autorizacao do CT-e (regra 676): relacao do MOC CT-e 4.00, Visao Geral, item 12.
const CFOPS_CTE = new Set([
  '5351', '5352', '5353', '5354', '5355', '5356', '5357', '5359', '5360', '5601', '5602', '5603', '5605', '5606', '5932', '5949',
  '6351', '6352', '6353', '6354', '6355', '6356', '6357', '6359', '6360', '6603', '6932', '6949', '7358', '7949',
])
const CFOP_OUTRA_UF = ['5932', '6932']
// UFs que nao aceitam tomador "contribuinte isento" (regra 617, com PI, PA e RJ da NT 2025.001).
const UFS_SEM_ISENTO = ['AM', 'BA', 'CE', 'GO', 'MG', 'MS', 'MT', 'PE', 'RN', 'SE', 'SP', 'PI', 'PA', 'RJ']
// CST com grupo proprio no TImp do leiaute (SN = ICMSSN). Outro valor nao passa no schema (215).
const CSTS_ICMS = ['00', '20', '40', '41', '51', '60', '90', 'SN']
const CSTS_SEM_VALOR = ['40', '41', '51', 'SN']
const LIMITE_DOCUMENTOS = 2000
export const LIMITE_COMPLEMENTOS = 10
export const LIMITE_VALOR_PRESTACAO = 9999999.99
const PRAZO_SUBSTITUICAO_DIAS = 60

// cStat de cada validacao por papel do participante.
export interface CodigosPapel { cnpj: string; cpf: string; ie: string; munUf: string; mun: string }
export const PAPEIS: Record<'remetente' | 'destinatario' | 'expedidor' | 'recebedor' | 'tomadorOutros', CodigosPapel> = {
  remetente: { cnpj: '415', cpf: '416', ie: '419', munUf: '418', mun: '532' },
  destinatario: { cnpj: '208', cpf: '237', ie: '210', munUf: '424', mun: '533' },
  expedidor: { cnpj: '428', cpf: '429', ie: '432', munUf: '431', mun: '534' },
  recebedor: { cnpj: '436', cpf: '437', ie: '440', munUf: '439', mun: '535' },
  tomadorOutros: { cnpj: '444', cpf: '445', ie: '448', munUf: '447', mun: '536' },
}

export const rej = (cstat: string): Codigo => CATALOGO_CTE[cstat]
const ufDoMunicipio = (cod: string) => somenteDigitos(cod).slice(0, 2)

// Municipio: inexistente (UF/DV invalidos) ou divergente da UF informada. UF "EX" (exterior) nao valida.
export function validarMunicipio(codMunicipio: string | undefined, uf: string | undefined, codInexistente: string, codDiverge: string): string | null {
  if (!codMunicipio || uf?.toUpperCase() === 'EX') return null
  if (!municipioIbgeValido(codMunicipio, UFS_IBGE)) return codInexistente
  if (uf && ufDoMunicipio(codMunicipio) !== CODIGO_UF[uf.toUpperCase()]) return codDiverge
  return null
}

// CNPJ/CPF (modulo 11), IE (DV da UF) e municipio do participante.
export function validarParticipante(p: DadosParticipante | undefined, c: CodigosPapel): string | null {
  if (!p) return null
  const doc = limparDocumento(p.documento)
  if (doc.length === 11) {
    if (!cpfValido(doc)) return c.cpf
  } else if (!cnpjValido(doc)) return c.cnpj
  const mun = validarMunicipio(p.endereco?.codMunicipio, p.endereco?.uf, c.mun, c.munUf)
  if (mun) return mun
  if (p.ie && !ieValida(p.ie, p.endereco?.uf)) return c.ie
  return null
}

// Chave de acesso valida conforme o MOC: DV, UF, ano/mes, CNPJ/CPF, modelo, numero e tipo de emissao.
export function chaveDoModelo(chave: string | undefined, ...modelos: string[]): boolean {
  const c = limparDocumento(chave ?? '')
  if (!chaveAcessoValida(c)) return false
  const mes = Number(c.slice(4, 6))
  const emissor = c.slice(6, 20)
  return (
    UFS_IBGE.includes(c.slice(0, 2)) &&
    2000 + Number(c.slice(2, 4)) <= new Date().getFullYear() &&
    mes >= 1 &&
    mes <= 12 &&
    (cnpjValido(emissor) || cpfValido(emissor.slice(3))) &&
    modelos.includes(c.slice(20, 22)) &&
    Number(c.slice(25, 34)) > 0 &&
    c[34] !== '0'
  )
}

// CNPJ base (8 digitos) ou CPF completo.
export const docBase = (doc?: string) => {
  const d = limparDocumento(doc ?? '')
  return d.length === 14 ? d.slice(0, 8) : d
}

export const mesmoDoc = (a?: DadosParticipante, b?: DadosParticipante) => limparDocumento(a?.documento ?? '') === limparDocumento(b?.documento ?? '')

// ── Regras comuns ao CT-e, ao CT-e Simplificado e ao CT-e OS ──

export function validarEmitente(emitente: DadosParticipante, ufEmit: string): string | null {
  if (!cnpjValido(emitente.documento)) return '207'
  const mun = validarMunicipio(emitente.endereco?.codMunicipio, ufEmit, '713', '712')
  if (mun) return mun
  // IE nula ou zerada = nao informada (229); "ISENTO" cai na 209 (emitente nao pode ser isento).
  if (!emitente.ie || (/^0*$/.test(somenteDigitos(emitente.ie)) && emitente.ie.trim().toUpperCase() !== 'ISENTO')) return '229'
  return ieValida(emitente.ie, ufEmit, false) ? null : '209'
}

export function validarIndIeToma(indIEToma: string | undefined, tomador: DadosParticipante): string | null {
  const ie = (tomador.ie ?? '').trim().toUpperCase()
  if (indIEToma === '1' && (!ie || ie === 'ISENTO')) return '481'
  if (indIEToma === '2') {
    if (ie !== 'ISENTO') return '482'
    if (UFS_SEM_ISENTO.includes((tomador.endereco?.uf ?? '').toUpperCase())) return '617'
  }
  return null
}

// Sem indIEToma no payload, deduz pela IE do tomador (1=contribuinte, 2=isento, 9=nao contribuinte).
export function resolverIndIeToma(indIEToma: string | undefined, tomador?: { ie?: string }): string {
  const ie = (tomador?.ie ?? '').trim().toUpperCase()
  return indIEToma ?? (!ie ? '9' : ie === 'ISENTO' ? '2' : '1')
}

export const cfopDeTransporte = (cfop: string) => CFOPS_CTE.has(cfop)

export function validarCfop(cfop: string, ufEmit: string, ufIni: string, ufFim: string | undefined, codigoSem5932: string): string | null {
  if (!cfopDeTransporte(cfop)) return '676'
  if (ufFim) {
    const inicioEsperado = ufFim === 'EX' ? '7' : ufIni === ufFim ? '5' : '6'
    if (cfop[0] !== inicioEsperado) return '519'
  }
  if (ufIni !== 'EX' && ufFim !== 'EX') {
    if (ufEmit !== ufIni && !CFOP_OUTRA_UF.includes(cfop)) return '524'
    if (ufEmit === ufIni && CFOP_OUTRA_UF.includes(cfop)) return codigoSem5932
  }
  return null
}

// Schema: cada CST tem seu grupo no leiaute, e o ICMS20 exige pRedBC.
export const icmsForaDoSchema = (icms: IcmsCteXml) => !CSTS_ICMS.includes(icms.cst) || (icms.cst === '20' && !icms.pRedBC)
// Regra 675. Tolerancia de 1 centavo (a folga extra cobre so o erro de ponto flutuante).
export const icmsDiverge = (icms: IcmsCteXml) => Math.abs((icms.vBC * icms.pICMS) / 100 - icms.vICMS) > 0.01 + 1e-6
// Schema: UF e uma sigla da tabela (TUf).
export const ufInexistente = (ufs: Array<string | undefined>) => ufs.some((uf) => uf && uf.toUpperCase() !== 'EX' && !CODIGO_UF[uf.toUpperCase()])
export const serieReservada = (serie: string | number) => Number(serie) >= 890 && Number(serie) <= 899
export const rntrcInvalido = (rntrc?: string) => !/^(\d{8}|ISENTO)$/.test((rntrc ?? '').trim())
export const substituicaoForaDoPrazo = (original: { emitidoEm: Date }) => Date.now() - original.emitidoEm.getTime() > PRAZO_SUBSTITUICAO_DIAS * 86_400_000

// Regra 739: o substituido precisa de um evento de desacordo valido. Tomador no exterior e excecao (NT 2025.001, item 11).
export async function faltaDesacordo(originalId: string, tomador?: DadosParticipante): Promise<boolean> {
  if (tomador?.endereco?.uf?.toUpperCase() === 'EX') return false
  return !(await cteRepo.eventosAtivos(originalId, '610110', '610111')).length
}

// Mesma chave natural (UF, CNPJ, modelo, serie, numero) ja autorizada -> 204.
export async function numeroJaUsado(tipo: string, emitente: DadosParticipante, serie: string | number, numero?: string | number): Promise<boolean> {
  if (numero === undefined || String(numero).trim() === '') return false
  return Boolean(await documentosRepo.buscarPorNumero(tipo, limparDocumento(emitente.documento), String(serie), String(Number(numero))))
}

// Completa o que o leiaute exige e o payload simples pode omitir: sem inicio, vale o
// endereco do emitente; sem termino, o do recebedor ou do destinatario.
function completarDados(dados: DadosEmitirCte): DadosEmitirCte {
  const local = (e?: DadosEmitirCte['inicioPrestacao'] | NonNullable<DadosParticipante['endereco']>) =>
    e?.uf ? { codMunicipio: e.codMunicipio, municipio: e.municipio, uf: e.uf.toUpperCase() } : undefined
  return {
    ...dados,
    serie: String(Number(dados.serie)),
    chaveReferenciada: dados.chaveReferenciada ? limparDocumento(dados.chaveReferenciada) : undefined,
    inicioPrestacao: local(dados.inicioPrestacao ?? dados.emitente.endereco),
    terminoPrestacao: local(dados.terminoPrestacao ?? dados.recebedor?.endereco ?? dados.destinatario?.endereco),
  }
}

export const tomadorDe = (dados: DadosEmitirCte) => (dados.tomador === 'outros' ? dados.tomadorOutros : dados[dados.tomador])

// ICMS com base, aliquota e valor resolvidos (o que faltar e calculado sobre o valor da prestacao).
export function resolverIcms(dados: Pick<DadosEmitirCte, 'icms' | 'valorTotal' | 'emitente' | 'inicioPrestacao'>): IcmsCteXml {
  const cst = (dados.icms?.cst || '00').trim().toUpperCase()
  if (CSTS_SEM_VALOR.includes(cst)) return { cst, vBC: 0, pICMS: 0, vICMS: 0 }
  const vBC = dados.icms?.vBC ?? dados.valorTotal
  const pICMS = dados.icms?.pICMS ?? 0
  const ufEmit = dados.emitente.endereco?.uf?.toUpperCase()
  return {
    cst,
    outraUf: Boolean(ufEmit && dados.inicioPrestacao?.uf && ufEmit !== dados.inicioPrestacao.uf),
    pRedBC: dados.icms?.pRedBC,
    vBC,
    pICMS,
    vICMS: dados.icms?.vICMS ?? Math.round(vBC * pICMS) / 100,
  }
}

// Troca de tomador na substituicao (indAlteraToma, regras G099 a G101 do MOC).
function regraTrocaTomador(orig: DadosEmitirCte, dados: DadosEmitirCte): string | null {
  if (dados.tomador !== 'outros') return orig.tomador === dados.tomador ? '742' : null
  // CNPJ base (8 posicoes) ou CPF inteiro.
  const base = (p?: DadosParticipante) => limparDocumento(p?.documento ?? '').replace(/^(.{8}).{6}$/, '$1')
  const papeis = [orig.remetente, orig.destinatario, orig.expedidor, orig.recebedor, orig.tomadorOutros].filter(Boolean).map(base)
  if (!papeis.includes(base(dados.tomadorOutros))) return '740'
  const ufTomador = (d: DadosEmitirCte) => tomadorDe(d)?.endereco?.uf?.toUpperCase()
  return ufTomador(orig) === ufTomador(dados) ? null : '741'
}

// Regras do CT-e Complementar (tpCTe=1) e Substituto (tpCTe=3) contra o CT-e referenciado.
async function validarReferenciado(dados: DadosEmitirCte): Promise<string | null> {
  const complemento = dados.tpCTe === '1'
  const chave = limparDocumento(dados.chaveReferenciada ?? '')
  if (!chaveDoModelo(chave, '57')) return complemento ? '849' : '847'

  const ref = await documentosRepo.buscarPorChave(chave)
  if (!ref || ref.tipo !== 'CTE') return complemento ? '267' : '568'
  if (ref.status === 'CANCELADO') return complemento ? '655' : '569'
  if (!['0', '3'].includes(ref.tpCTe ?? '0')) return complemento ? '491' : '571'
  if (ref.emitenteCnpj !== limparDocumento(dados.emitente.documento)) return complemento ? '269' : '510'

  const orig = completarDados(ref.payload as unknown as DadosEmitirCte)
  if (await cteRepo.contarReferencias(chave, ['3'], ref.emitenteCnpj)) return complemento ? '657' : '570'
  const complementos = await cteRepo.contarReferencias(chave, ['1'], ref.emitenteCnpj)
  if (complemento && complementos >= LIMITE_COMPLEMENTOS) return '520'
  if (!complemento && complementos > 0) return '659'

  if (somenteDigitos(orig.emitente.ie ?? '') !== somenteDigitos(dados.emitente.ie ?? '')) return complemento ? '805' : '553'
  if (!complemento) {
    if (substituicaoForaDoPrazo(ref)) return '563'
    if (await faltaDesacordo(ref.id, tomadorDe(orig))) return '739'
  }
  if (!mesmoDoc(orig.remetente, dados.remetente)) return complemento ? '800' : '511'
  if (!mesmoDoc(orig.destinatario, dados.destinatario)) return complemento ? '801' : '512'
  if (!mesmoDoc(orig.expedidor, dados.expedidor)) return complemento ? '802' : '550'
  if (!mesmoDoc(orig.recebedor, dados.recebedor)) return complemento ? '803' : '551'
  if (orig.inicioPrestacao?.uf !== dados.inicioPrestacao?.uf) return complemento ? '811' : '559'
  if (orig.terminoPrestacao?.uf !== dados.terminoPrestacao?.uf) return complemento ? '812' : '560'
  if ((orig.tpServico ?? '0') !== dados.tpServico) return complemento ? '835' : '834'

  // Tomador: quem esta em toma4 tem de ser o mesmo toma4 do original (804/552); no
  // substituto, a marcacao de toma3 tambem nao muda (738), a nao ser na troca de tomador.
  if (!complemento && dados.alteraTomador) {
    const troca = regraTrocaTomador(orig, dados)
    if (troca) return troca
  } else if (dados.tomador === 'outros') {
    if (orig.tomador !== 'outros' || !mesmoDoc(orig.tomadorOutros, dados.tomadorOutros)) return complemento ? '804' : '552'
  } else if (!complemento && orig.tomador !== dados.tomador) return '738'

  if (!complemento) {
    const nfes = (d: DadosEmitirCte) =>
      (d.documentos ?? [])
        .filter((x) => x.tipo === 'NFE')
        .map((x) => limparDocumento(x.chave ?? ''))
        .sort()
        .join()
    if (nfes(orig) !== nfes(dados)) return '734'
  }
  return null
}

// Devolve o cStat da primeira regra violada, ou null se o CT-e passa.
async function regraVioladaCte(dados: DadosEmitirCte): Promise<string | null> {
  const { emitente, tpCTe, tpServico } = dados
  const normalOuSubst = tpCTe === '0' || tpCTe === '3'
  const redespIntermOuMultimodal = tpServico === '3' || tpServico === '4'

  // Gerais
  if (tpCTe === '2') return '215' // CT-e de Anulacao nao existe no leiaute 4.00 (schema: tpCTe 0, 1 ou 3)
  const icms = resolverIcms(dados)
  if (icmsForaDoSchema(icms)) return '215'
  const enderecos = [emitente, dados.remetente, dados.destinatario, dados.expedidor, dados.recebedor, dados.tomadorOutros].map((p) => p?.endereco)
  if (ufInexistente([...enderecos, dados.inicioPrestacao, dados.terminoPrestacao].map((e) => e?.uf))) return '215'
  if (serieReservada(dados.serie)) return '670'

  // Emitente
  const ufEmit = (emitente.endereco?.uf ?? dados.inicioPrestacao?.uf ?? 'SP').toUpperCase()
  const erroEmitente = validarEmitente(emitente, ufEmit)
  if (erroEmitente) return erroEmitente

  // Participantes obrigatorios conforme o tipo de servico
  if (!redespIntermOuMultimodal) {
    if (!dados.remetente) return '469'
    if (!dados.destinatario) return '470'
  } else {
    if (!dados.expedidor) return '474'
    if (!dados.recebedor) return '475'
  }
  for (const papel of ['remetente', 'destinatario', 'expedidor', 'recebedor', 'tomadorOutros'] as const) {
    const erro = validarParticipante(dados[papel], PAPEIS[papel])
    if (erro) return erro
  }

  // Tomador (toma3 aponta um participante que precisa existir)
  const faltaTomador: Record<string, string> = { remetente: '460', expedidor: '461', recebedor: '462', destinatario: '463' }
  const tomador = tomadorDe(dados)
  if (!tomador) return faltaTomador[dados.tomador]
  if (dados.tomador === 'outros') {
    const docToma = limparDocumento(tomador.documento)
    const outros = [dados.remetente, dados.destinatario, dados.expedidor, dados.recebedor]
    if (outros.some((p) => p && limparDocumento(p.documento) === docToma && somenteDigitos(p.ie ?? '') === somenteDigitos(tomador.ie ?? ''))) return '799'
  }
  const erroIeToma = validarIndIeToma(dados.indIEToma, tomador)
  if (erroIeToma) return erroIeToma

  // Inicio e fim da prestacao
  const ufIni = (dados.inicioPrestacao?.uf ?? ufEmit).toUpperCase()
  const ufFim = dados.terminoPrestacao?.uf?.toUpperCase()
  const munIni = validarMunicipio(dados.inicioPrestacao?.codMunicipio, ufIni, '541', '456')
  if (munIni) return munIni
  const munFim = validarMunicipio(dados.terminoPrestacao?.codMunicipio, ufFim, '542', '414')
  if (munFim) return munFim

  const erroCfop = validarCfop(dados.cfop, ufEmit, ufIni, ufFim, '908')
  if (erroCfop) return erroCfop

  // Valores
  if ((dados.valorReceber ?? dados.valorTotal) > dados.valorTotal) return '531'
  if (normalOuSubst && dados.valorTotal > LIMITE_VALOR_PRESTACAO) return '650'
  if (icmsDiverge(icms)) return '675'

  // Documentos transportados (infDoc) e documentos anteriores (docAnt = CT-e)
  if (normalOuSubst) {
    if (dados.carga?.valorCarga === undefined) return '581'
    const docs = dados.documentos ?? []
    const infDoc = docs.filter((d) => d.tipo !== 'CTE')
    const docAnt = docs.filter((d) => d.tipo === 'CTE')
    if (infDoc.length > LIMITE_DOCUMENTOS) return '601'
    // Schema: infDoc leva so um tipo (choice infNF | infNFe | infOutros), e a NF exige numero.
    if (new Set(infDoc.map((d) => d.tipo)).size > 1 || infDoc.some((d) => d.tipo === 'NF' && !d.numero)) return '215'
    if (!redespIntermOuMultimodal && infDoc.length === 0) return '693'
    if (redespIntermOuMultimodal && infDoc.length > 0) return '694'
    if (tpServico === '4' && docAnt.length === 0) return '651'
    if (['1', '2', '3'].includes(tpServico) && docAnt.length === 0) return '521'
    if (tpServico === '0' && docAnt.length > 0) return '747'

    const chavesNfe = infDoc.filter((d) => d.tipo === 'NFE').map((d) => limparDocumento(d.chave ?? ''))
    if (chavesNfe.some((c) => !chaveDoModelo(c, '55'))) return '843'
    if (new Set(chavesNfe).size !== chavesNfe.length) return '527'

    // CT-e informado: documento anterior ou, no servico vinculado (tpServico=4), o CT-e multimodal do OTM.
    const multimodal = tpServico === '4'
    const chavesCte = docAnt.map((d) => limparDocumento(d.chave ?? ''))
    if (chavesCte.some((c) => !chaveDoModelo(c, '57'))) return multimodal ? '845' : '844'
    if (new Set(chavesCte).size !== chavesCte.length) return multimodal ? '714' : '543'
    // Quem contrata a subcontratacao/redespacho (ou o OTM) e o tomador deste CT-e.
    if (chavesCte.some((c) => docBase(c.slice(6, 20)) !== docBase(tomador.documento))) return multimodal ? '667' : '745'

    // O sandbox nao conhece todas as NF-e/CT-e do pais: so rejeita quando o documento
    // esta na base dele e foi cancelado (inexistente -> 661/748 so via _simular).
    const cancelado = await cteRepo.buscarCancelado([...chavesNfe, ...chavesCte])
    if (cancelado) return cancelado.tipo === 'NFE' ? '652' : multimodal ? '692' : '750'
  }

  // Modal rodoviario: RNTRC da ANTT e obrigatorio (8 digitos ou ISENTO) no schema do modal.
  // O complementar nao leva o grupo do modal.
  if (normalOuSubst && rntrcInvalido(dados.rntrc)) return '580'

  // CT-e Complementar / Substituto
  if (tpCTe === '1' || tpCTe === '3') {
    const erro = await validarReferenciado(dados)
    if (erro) return erro
  }

  return (await numeroJaUsado('CTE', emitente, dados.serie, dados.numero)) ? '204' : null
}

// Monta o objeto rico consumido pelo XML e pelo DACTE.
function montarDadosCte(dados: DadosEmitirCte, autorizacao: AutorizacaoCte): DadosCteXml {
  const emit = participanteParaXml(dados.emitente)!
  const tomador = participanteParaXml(tomadorDe(dados))
  return {
    ...autorizacao,
    cfop: dados.cfop,
    natOp: dados.naturezaOperacao,
    serie: dados.serie,
    tpCTe: dados.tpCTe,
    tpServico: dados.tpServico,
    xMunIni: dados.inicioPrestacao?.municipio,
    cMunIni: dados.inicioPrestacao?.codMunicipio,
    ufIni: dados.inicioPrestacao?.uf,
    xMunFim: dados.terminoPrestacao?.municipio,
    cMunFim: dados.terminoPrestacao?.codMunicipio,
    ufFim: dados.terminoPrestacao?.uf,
    xObs: dados.observacoes,
    emit,
    rem: participanteParaXml(dados.remetente),
    exped: participanteParaXml(dados.expedidor),
    receb: participanteParaXml(dados.recebedor),
    dest: participanteParaXml(dados.destinatario),
    toma: String(['remetente', 'expedidor', 'recebedor', 'destinatario', 'outros'].indexOf(dados.tomador)),
    tomador,
    indIEToma: resolverIndIeToma(dados.indIEToma, tomador),
    vTPrest: dados.valorTotal,
    vRec: dados.valorReceber ?? dados.valorTotal,
    componentes: dados.componentes,
    icms: resolverIcms(dados),
    vCarga: dados.carga?.valorCarga,
    produtoPredominante: dados.carga?.produtoPredominante,
    qCarga: dados.carga?.pesoKg,
    documentos: dados.documentos?.map((x) => ({ ...x, chave: x.chave ? limparDocumento(x.chave) : undefined })),
    rntrc: dados.rntrc,
    chaveReferenciada: dados.chaveReferenciada,
    alteraTomador: dados.alteraTomador,
  }
}

export function emitirCte(recebido: DadosEmitirCte): Promise<RespostaEmissao> {
  const dados = completarDados(recebido)
  return autorizarCte({
    tipo: 'CTE',
    dados,
    ufEmit: dados.emitente.endereco?.uf ?? dados.inicioPrestacao?.uf,
    validar: () => regraVioladaCte(dados),
    montar: (autorizacao) => montarDadosCte(dados, autorizacao),
    gerarXml: montarXmlCte,
    gerarPdf: gerarDacte,
    destinatario: dados.destinatario,
    // Payload como veio; so a chave referenciada e gravada sem mascara (usada em contarReferencias).
    payload: { ...recebido, chaveReferenciada: dados.chaveReferenciada },
  })
}

// O que a autorizacao define (numero, chave, protocolo...), igual nos tres documentos.
export type AutorizacaoCte = Pick<DadosCteXml, 'chave' | 'cUF' | 'cCT' | 'cDV' | 'numero' | 'dhEmi' | 'protocolo' | 'dhRecbto' | 'cstat' | 'xMotivo'>

interface OpcoesAutorizacao<T extends DadosCteXml> {
  tipo: 'CTE' | 'CTEOS'
  dados: Pick<DadosEmitirCte, 'emitente' | 'serie' | 'numero' | 'valorTotal' | '_simular'> & { tpCTe: string; tpServico: string }
  ufEmit?: string
  validar: () => Promise<string | null> // cStat da regra violada
  montar: (autorizacao: AutorizacaoCte) => T
  gerarXml: (dados: T) => string
  gerarPdf: (dados: T) => Promise<string>
  destinatario?: DadosParticipante
  payload: object
}

// Emissao do CT-e, do CT-e Simplificado e do CT-e OS: valida, numera, gera XML e PDF e grava.
export function autorizarCte<T extends DadosCteXml>(o: OpcoesAutorizacao<T>): Promise<RespostaEmissao> {
  const { emitente, serie, tpCTe, tpServico } = o.dados
  const emitenteCnpj = limparDocumento(emitente.documento)
  const emitir = () =>
    processarEmissao({
      catalogo: CATALOGO_CTE,
      simular: o.dados._simular,
      codigoSucessoPadrao: CODIGOS_CTE.AUTORIZADO,
      validar: async () => {
        const cstat = await o.validar()
        return cstat ? rej(cstat) : null
      },
      persistir: async (cstat, codigo) => {
        const cUF = codigoUfPorSigla(o.ufEmit)
        // Numero auto-incremento por (tipo | serie | CNPJ emitente).
        const numero = await resolverNumeroDocumento(`${o.tipo}|${serie}|${emitenteCnpj}`, o.dados.numero)
        const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: emitente.documento, modelo: o.tipo === 'CTEOS' ? '67' : '57', serie, numero })
        const protocolo = gerarProtocolo()
        const emitidoEm = new Date()
        const dhEmi = dataHoraSefaz(emitidoEm)

        const dadosXml = o.montar({ chave, cUF, cCT: cCod, cDV, numero, dhEmi, protocolo, dhRecbto: dhEmi, cstat, xMotivo: codigo.mensagem })
        const xml = o.gerarXml(dadosXml)
        const pdfBase64 = await o.gerarPdf(dadosXml)

        const documento = await documentosRepo.criar({
          tipo: o.tipo,
          chaveAcesso: chave,
          numero,
          serie: String(serie),
          status: 'AUTORIZADO',
          cstat,
          motivo: codigo.mensagem,
          protocolo,
          tpCTe,
          tpServico,
          emitenteCnpj,
          destinatarioDoc: o.destinatario ? limparDocumento(o.destinatario.documento) : null,
          valorTotal: o.dados.valorTotal,
          xml,
          pdfBase64,
          payload: o.payload,
          emitidoEm,
        })

        return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
      },
    })
  return umPorVez(`${o.tipo}|${emitenteCnpj}`, emitir)
}

export async function cancelarCte(dados: DadosCancelarCte, tipo: 'CTE' | 'CTEOS' = 'CTE'): Promise<RespostaCancelamento> {
  // O MOC valida o schema do evento (630) e a chave (236) antes de procurar o CT-e na base (217).
  if (!dados._simular) {
    if (!justificativaValida(dados.justificativa)) return rejeicaoCancelamento(rej(CODIGOS_CTE.JUSTIFICATIVA_OBRIGATORIA))
    if (!chaveDoModelo(dados.chaveAcesso, '57', '64', '67')) return rejeicaoCancelamento(rej(CODIGOS_CTE.CHAVE_INVALIDA))
  }
  return processarCancelamento({
    tipo,
    catalogo: CATALOGO_CTE,
    chaveAcesso: limparDocumento(dados.chaveAcesso),
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_CTE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_CTE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_CTE.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_CTE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_CTE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_CTE_HORAS,
    verificacaoExtra: async (cte) => {
      if (cte.tpCTe === '3' || cte.tpCTe === '6') return rej(CODIGOS_CTE.SUBSTITUTO_NAO_CANCELA)
      if (cte.tpCTe !== '1') {
        if (await cteRepo.contarReferencias(cte.chaveAcesso!, ['3', '6'], cte.emitenteCnpj)) return rej(CODIGOS_CTE.POSSUI_SUBSTITUTO)
        if (await cteRepo.contarReferencias(cte.chaveAcesso!, ['1'], cte.emitenteCnpj)) return rej(CODIGOS_CTE.POSSUI_COMPLEMENTAR)
      }
      if ((await eventosRepo.listar(cte.id)).some((e) => e.tpEvento === '110110')) return rej(CODIGOS_CTE.POSSUI_CARTA_CORRECAO)
      if ((await cteRepo.eventosAtivos(cte.id, '110180', '110181')).length) return rej(CODIGOS_CTE.POSSUI_COMPROVANTE_ENTREGA)
      // Regra-chave: MDF-e AUTORIZADO (ativo) que transporta este CT-e -> 528.
      const mdfesAtivos = await documentosRepo.mdfesAtivosQueTransportam(cte.chaveAcesso!)
      if (mdfesAtivos.length > 0) return CATALOGO_CTE[CODIGOS_CTE.BLOQUEADO_MDFE_ATIVO]
      return null
    },
    // Evento de cancelamento (procEventoCTe, tpEvento 110111).
    gerarEventoXml: (cte, protocolo, dhEvento) =>
      montarXmlEventoCte({
        chave: cte.chaveAcesso!,
        autor: cte.emitenteCnpj ?? '',
        dhEvento: dataHoraSefaz(dhEvento),
        tpEvento: '110111',
        nSeqEvento: 1,
        tag: 'evCancCTe',
        descricao: 'Cancelamento',
        detalhe: detalheCancelamento(cte.protocolo ?? '', dados.justificativa ?? 'Cancelamento'),
        nProtEvento: protocolo,
        cstat: '135',
        xMotivo: 'Evento registrado e vinculado a CT-e',
      }),
  })
}
