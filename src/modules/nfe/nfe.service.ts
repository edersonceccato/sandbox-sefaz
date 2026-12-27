// ─────────────────────────────────────────────
// Service da NF-e (modelo 55), com o fluxo comum que a NFC-e (modelo 65) reaproveita.
// Rejeicoes reais (MOC 7.0 Anexo I + NT 2025.002), geracao de chave,
// XML fiel (nfeProc) + DANFE (pdfmake), gravacao e cancelamento (24h).
// ─────────────────────────────────────────────

import { DocumentoEvento } from '@prisma/client'
import { umPorVez } from '../../shared/motor/fila'
import { CATALOGO_NFE, CODIGOS_NFE } from '../../catalogos/nfe'
import { CFOPS_DEVOLUCAO, CFOPS_NFE } from '../../catalogos/nfe-cfop'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { BadRequest } from '../../shared/erros/erros-http'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { DocumentoDoEvento } from '../../shared/motor/evento'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfValido, municipioIbgeValido, limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { ieValida } from '../../shared/utils/inscricao-estadual'
import { chaveAcessoValida, gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { contadoresRepo, resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { CODIGO_UF, codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz, dataIso } from '../../shared/xml/base-xml'
import { montarXmlNfe, montarXmlEventoNfe, detalheCancelamento, detalheCancelamentoSubstituicao, indIEDest, DadosNfeXml, ItemNfe, PagamentoXml } from '../../shared/xml/nfe.xml'
import { gerarDanfe } from '../../shared/pdf/danfe.pdf'
import { DadosParticipante, participanteParaXml } from '../../shared/schemas/comuns'
import { DadosEmitirNfe, DadosCancelarNfe } from './nfe.schemas'
import { arred, calcularImpostos, ContextoFiscal, exigirImpostos, regraImpostosItem, regraTotais, somarTotais, Totais } from './nfe.impostos'
import { nfeRepo } from './nfe.repository'
import { eventosRepo } from '../../shared/repositorio/eventos.repository'

const UFS_IBGE = Object.values(CODIGO_UF)
// UFs que nao aceitam destinatario "contribuinte ISENTO de IE" (regra E16a-30).
const UFS_SEM_ISENTO = ['AM', 'BA', 'CE', 'GO', 'MG', 'MS', 'MT', 'PA', 'PE', 'RN', 'SE', 'SP']
// CFOP aceitos na NFC-e (regra I08-150).
const CFOPS_NFCE = ['5101', '5102', '5103', '5104', '5115', '5405', '5656', '5667']
// CFOP que dispensam a referencia na devolucao (excecao da regra 321).
const DEVOLUCAO_SEM_REFERENCIA = ['1201', '1202', '1410', '1411', '5921', '6921']

// Nota de qualquer um dos dois modelos: na NFC-e o destinatario e opcional e ha pagamento.
type DestinatarioNota = Omit<DadosParticipante, 'nome'> & { nome?: string }
export interface DadosNota extends Omit<DadosEmitirNfe, 'destinatario'> {
  destinatario?: DestinatarioNota
  pagamentos?: PagamentoXml[]
  troco?: number
  indPres?: string
  contingencia?: { dataHoraEntrada: string; justificativa: string } // so NFC-e (tpEmis 9)
}

// O que muda de um modelo para o outro.
export interface PerfilNota {
  modelo: '55' | '65'
  tipo: 'NFE' | 'NFCE'
  // Regras so deste modelo: as da identificacao (grupo B) e as do total e do pagamento (W e YA).
  regraOperacao?: () => string | null
  regraPagamento?: (totais: Totais) => string | null
  gerarPdf: (d: DadosNfeXml) => Promise<string>
  qrCode?: (nota: DadosNfeXml) => DadosNfeXml['qrCode']
}
const PERFIL_NFE: PerfilNota = { modelo: '55', tipo: 'NFE', gerarPdf: gerarDanfe }

const uf = (p?: Pick<DadosParticipante, 'endereco'>) => (p?.endereco?.uf ?? '').toUpperCase()
const isento = (ie?: string) => (ie ?? '').trim().toUpperCase() === 'ISENTO'

// idDest: 1=interna 2=interestadual (informado ou pela UF das partes).
function destinoOperacao(dados: DadosNota): '1' | '2' {
  return dados.idDest ?? (uf(dados.destinatario) && uf(dados.destinatario) !== uf(dados.emitente) ? '2' : '1')
}

type ItemPayload = NonNullable<DadosNota['itens']>[number]

function contextoFiscal(dados: DadosNota, modelo: PerfilNota['modelo']): ContextoFiscal {
  return {
    modelo,
    crt: dados.emitente.crt,
    finNFe: dados.finNFe,
    tpNF: dados.tpNF,
    idDest: destinoOperacao(dados),
    indFinal: dados.indFinal,
    indIEDest: indIEDest(dados.destinatario?.ie),
    ufEmit: uf(dados.emitente),
    ufDest: uf(dados.destinatario),
    data: dataIso(new Date()),
    chaveReferenciada: limparDocumento(dados.chaveReferenciada ?? ''),
  }
}

// Completa os itens (codigo, CFOP, unidade, valores, impostos). E a UNICA fonte dos
// valores usados na validacao, no XML e no DANFE.
export function completarItens(dados: DadosNota, modelo: PerfilNota['modelo'] = '55'): ItemNfe[] {
  const itens = dados.itens?.length ? dados.itens : [{ descricao: 'ITEM DE TREINAMENTO', valorTotal: dados.valorTotal }]
  const ctx = contextoFiscal(dados, modelo)
  const grupo = (dados.tpNF === '0' ? 1 : 5) + (destinoOperacao(dados) === '2' ? 1 : 0)
  return itens.map((item: Partial<ItemPayload> & { descricao: string }, i) => {
    const quantidade = Number((item.quantidade ?? 1).toFixed(4))
    const valorTotal = arred(item.valorTotal ?? (item.valorUnitario ?? 0) * quantidade)
    const base = {
      codigo: item.codigo ?? String(i + 1),
      descricao: item.descricao,
      // 00000000 = item sem classificacao possivel na tabela (regra 777, observacao 3).
      ncm: item.ncm === undefined ? '00000000' : somenteDigitos(item.ncm),
      cfop: item.cfop ? somenteDigitos(item.cfop) : `${grupo}${dados.finNFe === '4' ? '202' : '102'}`,
      unidade: item.unidade ?? 'UN',
      quantidade,
      valorUnitario: item.valorUnitario ?? (quantidade ? valorTotal / quantidade : 0),
      valorTotal,
      origem: item.origem ?? '0',
      cest: item.cest,
      frete: arred(item.frete ?? 0),
      seguro: arred(item.seguro ?? 0),
      desconto: arred(item.desconto ?? 0),
      outrasDespesas: arred(item.outrasDespesas ?? 0),
    }
    exigirImpostos(ctx, item.impostos, i)
    return { ...base, ...calcularImpostos(ctx, base, item.impostos) }
  })
}

// Campos que o schema XML exige e nao tem cStat proprio: erro 400 dizendo qual e.
function exigirLeiaute(dados: DadosNota, modelo: PerfilNota['modelo']): void {
  const falha = (campo: string, regra: string) => {
    throw new BadRequest(`${campo}: ${regra} (schema XML da NF-e 4.00)`)
  }
  for (const papel of ['emitente', 'destinatario'] as const) {
    const p = dados[papel]
    if (!p) continue
    const e = p.endereco ?? {}
    // Na NFC-e, nome e endereco do consumidor podem faltar.
    const [semNome, semEndereco] = modelo === '65' && papel === 'destinatario' ? [!p.nome, !p.endereco] : [false, false]
    const obrigatorios: Array<[string, string | undefined, number]> = semEndereco
      ? []
      : [
          ['endereco.logradouro', e.logradouro, 2],
          ['endereco.numero', e.numero, 1],
          ['endereco.bairro', e.bairro, 2],
          ['endereco.municipio', e.municipio, 2],
        ]
    if (!semNome) obrigatorios.push(['nome', p.nome, 2])
    for (const [campo, v, min] of obrigatorios) {
      const tamanho = (v ?? '').trim().length
      if (tamanho < min || tamanho > 60) falha(`${papel}.${campo}`, `obrigatorio, de ${min} a 60 caracteres`)
    }
    if (!semEndereco && !e.codMunicipio) falha(`${papel}.endereco.codMunicipio`, 'obrigatorio (codigo IBGE)')
    if ((p.fantasia ?? '').length > 60) falha(`${papel}.fantasia`, 'ate 60 caracteres')
    if ((e.complemento ?? '').length > 60) falha(`${papel}.endereco.complemento`, 'ate 60 caracteres')
    if ((papel === 'emitente' || e.cep) && somenteDigitos(e.cep ?? '').length !== 8) falha(`${papel}.endereco.cep`, 'deve ter 8 digitos')
    const fone = p.fone ?? e.fone
    if (fone && !/^\d{6,14}$/.test(somenteDigitos(fone))) falha(`${papel}.fone`, 'deve ter de 6 a 14 digitos')
  }
  // O XML da NF-e so aceita caracteres ate o U+00FF (sem travessao longo, aspas curvas, emoji...).
  const invalido = JSON.stringify([dados.emitente, dados.destinatario, dados.itens, dados.naturezaOperacao, dados.informacoesComplementares, dados.pagamentos, dados.contingencia]).match(/[^\u0000-\u00ff]/u)
  if (invalido) falha(`caractere "${invalido[0]}"`, 'nao permitido no XML')
}

// CNPJ/CPF, serie, municipio e IE do emitente (grupos B26 e C).
function regraEmitente(dados: DadosNota): string | null {
  const { emitente } = dados
  const doc = limparDocumento(emitente.documento)
  const serie = Number(dados.serie)
  const ehCpf = doc.length === 11
  if (ehCpf ? !cpfValido(doc) : !cnpjValido(doc)) return ehCpf ? '401' : '207'
  if (serie > 889 && (serie < 920 || serie > 969)) return '244'
  if (ehCpf && serie < 920) return '495'
  if (!ehCpf && serie > 909) return '503'
  if (emitente.endereco?.codMunicipio) {
    if (!municipioIbgeValido(emitente.endereco.codMunicipio, UFS_IBGE)) return '272'
    if (somenteDigitos(emitente.endereco.codMunicipio).slice(0, 2) !== CODIGO_UF[uf(emitente)]) return '273'
  }
  if (isento(emitente.ie)) return '554'
  if (!emitente.ie || /^0*$/.test(somenteDigitos(emitente.ie))) return '229'
  if (!ieValida(emitente.ie, uf(emitente), false)) return '209'
  return null
}

// CNPJ/CPF, nome, endereco, municipio e IE do destinatario (grupo E).
function regraDestinatario(dados: DadosNota, modelo: PerfilNota['modelo']): string | null {
  const { emitente, destinatario } = dados
  if (!destinatario) return null // consumidor nao identificado (NFC-e)
  const doc = limparDocumento(destinatario.documento)
  if (doc.length === 11 ? !cpfValido(doc) : !cnpjValido(doc)) return doc.length === 11 ? '237' : '208'
  if (modelo === '55') {
    if (!destinatario.nome?.trim()) return '724'
    if (!destinatario.endereco || !uf(destinatario)) return '726'
  } else {
    if (doc.length === 14 && doc === limparDocumento(emitente.documento)) return '220'
    if (destinatario.ie) return '789'
  }
  if (!destinatario.endereco) return null
  if (uf(destinatario) === 'EX') return '720' // o sandbox nao tem idEstrangeiro
  if (destinatario.endereco.codMunicipio) {
    if (!municipioIbgeValido(destinatario.endereco.codMunicipio, UFS_IBGE)) return '274'
    if (somenteDigitos(destinatario.endereco.codMunicipio).slice(0, 2) !== CODIGO_UF[uf(destinatario)]) return '275'
  }
  const interestadual = destinoOperacao(dados) === '2'
  if (interestadual && uf(destinatario) === uf(emitente) && doc !== limparDocumento(emitente.documento)) return '772'
  if (interestadual && isento(destinatario.ie) && UFS_SEM_ISENTO.includes(uf(destinatario))) return '805'
  if (destinatario.ie && !ieValida(destinatario.ie, uf(destinatario))) return '210'
  if (modelo === '55' && dados.tpNF === '1' && dados.indFinal !== '1' && indIEDest(destinatario.ie) === '9') return '696'
  return null
}

// Itens (grupo I). Devolve o codigo e o item, que vai no [nItem: n] da mensagem oficial.
function regraItens(dados: DadosNota, itens: ItemNfe[], modelo: PerfilNota['modelo']): { cstat: string; nItem: number } | null {
  const idDest = destinoOperacao(dados)
  const ctx = contextoFiscal(dados, modelo)
  for (const [i, item] of itens.entries()) {
    const erro = (cstat: string) => ({ cstat, nItem: i + 1 })
    const { ncm, cfop } = item
    if (ncm === '00') {
      if (dados.finNFe !== '3') return erro('471')
    } else if (ncm.length !== 8) return erro('777')

    if (!CFOPS_NFE.has(cfop)) return erro('770')
    const entrada = '123'.includes(cfop[0])
    if (entrada && dados.tpNF === '1') return erro('518')
    if (!entrada && dados.tpNF === '0') return erro('519')
    if ('37'.includes(cfop[0])) return erro('731')
    if ('26'.includes(cfop[0]) && idDest !== '2') return erro('732')
    if ('15'.includes(cfop[0]) && idDest !== '1') return erro('733')

    if (modelo === '65') {
      if (cfop === '5933') return erro('374') // servico exige o grupo do ISSQN, que o sandbox nao tem
      if (!CFOPS_NFCE.includes(cfop)) return erro('725')
    }

    const devolucao = CFOPS_DEVOLUCAO.has(cfop)
    const excecao = ['1949', '2949'].includes(cfop) || (['5949', '6949'].includes(cfop) && ncm === '27112100')
    if (dados.finNFe === '4' && !devolucao && !excecao) return erro('327')
    // Complementar pode repetir o CFOP de devolucao da nota original.
    if (!['2', '4'].includes(dados.finNFe) && devolucao) return erro('328')

    // Tolerancia de 1 centavo; a folga extra cobre so o erro binario da subtracao.
    if (dados.finNFe === '1' && Math.abs(arred(item.valorUnitario * item.quantidade) - item.valorTotal) > 0.0101) return erro('629')
    if (item.desconto > item.valorTotal) return erro('483')

    const imposto = regraImpostosItem(ctx, item)
    if (imposto) return erro(imposto)
  }
  return null
}

// Documento referenciado (grupos B25 e BA) - formato da chave e situacao na base.
async function regraReferencia(dados: DadosNota, itens: ItemNfe[]): Promise<string | null> {
  const chave = limparDocumento(dados.chaveReferenciada ?? '')
  if (!chave) {
    if (dados.finNFe === '2') return '254'
    if (dados.finNFe === '4' && !itens.every((i) => DEVOLUCAO_SEM_REFERENCIA.includes(i.cfop))) return '321'
    return null
  }
  if (chave.length !== 44) throw new BadRequest('chaveReferenciada deve ter 44 digitos')
  if (!chaveAcessoValida(chave)) return '547'
  if (!UFS_IBGE.includes(chave.slice(0, 2))) return '522'
  const ano = Number(chave.slice(2, 4))
  const mes = Number(chave.slice(4, 6))
  if (ano < 6 || ano > Number(dataHoraSefaz(new Date()).slice(2, 4)) || mes < 1 || mes > 12) return '524'
  const cpfNaChave = Number(chave.slice(22, 25)) >= 910
  const autor = cpfNaChave ? chave.slice(9, 20) : chave.slice(6, 20)
  if (cpfNaChave ? !cpfValido(autor) : !cnpjValido(autor)) return '552'
  if (!['55', '65', '59'].includes(chave.slice(20, 22))) return '679'
  if (/^0+$/.test(chave.slice(25, 34))) return '683'

  const mesmaUf = chave.slice(0, 2) === CODIGO_UF[uf(dados.emitente)]
  if (dados.finNFe === '2') {
    if (autor !== limparDocumento(dados.emitente.documento)) return '269'
    if (!mesmaUf) return '678'
  }
  if (chave.slice(20, 22) === '59') return null // CF-e SAT: nao existe na base do sandbox
  const original = await documentosRepo.buscarPorChave(chave)
  if (!original) return mesmaUf ? '267' : null
  if (dados.finNFe === '2') {
    if (original.finNFe === '2') return '268'
    if (original.status === 'CANCELADO') return '686'
  }
  // Tolerancia oficial de R$ 1,00 no valor devolvido.
  if (dados.finNFe === '4' && dados.valorTotal > Number(original.valorTotal) + 1) return '545'
  return null
}

// Devolve a rejeicao oficial da primeira regra violada (ou null).
async function validarNota(dados: DadosNota, perfil: PerfilNota): Promise<Codigo | null> {
  const { modelo, tipo } = perfil
  const itens = completarItens(dados, modelo)
  const cabecalho = perfil.regraOperacao?.() ?? regraEmitente(dados) ?? regraDestinatario(dados, modelo)
  if (cabecalho) return CATALOGO_NFE[cabecalho]
  exigirLeiaute(dados, modelo)

  const referencia = await regraReferencia(dados, itens)
  if (referencia) return CATALOGO_NFE[referencia]

  const item = regraItens(dados, itens, modelo)
  if (item) {
    const codigo = CATALOGO_NFE[item.cstat]
    return { ...codigo, mensagem: `${codigo.mensagem} [nItem: ${item.nItem}]` }
  }

  const totais = somarTotais(itens, dataIso(new Date()))
  const total = regraTotais(dados.totais, totais)
  if (total) return CATALOGO_NFE[total]
  // Tolerancia de R$ 0,50 no total (observacao da regra W16-10).
  if (Math.abs(totais.vNF - arred(dados.valorTotal)) > 0.5001) return CATALOGO_NFE['610']

  const pagamento = perfil.regraPagamento?.(totais)
  if (pagamento) return CATALOGO_NFE[pagamento]

  if (dados.numero) {
    const existente = await documentosRepo.buscarPorNumero(tipo, limparDocumento(dados.emitente.documento), String(Number(dados.serie)), String(Number(dados.numero)))
    if (existente) return CATALOGO_NFE[existente.status === 'CANCELADO' ? '218' : '204']
    if (await nfeRepo.buscarInutilizacao(modelo, limparDocumento(dados.emitente.documento), String(Number(dados.serie)), Number(dados.numero))) return CATALOGO_NFE['206']
  }
  return null
}

export const emitirNfe = (dados: DadosEmitirNfe) => emitirNota(dados, PERFIL_NFE)

export async function emitirNota(dados: DadosNota, perfil: PerfilNota): Promise<RespostaEmissao> {
  return umPorVez(`${perfil.tipo}|${limparDocumento(dados.emitente.documento)}`, () => processarNota(dados, perfil))
}

async function processarNota(dados: DadosNota, perfil: PerfilNota): Promise<RespostaEmissao> {
  const { modelo, tipo } = perfil
  return processarEmissao({
    catalogo: CATALOGO_NFE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_NFE.AUTORIZADO,
    validar: () => validarNota(dados, perfil),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf)
      const emitDoc = limparDocumento(dados.emitente.documento)
      const serie = String(Number(dados.serie))
      const sequencia = `${tipo}|${serie}|${emitDoc}`
      let numero = await resolverNumeroDocumento(sequencia, dados.numero)
      // A numeracao automatica pula as faixas inutilizadas.
      for (let faixa; !dados.numero && (faixa = await nfeRepo.buscarInutilizacao(modelo, emitDoc, serie, Number(numero))); ) {
        await contadoresRepo.garantirMinimo(sequencia, faixa.numeroFinal)
        numero = await resolverNumeroDocumento(sequencia)
      }
      if (numero.length > 9) throw new BadRequest(`Numeracao da serie ${serie} esgotada (999999999): use outra serie`)
      const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: emitDoc, modelo, serie, numero, tpEmis: dados.contingencia ? 9 : 1 })
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()
      const itens = completarItens(dados, modelo)

      const dadosNfe: DadosNfeXml = {
        modelo,
        chave,
        cUF,
        cNF: cCod,
        cDV,
        natOp: dados.naturezaOperacao,
        serie,
        numero,
        finNFe: dados.finNFe,
        tpNF: dados.tpNF,
        idDest: destinoOperacao(dados),
        dhEmi: dataHoraSefaz(dhEmi),
        indFinal: dados.indFinal,
        indPres: dados.indPres ?? '1',
        modFrete: dados.modalidadeFrete ?? (itens.some((i) => i.frete) ? '0' : '9'),
        emit: { ...participanteParaXml(dados.emitente)!, crt: dados.emitente.crt },
        // O nome so falta na NFC-e, e o XML omite a tag vazia.
        dest: participanteParaXml(dados.destinatario as DadosParticipante | undefined),
        itens,
        totais: somarTotais(itens, dataIso(dhEmi)),
        valorTotal: arred(dados.valorTotal),
        pagamentos: dados.pagamentos ?? [],
        troco: dados.troco,
        contingencia: dados.contingencia && { dhCont: dataHoraSefaz(new Date(dados.contingencia.dataHoraEntrada)), xJust: dados.contingencia.justificativa },
        chaveReferenciada: limparDocumento(dados.chaveReferenciada ?? '') || undefined,
        infAdic: dados.informacoesComplementares,
        protocolo,
        dhRecbto: dataHoraSefaz(dhEmi),
        cstat,
        xMotivo: codigo.mensagem,
      }
      dadosNfe.qrCode = perfil.qrCode?.(dadosNfe)
      const xml = montarXmlNfe(dadosNfe)
      const pdfBase64 = await perfil.gerarPdf(dadosNfe)

      const documento = await documentosRepo.criar({
        tipo,
        chaveAcesso: chave,
        numero,
        serie,
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        finNFe: dados.finNFe,
        emitenteCnpj: emitDoc,
        destinatarioDoc: dados.destinatario && limparDocumento(dados.destinatario.documento),
        valorTotal: dadosNfe.valorTotal,
        xml,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
    },
  })
}

