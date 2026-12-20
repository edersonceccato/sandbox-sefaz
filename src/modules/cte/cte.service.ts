// ─────────────────────────────────────────────
// Service do CT-e (modelo 57).
// Regras reais:
//   - prazo de cancelamento: 7 dias (168h)
//   - so cancela se o MDF-e vinculado ja estiver ENCERRADO;
//     se houver MDF-e AUTORIZADO (ativo) -> bloqueia com cStat 528
//   - Complemento/Anulacao/Substituto exigem CT-e referenciado existente
// Gera XML fiel (cteProc) + DACTE (pdfmake).
// ─────────────────────────────────────────────

import { CATALOGO_CTE, CODIGOS_CTE } from '../../catalogos/cte'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfValido, municipioIbgeValido, somenteDigitos } from '../../shared/utils/validadores'
import { ieValida } from '../../shared/utils/inscricao-estadual'
import { chaveAcessoValida, gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { CODIGO_UF, codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlCte, montarXmlEventoCancelamentoCte, DadosCteXml } from '../../shared/xml/cte.xml'
import { gerarDacte } from '../../shared/pdf/dacte.pdf'
import { participanteParaXml, DadosParticipante } from '../../shared/schemas/comuns'
import { DadosEmitirCte, DadosCancelarCte } from './cte.schemas'

// ── Validacao fiscal do CT-e ──
// Cada regra abaixo e uma regra do MOC CT-e 4.00 (Anexo I) e devolve o
// cStat oficial (ver src/catalogos/cte-moc400.ts). A ordem segue o manual:
// gerais -> emitente -> participantes -> tomador -> prestacao -> CFOP ->
// valores -> documentos -> modal -> CT-e referenciado -> banco (duplicidade).
// Regras que dependem de cadastro/base que o sandbox nao tem (IE ativa na UF,
// NF-e de outros sistemas, etc.) ficam disponiveis so via _simular.

const UFS_IBGE = Object.values(CODIGO_UF)
// CFOPs de prestacao de servico de transporte (regra 676): grupo x.350 (351 a 357, 359, 360 -
// o x.358 NAO existe), 7.358 (exterior) e 5/6.932 (prestacao iniciada em UF diversa da do prestador).
const CFOP_TRANSPORTE = new Set(['5351', '5352', '5353', '5354', '5355', '5356', '5357', '5359', '5360', '6351', '6352', '6353', '6354', '6355', '6356', '6357', '6359', '6360', '7358', '5932', '6932'])
const CFOP_OUTRA_UF = ['5932', '6932']
// UFs que nao aceitam tomador "contribuinte isento" (regra 617).
const UFS_SEM_ISENTO = ['AM', 'BA', 'CE', 'GO', 'MG', 'MS', 'MT', 'PE', 'RN', 'SE', 'SP']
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
  const doc = somenteDigitos(p.documento)
  if (doc.length === 11) {
    if (!cpfValido(doc)) return c.cpf
  } else if (!cnpjValido(doc)) return c.cnpj
  const mun = validarMunicipio(p.endereco?.codMunicipio, p.endereco?.uf, c.mun, c.munUf)
  if (mun) return mun
  if (p.ie && !ieValida(p.ie, p.endereco?.uf)) return c.ie
  return null
}

// Chave de 44 digitos com DV valido e do modelo esperado (55 NF-e, 57 CT-e).
const chaveDoModelo = (chave: string | undefined, modelo: string) => !!chave && chaveAcessoValida(chave) && somenteDigitos(chave).slice(20, 22) === modelo

const mesmoDoc = (a?: DadosParticipante, b?: DadosParticipante) => somenteDigitos(a?.documento ?? '') === somenteDigitos(b?.documento ?? '')

