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
import { processarEmissao, rejeicaoCancelamento, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento, justificativaValida } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfValido, limparDocumento, municipioIbgeValido, somenteDigitos } from '../../shared/utils/validadores'
import { ieValida } from '../../shared/utils/inscricao-estadual'
import { chaveAcessoValida, gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { CODIGO_UF, codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlCte, montarXmlEventoCancelamentoCte, DadosCteXml, IcmsCteXml } from '../../shared/xml/cte.xml'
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
const LIMITE_COMPLEMENTOS = 10
const LIMITE_VALOR_PRESTACAO = 9999999.99
const PRAZO_SUBSTITUICAO_DIAS = 60

// cStat de cada validacao por papel do participante.
interface CodigosPapel { cnpj: string; cpf: string; ie: string; munUf: string; mun: string }
const PAPEIS: Record<'remetente' | 'destinatario' | 'expedidor' | 'recebedor' | 'tomadorOutros', CodigosPapel> = {
  remetente: { cnpj: '415', cpf: '416', ie: '419', munUf: '418', mun: '532' },
  destinatario: { cnpj: '208', cpf: '237', ie: '210', munUf: '424', mun: '533' },
  expedidor: { cnpj: '428', cpf: '429', ie: '432', munUf: '431', mun: '534' },
  recebedor: { cnpj: '436', cpf: '437', ie: '440', munUf: '439', mun: '535' },
  tomadorOutros: { cnpj: '444', cpf: '445', ie: '448', munUf: '447', mun: '536' },
}

const rej = (cstat: string): Codigo => CATALOGO_CTE[cstat]
const ufDoMunicipio = (cod: string) => somenteDigitos(cod).slice(0, 2)

// Municipio: inexistente (UF/DV invalidos) ou divergente da UF informada. UF "EX" (exterior) nao valida.
function validarMunicipio(codMunicipio: string | undefined, uf: string | undefined, codInexistente: string, codDiverge: string): string | null {
  if (!codMunicipio || uf?.toUpperCase() === 'EX') return null
  if (!municipioIbgeValido(codMunicipio, UFS_IBGE)) return codInexistente
  if (uf && ufDoMunicipio(codMunicipio) !== CODIGO_UF[uf.toUpperCase()]) return codDiverge
  return null
}

// CNPJ/CPF (modulo 11), IE (DV da UF) e municipio do participante.
function validarParticipante(p: DadosParticipante | undefined, c: CodigosPapel): string | null {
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
function chaveDoModelo(chave: string | undefined, ...modelos: string[]): boolean {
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
const docBase = (doc?: string) => {
  const d = limparDocumento(doc ?? '')
  return d.length === 14 ? d.slice(0, 8) : d
}

const mesmoDoc = (a?: DadosParticipante, b?: DadosParticipante) => limparDocumento(a?.documento ?? '') === limparDocumento(b?.documento ?? '')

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

const tomadorDe = (dados: DadosEmitirCte) => (dados.tomador === 'outros' ? dados.tomadorOutros : dados[dados.tomador])

// ICMS com base, aliquota e valor resolvidos (o que faltar e calculado sobre o valor da prestacao).
function resolverIcms(dados: DadosEmitirCte): IcmsCteXml {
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
  if (await cteRepo.contarReferencias(chave, '3', ref.emitenteCnpj)) return complemento ? '657' : '570'
  const complementos = await cteRepo.contarReferencias(chave, '1', ref.emitenteCnpj)
  if (complemento && complementos >= LIMITE_COMPLEMENTOS) return '520'
  if (!complemento && complementos > 0) return '659'

  if (somenteDigitos(orig.emitente.ie ?? '') !== somenteDigitos(dados.emitente.ie ?? '')) return complemento ? '805' : '553'
  if (!complemento) {
    const dias = (Date.now() - ref.emitidoEm.getTime()) / 86_400_000
    if (dias > PRAZO_SUBSTITUICAO_DIAS) return '563'
  }
  if (!mesmoDoc(orig.remetente, dados.remetente)) return complemento ? '800' : '511'
  if (!mesmoDoc(orig.destinatario, dados.destinatario)) return complemento ? '801' : '512'
  if (!mesmoDoc(orig.expedidor, dados.expedidor)) return complemento ? '802' : '550'
  if (!mesmoDoc(orig.recebedor, dados.recebedor)) return complemento ? '803' : '551'
  if (orig.inicioPrestacao?.uf !== dados.inicioPrestacao?.uf) return complemento ? '811' : '559'
  if (orig.terminoPrestacao?.uf !== dados.terminoPrestacao?.uf) return complemento ? '812' : '560'
  if ((orig.tpServico ?? '0') !== dados.tpServico) return complemento ? '835' : '834'

  // Tomador: quem esta em toma4 tem de ser o mesmo toma4 do original (804/552); no
  // substituto, a marcacao de toma3 tambem nao muda (738).
  if (dados.tomador === 'outros') {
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
  // Schema: cada CST tem seu grupo no leiaute, e o ICMS20 exige pRedBC.
  if (!CSTS_ICMS.includes(icms.cst) || (icms.cst === '20' && !icms.pRedBC)) return '215'
  // Schema: UF e uma sigla da tabela (TUf).
  const enderecos = [emitente, dados.remetente, dados.destinatario, dados.expedidor, dados.recebedor, dados.tomadorOutros].map((p) => p?.endereco)
  const ufs = [...enderecos, dados.inicioPrestacao, dados.terminoPrestacao].map((e) => e?.uf?.toUpperCase())
  if (ufs.some((uf) => uf && uf !== 'EX' && !CODIGO_UF[uf])) return '215'
  const serie = Number(dados.serie)
  if (serie >= 890 && serie <= 899) return '670'

  // Emitente
  const ufEmit = (emitente.endereco?.uf ?? dados.inicioPrestacao?.uf ?? 'SP').toUpperCase()
  if (!cnpjValido(emitente.documento)) return '207'
  const munEmit = validarMunicipio(emitente.endereco?.codMunicipio, ufEmit, '713', '712')
  if (munEmit) return munEmit
  // IE nula ou zerada = nao informada (229); "ISENTO" cai na 209 (emitente nao pode ser isento).
  if (!emitente.ie || (/^0*$/.test(somenteDigitos(emitente.ie)) && emitente.ie.trim().toUpperCase() !== 'ISENTO')) return '229'
  if (!ieValida(emitente.ie, ufEmit, false)) return '209'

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
  const ieToma = (tomador.ie ?? '').trim().toUpperCase()
  if (dados.indIEToma === '1' && (!ieToma || ieToma === 'ISENTO')) return '481'
  if (dados.indIEToma === '2') {
    if (ieToma !== 'ISENTO') return '482'
    if (UFS_SEM_ISENTO.includes((tomador.endereco?.uf ?? '').toUpperCase())) return '617'
  }

  // Inicio e fim da prestacao
  const ufIni = (dados.inicioPrestacao?.uf ?? ufEmit).toUpperCase()
  const ufFim = dados.terminoPrestacao?.uf?.toUpperCase()
  const munIni = validarMunicipio(dados.inicioPrestacao?.codMunicipio, ufIni, '541', '456')
  if (munIni) return munIni
  const munFim = validarMunicipio(dados.terminoPrestacao?.codMunicipio, ufFim, '542', '414')
  if (munFim) return munFim

  // CFOP
  const cfop = dados.cfop
  if (!CFOPS_CTE.has(cfop)) return '676'
  if (ufFim) {
    const inicioEsperado = ufFim === 'EX' ? '7' : ufIni === ufFim ? '5' : '6'
    if (cfop[0] !== inicioEsperado) return '519'
  }
  if (ufIni !== 'EX' && ufFim !== 'EX') {
    if (ufEmit !== ufIni && !CFOP_OUTRA_UF.includes(cfop)) return '524'
    if (ufEmit === ufIni && CFOP_OUTRA_UF.includes(cfop)) return '908'
  }

  // Valores
  if ((dados.valorReceber ?? dados.valorTotal) > dados.valorTotal) return '531'
  if (normalOuSubst && dados.valorTotal > LIMITE_VALOR_PRESTACAO) return '650'
  // Tolerancia de 1 centavo (a folga extra cobre so o erro de ponto flutuante).
  if (Math.abs((icms.vBC * icms.pICMS) / 100 - icms.vICMS) > 0.01 + 1e-6) return '675'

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
  if (normalOuSubst && !/^(\d{8}|ISENTO)$/.test((dados.rntrc ?? '').trim())) return '580'

  // CT-e Complementar / Substituto
  if (tpCTe === '1' || tpCTe === '3') {
    const erro = await validarReferenciado(dados)
    if (erro) return erro
  }

  // Banco: mesma chave natural (UF, CNPJ, modelo, serie, numero) ja autorizada
  if (dados.numero !== undefined && String(dados.numero).trim() !== '') {
    const existente = await documentosRepo.buscarPorNumero('CTE', limparDocumento(emitente.documento), String(dados.serie), String(Number(dados.numero)))
    if (existente) return '204'
  }
  return null
}

async function validarCte(dados: DadosEmitirCte): Promise<Codigo | null> {
  const cstat = await regraVioladaCte(dados)
  return cstat ? rej(cstat) : null
}

// Monta o objeto rico consumido pelo XML e pelo DACTE.
function montarDadosCte(dados: DadosEmitirCte, chave: string, cUF: string, cDV: string, cCod: string, protocolo: string, dhEmi: Date, cstat: string, xMotivo: string): DadosCteXml {
  const emit = participanteParaXml(dados.emitente)!
  const tomador = participanteParaXml(tomadorDe(dados))
  // Sem indIEToma no payload, deduz pela IE do tomador (1=contribuinte, 2=isento, 9=nao contribuinte).
  const ieToma = (tomador?.ie ?? '').trim().toUpperCase()
  const indIEToma = dados.indIEToma ?? (!ieToma ? '9' : ieToma === 'ISENTO' ? '2' : '1')
  return {
    chave,
    cUF,
    cCT: cCod,
    cDV,
    cfop: dados.cfop,
    natOp: dados.naturezaOperacao,
    serie: dados.serie,
    numero: dados.numero,
    dhEmi: dataHoraSefaz(dhEmi),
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
    indIEToma,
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
    protocolo,
    dhRecbto: dataHoraSefaz(dhEmi),
    cstat,
    xMotivo,
  }
}

export async function emitirCte(recebido: DadosEmitirCte): Promise<RespostaEmissao> {
  return umPorVez(`CTE|${limparDocumento(recebido.emitente.documento)}`, () => processarCte(recebido))
}

async function processarCte(recebido: DadosEmitirCte): Promise<RespostaEmissao> {
  const dados = completarDados(recebido)
  return processarEmissao({
    catalogo: CATALOGO_CTE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_CTE.AUTORIZADO,
    validar: () => validarCte(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf ?? dados.inicioPrestacao?.uf)
      const emitCnpj = limparDocumento(dados.emitente.documento)
      // Numero auto-incremento por (tipo | serie | CNPJ emitente).
      const numero = await resolverNumeroDocumento(`CTE|${dados.serie}|${emitCnpj}`, dados.numero)
      const dadosNum = { ...dados, numero }
      const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: dados.emitente.documento, modelo: '57', serie: dados.serie, numero })
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()

      const dadosCte = montarDadosCte(dadosNum, chave, cUF, cDV, cCod, protocolo, dhEmi, cstat, codigo.mensagem)
      const xml = montarXmlCte(dadosCte)
      const pdfBase64 = await gerarDacte(dadosCte)

      const documento = await documentosRepo.criar({
        tipo: 'CTE',
        chaveAcesso: chave,
        numero,
        serie: String(dados.serie),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        tpCTe: dados.tpCTe,
        tpServico: dados.tpServico,
        emitenteCnpj: limparDocumento(dados.emitente.documento),
        destinatarioDoc: dados.destinatario ? limparDocumento(dados.destinatario.documento) : null,
        valorTotal: dados.valorTotal,
        xml,
        pdfBase64,
        // Payload como veio; so a chave referenciada e gravada sem mascara (usada em contarReferencias).
        payload: { ...recebido, chaveReferenciada: dados.chaveReferenciada } as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
    },
  })
}

export async function cancelarCte(dados: DadosCancelarCte): Promise<RespostaCancelamento> {
  // O MOC valida o schema do evento (630) e a chave (236) antes de procurar o CT-e na base (217).
  if (!dados._simular) {
    if (!justificativaValida(dados.justificativa)) return rejeicaoCancelamento(rej(CODIGOS_CTE.JUSTIFICATIVA_OBRIGATORIA))
    if (!chaveDoModelo(dados.chaveAcesso, '57', '64', '67')) return rejeicaoCancelamento(rej(CODIGOS_CTE.CHAVE_INVALIDA))
  }
  return processarCancelamento({
    tipo: 'CTE',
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
      if (cte.tpCTe === '3') return rej(CODIGOS_CTE.SUBSTITUTO_NAO_CANCELA)
      if ((cte.tpCTe ?? '0') === '0') {
        if (await cteRepo.contarReferencias(cte.chaveAcesso!, '3', cte.emitenteCnpj)) return rej(CODIGOS_CTE.POSSUI_SUBSTITUTO)
        if (await cteRepo.contarReferencias(cte.chaveAcesso!, '1', cte.emitenteCnpj)) return rej(CODIGOS_CTE.POSSUI_COMPLEMENTAR)
      }
      // Regra-chave: MDF-e AUTORIZADO (ativo) que transporta este CT-e -> 528.
      const mdfesAtivos = await documentosRepo.mdfesAtivosQueTransportam(cte.chaveAcesso!)
      if (mdfesAtivos.length > 0) return CATALOGO_CTE[CODIGOS_CTE.BLOQUEADO_MDFE_ATIVO]
      return null
    },
    // Evento de cancelamento (procEventoCTe, tpEvento 110111).
    gerarEventoXml: (cte, protocolo, dhEvento) =>
      montarXmlEventoCancelamentoCte({
        chave: cte.chaveAcesso!,
        cOrgao: cte.chaveAcesso!.slice(0, 2),
        cnpj: cte.emitenteCnpj ?? undefined,
        dhEvento: dataHoraSefaz(dhEvento),
        nProtCancelado: cte.protocolo ?? '',
        justificativa: dados.justificativa ?? 'Cancelamento',
        nProtEvento: protocolo,
        cstat: '135',
        xMotivo: 'Evento registrado e vinculado a CT-e',
      }),
  })
}