// Chave que nao e de uma NF-e da base: DV errado, outro modelo ou inexistente.
export function codigoChaveNaoEncontrada(chave: string): string {
  if (!chaveAcessoValida(chave)) return CODIGOS_NFE.CHAVE_DV_INVALIDO
  if (!['55', '65'].includes(chave.slice(20, 22))) return CODIGOS_NFE.CHAVE_MODELO_INVALIDO
  return CODIGOS_NFE.CHAVE_INEXISTENTE
}

// Eventos de comprovante de entrega (NT 2021.001) e o cancelamento deles.
export const ENTREGA = '110130'
export const CANC_ENTREGA = '110131'

// Comprovantes de entrega que nao tem o 110131 correspondente.
export function comprovantesAtivos(eventos: DocumentoEvento[]): DocumentoEvento[] {
  const cancelados = eventos.filter((e) => e.tpEvento === CANC_ENTREGA).map((e) => somenteDigitos((e.dados as { protocoloEvento?: string })?.protocoloEvento ?? ''))
  return eventos.filter((e) => e.tpEvento === ENTREGA && !cancelados.includes(e.protocolo ?? ''))
}

// Manifestacoes conclusivas do destinatario: vale a ultima registrada.
export const CONFIRMACAO = '210200'
export const MANIFESTACOES_CONCLUSIVAS = [CONFIRMACAO, '210220', '210240']