// Regras do CT-e Complementar (tpCTe=1) e Substituto (tpCTe=3) contra o CT-e referenciado.
async function validarReferenciado(dados: DadosEmitirCte): Promise<string | null> {
  const complemento = dados.tpCTe === '1'
  const chave = somenteDigitos(dados.chaveReferenciada ?? '')
  if (!chaveDoModelo(chave, '57')) return complemento ? '849' : '847'

  const ref = await documentosRepo.buscarPorChave(chave)
  if (!ref || ref.tipo !== 'CTE') return complemento ? '267' : '568'
  if (ref.status === 'CANCELADO') return complemento ? '655' : '569'
  if (!['0', '3'].includes(ref.tpCTe ?? '0')) return complemento ? '491' : '571'
  if (ref.emitenteCnpj !== somenteDigitos(dados.emitente.documento)) return complemento ? '269' : '510'

  const orig = ref.payload as unknown as DadosEmitirCte
  if (!complemento) {
    if ((orig.emitente?.ie ?? '') !== (dados.emitente.ie ?? '')) return '553'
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
  return null
}

// Devolve o cStat da primeira regra violada, ou null se o CT-e passa.
async function regraVioladaCte(dados: DadosEmitirCte): Promise<string | null> {
  const { emitente, tpCTe, tpServico } = dados
  const normalOuSubst = tpCTe === '0' || tpCTe === '3'
  const redespIntermOuMultimodal = tpServico === '3' || tpServico === '4'

  // Gerais
  if (tpCTe === '2') return '215' // CT-e de Anulacao nao existe no leiaute 4.00 (schema: tpCTe 0, 1 ou 3)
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
  const tomador = dados.tomador === 'outros' ? dados.tomadorOutros : dados[dados.tomador]
  if (!tomador) return faltaTomador[dados.tomador]
  if (dados.tomador === 'outros') {
    const docToma = somenteDigitos(tomador.documento)
    const outros = [dados.remetente, dados.destinatario, dados.expedidor, dados.recebedor]
    if (outros.some((p) => p && somenteDigitos(p.documento) === docToma && (p.ie ?? '') === (tomador.ie ?? ''))) return '799'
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
  if (!CFOP_TRANSPORTE.has(cfop)) return '676'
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
  const { vBC, pICMS, vICMS } = dados.icms ?? {}
  if (vBC !== undefined && pICMS !== undefined && vICMS !== undefined && Math.abs((vBC * pICMS) / 100 - vICMS) > 0.01) return '675'

  // Documentos transportados (infDoc) e documentos anteriores (docAnt = CT-e)
  if (normalOuSubst) {
    if (dados.carga?.valorCarga === undefined) return '581'
    const docs = dados.documentos ?? []
    const infDoc = docs.filter((d) => d.tipo !== 'CTE')
    const docAnt = docs.filter((d) => d.tipo === 'CTE')
    if (!redespIntermOuMultimodal && infDoc.length === 0) return '693'
    if (redespIntermOuMultimodal && infDoc.length > 0) return '694'
    if (['1', '2', '3'].includes(tpServico) && docAnt.length === 0) return '521'
    if (tpServico === '0' && docAnt.length > 0) return '747'

    const chavesNfe = infDoc.filter((d) => d.tipo === 'NFE').map((d) => somenteDigitos(d.chave ?? ''))
    if (chavesNfe.some((c) => !chaveDoModelo(c, '55'))) return '843'
    if (new Set(chavesNfe).size !== chavesNfe.length) return '527'
    if (docAnt.some((d) => !chaveDoModelo(d.chave, '57'))) return '844'
    // O sandbox nao conhece todas as NF-e/CT-e do pais: so rejeita quando o documento
    // esta na base dele e foi cancelado (inexistente -> 661/748 so via _simular).
    for (const d of docs) {
      if (d.tipo !== 'NFE' && d.tipo !== 'CTE') continue
      const doc = await documentosRepo.buscarPorChave(somenteDigitos(d.chave ?? ''))
      if (doc?.status === 'CANCELADO') return d.tipo === 'NFE' ? '652' : '750'
    }
  }

  // Modal rodoviario: RNTRC da ANTT e obrigatorio (8 digitos ou ISENTO) no schema do modal.
  if (!/^(\d{8}|ISENTO)$/.test((dados.rntrc ?? '').trim())) return '580'

  // CT-e Complementar / Substituto
  if (tpCTe === '1' || tpCTe === '3') {
    const erro = await validarReferenciado(dados)
    if (erro) return erro
  }

  // Banco: mesma chave natural (UF, CNPJ, modelo, serie, numero) ja autorizada
  if (dados.numero !== undefined && String(dados.numero).trim() !== '') {
    const existente = await documentosRepo.buscarPorNumero('CTE', somenteDigitos(emitente.documento), String(dados.serie), String(Number(dados.numero)))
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
    ufIni: dados.inicioPrestacao?.uf ?? emit.endereco?.uf,
    xMunFim: dados.terminoPrestacao?.municipio,
    cMunFim: dados.terminoPrestacao?.codMunicipio,
    ufFim: dados.terminoPrestacao?.uf,
    xObs: dados.observacoes,
    emit,
    rem: participanteParaXml(dados.remetente),
    exped: participanteParaXml(dados.expedidor),
    receb: participanteParaXml(dados.recebedor),
    dest: participanteParaXml(dados.destinatario),
    vTPrest: dados.valorTotal,
    vRec: dados.valorReceber ?? dados.valorTotal,
    componentes: dados.componentes,
    cstIcms: dados.icms?.cst,
    vBC: dados.icms?.vBC,
    pICMS: dados.icms?.pICMS,
    vICMS: dados.icms?.vICMS,
    vCarga: dados.carga?.valorCarga,
    produtoPredominante: dados.carga?.produtoPredominante,
    qCarga: dados.carga?.pesoKg,
    documentos: dados.documentos?.map((x) => ({ tipo: x.tipo, chave: x.chave ? somenteDigitos(x.chave) : undefined, numero: x.numero, containers: x.containers, unidadeTransporte: x.unidadeTransporte })),
    rntrc: dados.rntrc,
    chaveReferenciada: dados.chaveReferenciada ? somenteDigitos(dados.chaveReferenciada) : undefined,
    protocolo,
    dhRecbto: dataHoraSefaz(dhEmi),
    cstat,
    xMotivo,
  }
}

export async function emitirCte(dados: DadosEmitirCte): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_CTE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_CTE.AUTORIZADO,
    validar: () => validarCte(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf ?? dados.inicioPrestacao?.uf)
      const emitCnpj = somenteDigitos(dados.emitente.documento)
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
        emitenteCnpj: somenteDigitos(dados.emitente.documento),
        destinatarioDoc: dados.destinatario ? somenteDigitos(dados.destinatario.documento) : null,
        valorTotal: dados.valorTotal,
        xml,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
    },
  })
}

export async function cancelarCte(dados: DadosCancelarCte): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'CTE',
    catalogo: CATALOGO_CTE,
    chaveAcesso: somenteDigitos(dados.chaveAcesso),
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_CTE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_CTE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_CTE.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_CTE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_CTE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_CTE_HORAS,
    // Regra-chave: MDF-e AUTORIZADO (ativo) que transporta este CT-e -> 528.
    verificacaoExtra: async (cte) => {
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
