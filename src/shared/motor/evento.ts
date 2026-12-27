// ─────────────────────────────────────────────
// Motor comum dos eventos que nao cancelam o documento: carta de correcao,
// comprovante de entrega, inclusao de condutor, encerramento de CIOT...
// Fluxo: _simular -> localiza o documento -> regras do evento -> grava.
// ─────────────────────────────────────────────

import { Prisma, DocumentoEvento } from '@prisma/client'
import { Catalogo, Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../repositorio/documentos.repository'
import { eventosRepo } from '../repositorio/eventos.repository'
import { gerarProtocolo } from '../utils/chave-acesso'
import { umPorVez } from './fila'
import { RespostaCancelamento, rejeicaoCancelamento, resolverSimulacao, conferirSucessoSimulado, montarLinksArquivos, AVISO_TREINAMENTO } from './motor'

export type DocumentoDoEvento = NonNullable<Awaited<ReturnType<typeof documentosRepo.buscarPorChave>>>

export interface ContextoEvento {
  documento: DocumentoDoEvento
  protocolo: string
  dhEvento: Date
  nSeqEvento: number // sequencia deste evento, por tpEvento (comeca em 1)
}

export interface RespostaEvento extends RespostaCancelamento {
  tpEvento?: string
  nSeqEvento?: number
  xml?: string
}

interface OpcoesEvento {
  tipo: string // tipo do Documento (NFE, CTE, ...)
  catalogo: Catalogo
  chaveAcesso: string // ja normalizada com limparDocumento
  simular?: string | number | null
  codigoSucesso: string // ex.: '135'
  codigoNaoEncontrado: string
  tpEvento: string
  descricao: string // descEvento oficial
  dados: object // payload recebido
  // Regras do evento. "anteriores" traz todos os eventos ja registrados no documento.
  validar?: (documento: DocumentoDoEvento, anteriores: DocumentoEvento[]) => Codigo | null | Promise<Codigo | null>
  gerarXml?: (contexto: ContextoEvento) => string
  // Mudanca no proprio documento (ex.: status), gravada junto com o evento.
  mudanca?: (contexto: ContextoEvento) => Prisma.DocumentoUncheckedUpdateInput
}

export function processarEvento(opcoes: OpcoesEvento): Promise<RespostaEvento> {
  // Mesma fila do cancelamento: um evento por vez em cada documento.
  return umPorVez(`cancelar|${opcoes.chaveAcesso}`, () => executarEvento(opcoes))
}

async function executarEvento(opcoes: OpcoesEvento): Promise<RespostaEvento> {
  const { catalogo, tpEvento, descricao } = opcoes
  const simulado = resolverSimulacao(catalogo, opcoes.simular)
  conferirSucessoSimulado(simulado, opcoes.codigoSucesso)
  if (simulado && !simulado.sucesso) return rejeicaoCancelamento(simulado)

  const documento = await documentosRepo.buscarPorChave(opcoes.chaveAcesso)
  if (!documento || documento.tipo !== opcoes.tipo) return rejeicaoCancelamento(catalogo[opcoes.codigoNaoEncontrado])

  const anteriores = await eventosRepo.listar(documento.id)
  // O sucesso forcado por _simular pula as regras, menos em documento que ja
  // saiu de AUTORIZADO (cancelado, encerrado): la o evento nao faz sentido.
  if (!simulado || documento.status !== 'AUTORIZADO') {
    const reprovado = await opcoes.validar?.(documento, anteriores)
    if (reprovado) return rejeicaoCancelamento(reprovado)
  }

  const codigo = simulado ?? catalogo[opcoes.codigoSucesso]
  const nSeqEvento = anteriores.filter((e) => e.tpEvento === tpEvento).length + 1
  const contexto: ContextoEvento = { documento, protocolo: gerarProtocolo(), dhEvento: new Date(), nSeqEvento }
  const xml = opcoes.gerarXml?.(contexto)

  await eventosRepo.registrar(
    {
      documentoId: documento.id,
      tpEvento,
      descricao,
      sequencia: nSeqEvento,
      protocolo: contexto.protocolo,
      cstat: codigo.cstat,
      xml,
      dados: opcoes.dados as Prisma.InputJsonValue,
      criadoEm: contexto.dhEvento,
    },
    opcoes.mudanca?.(contexto),
  )

  return {
    sucesso: true,
    cstat: codigo.cstat,
    mensagem: codigo.mensagem,
    protocolo: contexto.protocolo,
    tpEvento,
    nSeqEvento,
    xml,
    arquivos: montarLinksArquivos(documento.chaveAcesso, Boolean(documento.xmlEvento)),
    aviso: AVISO_TREINAMENTO,
  }
}