export async function cancelarNfe(dados: DadosCancelarNfe): Promise<RespostaCancelamento> {
  return cancelarNota(dados, 'NFE', ambiente.PRAZO_CANCELAMENTO_NFE_HORAS)
}

// Cancelamento por substituicao (110112): so muda o evento e as regras da nota substituta.
interface OpcoesSubstituicao {
  chaveSubstituta: string
  validar: (nota: DocumentoDoEvento) => Promise<Codigo | null>
}

export async function cancelarNota(dados: DadosCancelarNfe, tipo: PerfilNota['tipo'], prazoHoras: number, substituicao?: OpcoesSubstituicao): Promise<RespostaCancelamento> {
  const chaveAcesso = limparDocumento(dados.chaveAcesso)
  return processarCancelamento({
    tipo,
    catalogo: CATALOGO_NFE,
    chaveAcesso,
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_NFE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: codigoChaveNaoEncontrada(chaveAcesso),
    // O 110112 e outro evento: em nota ja cancelada nao ha duplicidade, e sim falta de nota autorizada.
    codigoJaCancelado: substituicao ? '580' : CODIGOS_NFE.JA_CANCELADA,
    codigoPrazoExcedido: CODIGOS_NFE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_NFE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras,
    verificacaoExtra: async (nota) => {
      if (substituicao) return substituicao.validar(nota)
      const eventos = await eventosRepo.listar(nota.id)
      if (eventos.filter((e) => MANIFESTACOES_CONCLUSIVAS.includes(e.tpEvento)).at(-1)?.tpEvento === CONFIRMACAO) return CATALOGO_NFE['221']
      if (comprovantesAtivos(eventos).length) return CATALOGO_NFE[CODIGOS_NFE.COM_COMPROVANTE_ENTREGA]
      return (await nfeRepo.buscarTransporte(chaveAcesso)) ? CATALOGO_NFE[CODIGOS_NFE.COM_CTE_OU_MDFE] : null
    },
    gerarEventoXml: (nota, protocolo, dhEvento) => {
      // Fora do prazo aceito pela UF (_simular 151/155), o evento volta 155; no prazo, 135.
      const cstat = ['151', '155'].includes(String(dados._simular)) ? '155' : '135'
      const protocoloNota = nota.protocolo ?? ''
      // So falta justificativa quando o sucesso foi forcado via _simular (xJust exige 15 caracteres).
      const justificativa = dados.justificativa?.trim() || 'Cancelamento simulado em ambiente de treinamento'
      return montarXmlEventoNfe({
        ...(substituicao
          ? { tpEvento: '110112', descEvento: 'Cancelamento por substituicao', detalhe: detalheCancelamentoSubstituicao(chaveAcesso.slice(0, 2), protocoloNota, justificativa, substituicao.chaveSubstituta) }
          : { tpEvento: '110111', descEvento: 'Cancelamento', detalhe: detalheCancelamento(protocoloNota, justificativa) }),
        chave: nota.chaveAcesso!,
        cOrgao: nota.chaveAcesso!.slice(0, 2),
        autor: nota.emitenteCnpj ?? '',
        dhEvento: dataHoraSefaz(dhEvento),
        protocolo,
        cstat,
        xMotivo: CATALOGO_NFE[cstat].mensagem,
      })
    },
  })
}
