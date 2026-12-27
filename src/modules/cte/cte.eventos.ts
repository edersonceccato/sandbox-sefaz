// ─────────────────────────────────────────────
// Eventos do CT-e (MOC CT-e 4.00 - Visao Geral, itens 5.1.5, 6.4 a 6.9 e 13)
// e consulta de status do servico (item 4.6).
//   110110 Carta de Correcao                 (modelos 57 e 67)
//   110180/110181 Comprovante de Entrega e o cancelamento dele (57)
//   610110/610111 Prestacao em Desacordo e o cancelamento dele (57 e 67)
// O cancelamento do CT-e (110111) fica em cte.service.ts.
// ─────────────────────────────────────────────

import { createHash } from 'node:crypto'
import { DocumentoEvento } from '@prisma/client'
import { CATALOGO_CTE, CODIGOS_CTE } from '../../catalogos/cte'
import { processarEvento, DocumentoDoEvento, RespostaEvento } from '../../shared/motor/evento'
import { AVISO_TREINAMENTO, conferirSucessoSimulado, rejeicaoCancelamento, resolverSimulacao } from '../../shared/motor/motor'
import { limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import {
  montarXmlEventoCte,
  montarXmlStatusCte,
  textoCte,
  detalheCartaCorrecao,
  detalheComprovanteEntrega,
  detalheCancelamentoComprovante,
  detalheDesacordo,
  detalheCancelamentoDesacordo,
} from '../../shared/xml/cte.xml'
import { cteRepo } from './cte.repository'
import { chaveDoModelo, rej, tomadorDe } from './cte.service'
import { DadosEmitirCte, DadosCartaCorrecao, DadosComprovanteEntrega, DadosCancelarComprovante, DadosDesacordo, DadosCancelarDesacordo, DadosConsultaStatusCte } from './cte.schemas'

const CCE = '110110'
const ENTREGA = '110180'
const CANC_ENTREGA = '110181'
const DESACORDO = '610110'
const CANC_DESACORDO = '610111'
const MAX_SEQUENCIA: Record<string, number> = { [CCE]: 20, [DESACORDO]: 20, [CANC_DESACORDO]: 20, [ENTREGA]: 999, [CANC_ENTREGA]: 999 }
const PRAZO_DESACORDO_DIAS = 45
const LIMITE_NFE_ENTREGA = 2000

// Campos que a carta de correcao nao altera (item 13), em minusculas.
const CAMPOS_FIXOS: Record<string, string> = {
  infcte: 'versao id',
  ide: 'cuf cct mod serie nct tpemis cdv tpamb dhemi modal',
  emit: 'cnpj ie',
  vprest: 'vtprest',
  comp: 'vcomp',
  vprescomp: 'vtprest',
  compcomp: 'vcomp',
  icms00: 'cst vbc picms vicms',
  icms45: 'cst',
  icms90: 'cst predbc vbc picms vicms vcred',
  icmsoutrauf: 'cst predbcoutrauf vbcoutrauf picmsoutrauf vicmsoutrauf',
  icmssn: 'indsn cst',
}
const CAMPOS_FIXOS_POR_MODELO: Record<string, Record<string, string>> = {
  '57': {
    ...CAMPOS_FIXOS,
    toma3: 'toma',
    toma4: 'cnpj cpf ie',
    rem: 'cnpj cpf ie',
    dest: 'cnpj cpf ie',
    infnfe: 'chave',
    icms20: 'cst predbc vbc picms vicms',
    icms60: 'cst vbcstret vicmsstret picmsstret vcred',
  },
  '67': { ...CAMPOS_FIXOS, toma: 'cnpj cpf ie' },
}

const dentro = (texto: string, min: number, max: number) => {
  const n = textoCte(texto, max + 1).length
  return n >= min && n <= max
}

// Payload de qualquer CT-e gravado: normal, simplificado ou OS (nos dois ultimos, tomador e o proprio participante).
type PayloadGravado = Omit<DadosEmitirCte, 'tomador'> & {
  tomador?: DadosEmitirCte['tomador'] | { documento: string }
  entregas?: Array<{ nfes?: string[] }>
}

function documentoDoTomador(documento: DocumentoDoEvento): string {
  const p = documento.payload as unknown as PayloadGravado
  const tomador = typeof p.tomador === 'string' ? tomadorDe(p as DadosEmitirCte) : p.tomador
  return limparDocumento(tomador?.documento ?? '')
}

function nfesTransportadas(documento: DocumentoDoEvento): string[] {
  const p = documento.payload as unknown as PayloadGravado
  const chaves = [...(p.documentos ?? []).filter((d) => d.tipo === 'NFE').map((d) => d.chave), ...(p.entregas ?? []).flatMap((e) => e.nfes ?? [])]
  return chaves.map((c) => limparDocumento(c ?? ''))
}

interface OpcoesEventoCte {
  chave: string
  simular?: string | number
  modelos: string[]
  codigoModelo: string // rejeicao quando a chave e de outro modelo
  tpEvento: string
  descricao: string
  tag: string
  dados: object
  autor?: string // padrao: emitente do CT-e
  schemaInvalido: boolean
  aceitaCancelado?: boolean // o cancelamento do desacordo/entrega nao confere a situacao do CT-e
  validar?: (documento: DocumentoDoEvento, anteriores: DocumentoEvento[]) => Promise<string | null> | string | null
  detalhe: (documento: DocumentoDoEvento) => string
}

// Regras comuns a todos os eventos; as especificas vem em "validar" (cStat ou null).
async function registrarEvento(o: OpcoesEventoCte): Promise<RespostaEvento> {
  const chave = limparDocumento(o.chave)
  if (!o.simular) {
    if (o.schemaInvalido) return rejeicaoCancelamento(rej('630'))
    if (!chaveDoModelo(chave, '57', '64', '67')) return rejeicaoCancelamento(rej(CODIGOS_CTE.CHAVE_INVALIDA))
    if (!o.modelos.includes(chave.slice(20, 22))) return rejeicaoCancelamento(rej(o.codigoModelo))
  }
  return processarEvento({
    tipo: chave.slice(20, 22) === '67' ? 'CTEOS' : 'CTE',
    catalogo: CATALOGO_CTE,
    chaveAcesso: chave,
    simular: o.simular,
    codigoSucesso: CODIGOS_CTE.EVENTO_REGISTRADO,
    codigoNaoEncontrado: CODIGOS_CTE.NAO_CONSTA,
    tpEvento: o.tpEvento,
    descricao: o.descricao,
    dados: o.dados,
    validar: async (documento, anteriores) => {
      if (o.autor && limparDocumento(o.autor) !== documentoDoTomador(documento)) return rej('755')
      if (anteriores.filter((e) => e.tpEvento === o.tpEvento).length >= MAX_SEQUENCIA[o.tpEvento]) return rej('636')
      if (!o.aceitaCancelado && documento.status === 'CANCELADO') return rej(CODIGOS_CTE.JA_CANCELADO)
      const cstat = await o.validar?.(documento, anteriores)
      return cstat ? rej(cstat) : null
    },
    gerarXml: ({ documento, protocolo, dhEvento, nSeqEvento }) =>
      montarXmlEventoCte({
        chave,
        autor: o.autor ? limparDocumento(o.autor) : documento.emitenteCnpj ?? '',
        dhEvento: dataHoraSefaz(dhEvento),
        tpEvento: o.tpEvento,
        nSeqEvento,
        tag: o.tag,
        descricao: o.descricao,
        detalhe: o.detalhe(documento),
        nProtEvento: protocolo,
        cstat: '135',
        xMotivo: 'Evento registrado e vinculado a CT-e',
      }),
  })
}

const possuiSubstituto = async (d: DocumentoDoEvento) => (await cteRepo.contarReferencias(d.chaveAcesso!, ['3', '6'], d.emitenteCnpj)) > 0
const protocoloDifere = (informado: string | undefined, d: DocumentoDoEvento) => Boolean(informado && somenteDigitos(informado) !== d.protocolo)

export function registrarCartaCorrecao(dados: DadosCartaCorrecao): Promise<RespostaEvento> {
  const modelo = limparDocumento(dados.chaveAcesso).slice(20, 22)
  const fixos = CAMPOS_FIXOS_POR_MODELO[modelo] ?? {}
  return registrarEvento({
    chave: dados.chaveAcesso,
    simular: dados._simular,
    modelos: ['57', '67'],
    codigoModelo: '595',
    tpEvento: CCE,
    descricao: 'Carta de Correção',
    tag: 'evCCeCTe',
    dados,
    schemaInvalido: !dados.correcoes.length || dados.correcoes.some((c) => !dentro(c.grupo, 1, 20) || !dentro(c.campo, 1, 20) || !dentro(c.valor, 1, 500)),
    validar: async (documento) => {
      const proibido = dados.correcoes.some((c) => fixos[c.grupo.trim().toLowerCase()]?.split(' ').includes(c.campo.trim().toLowerCase()))
      if (proibido) return '681'
      if (dados.correcoes.some((c) => c.item !== undefined && (c.item < 1 || c.item > 99))) return '522'
      return (await possuiSubstituto(documento)) ? '664' : null
    },
    detalhe: () => detalheCartaCorrecao(dados.correcoes),
  })
}

export function registrarComprovanteEntrega(dados: DadosComprovanteEntrega): Promise<RespostaEvento> {
  const chave = limparDocumento(dados.chaveAcesso)
  const agora = new Date()
  const entrega = dados.dataHoraEntrega ? new Date(dados.dataHoraEntrega) : agora
  const dhHash = dados.dataHoraHash ? new Date(dados.dataHoraHash) : agora
  // hashEntrega = Base64 do SHA-1 de (chave do CT-e + Base64 da imagem), item 6.8.
  const hash = dados.hashEntrega ?? createHash('sha1').update(chave + dados.imagemBase64).digest('base64')
  const nfes = (dados.nfes ?? []).map(limparDocumento)
  const { imagemBase64, ...semImagem } = dados
  return registrarEvento({
    chave,
    simular: dados._simular,
    modelos: ['57'],
    codigoModelo: '732',
    tpEvento: ENTREGA,
    descricao: 'Comprovante de Entrega do CT-e',
    tag: 'evCECTe',
    dados: { ...semImagem, hashEntrega: hash, nfes },
    schemaInvalido:
      !dentro(dados.recebedor.documento, 2, 20) || !dentro(dados.recebedor.nome, 2, 60) || !/^[A-Za-z0-9+/]{27}=$/.test(hash) || nfes.length > LIMITE_NFE_ENTREGA,
    validar: async (documento) => {
      if (protocoloDifere(dados.protocolo, documento)) return '222'
      if (documento.tpCTe === '1') return '869'
      // Compara em segundos, como no XML (dhEmi nao leva milissegundos).
      const emissao = Math.floor(documento.emitidoEm.getTime() / 1000) * 1000
      const foraDoPeriodo = (d: Date) => d.getTime() < emissao || d.getTime() > Date.now()
      if (foraDoPeriodo(entrega)) return '872'
      if (foraDoPeriodo(dhHash)) return '873'
      if ((await cteRepo.eventosAtivos(documento.id, ENTREGA, CANC_ENTREGA)).length) return '870'
      const transportadas = nfesTransportadas(documento)
      const servicoNormal = (documento.tpServico ?? '0') === '0'
      if (servicoNormal && transportadas.length && !nfes.length) return '865'
      if (!servicoNormal && nfes.length) return '871'
      if (nfes.some((c) => !chaveDoModelo(c, '55'))) return '860'
      if (nfes.length && (await cteRepo.buscarCancelado(nfes))) return '652'
      if (new Set(nfes).size !== nfes.length) return '861'
      return nfes.some((c) => !transportadas.includes(c)) ? '864' : null
    },
    detalhe: (documento) =>
      detalheComprovanteEntrega({
        nProt: documento.protocolo ?? '',
        dhEntrega: dataHoraSefaz(entrega),
        documento: dados.recebedor.documento,
        nome: dados.recebedor.nome,
        latitude: dados.latitude,
        longitude: dados.longitude,
        hash,
        dhHash: dataHoraSefaz(dhHash),
        nfes,
      }),
  })
}

// 866: o protocolo tem de ser de um evento deste CT-e ainda nao cancelado.
const eventoInexistente = async (d: DocumentoDoEvento, protocolo: string, tpEvento: string, tpCancelamento: string) =>
  !(await cteRepo.eventosAtivos(d.id, tpEvento, tpCancelamento)).some((e) => e.protocolo === protocolo)

export function cancelarComprovanteEntrega(dados: DadosCancelarComprovante): Promise<RespostaEvento> {
  const protocoloEvento = somenteDigitos(dados.protocoloEvento)
  return registrarEvento({
    chave: dados.chaveAcesso,
    simular: dados._simular,
    modelos: ['57'],
    codigoModelo: '732',
    tpEvento: CANC_ENTREGA,
    descricao: 'Cancelamento do Comprovante de Entrega do CT-e',
    tag: 'evCancCECTe',
    dados: { ...dados, protocoloEvento },
    schemaInvalido: protocoloEvento.length !== 15,
    aceitaCancelado: true,
    validar: async (documento) => {
      if (protocoloDifere(dados.protocolo, documento)) return '222'
      return (await eventoInexistente(documento, protocoloEvento, ENTREGA, CANC_ENTREGA)) ? '866' : null
    },
    detalhe: (documento) => detalheCancelamentoComprovante(documento.protocolo ?? '', protocoloEvento),
  })
}

export function registrarDesacordo(dados: DadosDesacordo): Promise<RespostaEvento> {
  return registrarEvento({
    chave: dados.chaveAcesso,
    simular: dados._simular,
    modelos: ['57', '67'],
    codigoModelo: '595',
    tpEvento: DESACORDO,
    descricao: 'Prestação do Serviço em Desacordo',
    tag: 'evPrestDesacordo',
    dados,
    autor: dados.documentoTomador,
    schemaInvalido: !dentro(dados.observacao, 15, 255),
    validar: async (documento) => {
      if (await possuiSubstituto(documento)) return '664'
      return Date.now() - documento.emitidoEm.getTime() > PRAZO_DESACORDO_DIAS * 86_400_000 ? '787' : null
    },
    detalhe: () => detalheDesacordo(dados.observacao),
  })
}

export function cancelarDesacordo(dados: DadosCancelarDesacordo): Promise<RespostaEvento> {
  const protocoloEvento = somenteDigitos(dados.protocoloEvento)
  return registrarEvento({
    chave: dados.chaveAcesso,
    simular: dados._simular,
    modelos: ['57', '67'],
    codigoModelo: '595',
    tpEvento: CANC_DESACORDO,
    descricao: 'Cancelamento Prestação do Serviço em Desacordo',
    tag: 'evCancPrestDesacordo',
    dados: { ...dados, protocoloEvento },
    autor: dados.documentoTomador,
    schemaInvalido: protocoloEvento.length !== 15,
    aceitaCancelado: true,
    validar: async (documento) => {
      if (await possuiSubstituto(documento)) return '664'
      return (await eventoInexistente(documento, protocoloEvento, DESACORDO, CANC_DESACORDO)) ? '866' : null
    },
    detalhe: () => detalheCancelamentoDesacordo(protocoloEvento),
  })
}

// Status do servico (retConsStatServCTe). O CT-e e o CT-e OS usam o mesmo webservice.
export function consultarStatusCte(consulta: DadosConsultaStatusCte) {
  const simulado = resolverSimulacao(CATALOGO_CTE, consulta._simular)
  conferirSucessoSimulado(simulado, CODIGOS_CTE.EM_OPERACAO)
  const codigo = simulado ?? rej(CODIGOS_CTE.EM_OPERACAO)
  const cUF = codigoUfPorSigla(consulta.uf)
  const dhRecbto = dataHoraSefaz(new Date())
  return {
    sucesso: codigo.sucesso,
    cstat: codigo.cstat,
    mensagem: codigo.mensagem,
    cUF,
    dhRecbto,
    xml: montarXmlStatusCte({ cUF, cstat: codigo.cstat, xMotivo: codigo.mensagem, dhRecbto }),
    aviso: AVISO_TREINAMENTO,
  }
}
