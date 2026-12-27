// ─────────────────────────────────────────────
// Motor comum de cancelamento.
// Fluxo padrao: resolve _simular -> localiza documento -> valida estado
// (ja cancelado / encerrado) -> justificativa -> dependencias -> prazo.
// Regras especificas (ex.: prazo do CIOT contado a partir do inicio da
// viagem) entram via callbacks (verificarPrazo / verificacaoExtra).
// ─────────────────────────────────────────────

import { umPorVez } from './fila'
import { carimbarCancelado } from '../pdf/carimbo'
import { Catalogo, Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../repositorio/documentos.repository'
import { prazoExpirado } from '../utils/datas'
import { gerarProtocolo } from '../utils/chave-acesso'
import { RespostaCancelamento, rejeicaoCancelamento, resolverSimulacao, conferirSucessoSimulado, montarLinksArquivos, AVISO_TREINAMENTO } from './motor'

// Justificativa padrao SEFAZ: entre 15 e 255 caracteres.
export function justificativaValida(justificativa?: string, min = 15, max = 255): boolean {
  const j = (justificativa ?? '').trim()
  return j.length >= min && j.length <= max
}

type DocumentoComVinculos = NonNullable<Awaited<ReturnType<typeof documentosRepo.buscarPorChave>>>

interface OpcoesCancelamento {
  tipo: string
  catalogo: Catalogo
  chaveAcesso: string
  justificativa?: string
  simular?: string | number | null

  // Codigos do catalogo usados nas rejeicoes/sucesso.
  codigoSucesso: string
  codigoNaoEncontrado: string
  codigoJaCancelado: string
  codigoPrazoExcedido: string
  codigoJustificativaObrigatoria: string

  // Prazo em horas contado a partir da emissao (padrao). Ignorado se
  // verificarPrazo for informado.
  prazoHoras?: number
  minJustificativa?: number
  exigeJustificativa?: boolean

  // Callback opcional: retorna true se o prazo estourou (regra propria).
  verificarPrazo?: (documento: DocumentoComVinculos) => boolean
  // Callback opcional: valida estado/dependencias antes do prazo.
  // Retorna o Codigo de rejeicao ou null se estiver tudo certo.
  verificacaoExtra?: (documento: DocumentoComVinculos) => Promise<Codigo | null> | Codigo | null
  // Callback opcional: monta o XML do evento de cancelamento (procEvento...)
  // para ser guardado. Recebe o documento, o protocolo do evento e a data.
  gerarEventoXml?: (documento: DocumentoComVinculos, protocolo: string, dhEvento: Date) => string
}

export async function processarCancelamento(opcoes: OpcoesCancelamento): Promise<RespostaCancelamento> {
  return umPorVez(`cancelar|${opcoes.chaveAcesso}`, () => executarCancelamento(opcoes))
}

async function executarCancelamento(opcoes: OpcoesCancelamento): Promise<RespostaCancelamento> {
  const { catalogo } = opcoes

  // _simular forcando rejeicao: devolve na hora.
  const simulado = resolverSimulacao(catalogo, opcoes.simular)
  conferirSucessoSimulado(simulado, opcoes.codigoSucesso)
  if (simulado && !simulado.sucesso) return rejeicaoCancelamento(simulado)

  // Localiza o documento pela chave/identificador.
  const documento = await documentosRepo.buscarPorChave(opcoes.chaveAcesso)
  if (!documento || documento.tipo !== opcoes.tipo) {
    return rejeicaoCancelamento(catalogo[opcoes.codigoNaoEncontrado])
  }
  if (documento.status === 'CANCELADO') {
    return rejeicaoCancelamento(catalogo[opcoes.codigoJaCancelado])
  }

  // Quando o sucesso nao foi forcado, roda todas as validacoes reais.
  if (!simulado) {
    // Dependencias / estado (ex.: MDF-e ativo bloqueando cancelamento do CT-e).
    if (opcoes.verificacaoExtra) {
      const rejeitado = await opcoes.verificacaoExtra(documento)
      if (rejeitado) return rejeicaoCancelamento(rejeitado)
    }

    // Justificativa (padrao SEFAZ: 15 a 255 caracteres).
    if (opcoes.exigeJustificativa !== false) {
      if (!justificativaValida(opcoes.justificativa, opcoes.minJustificativa ?? 15)) {
        return rejeicaoCancelamento(catalogo[opcoes.codigoJustificativaObrigatoria])
      }
    }

    // Prazo: regra propria (verificarPrazo) ou padrao (a partir da emissao).
    const expirou = opcoes.verificarPrazo
      ? opcoes.verificarPrazo(documento)
      : prazoExpirado(documento.emitidoEm, opcoes.prazoHoras ?? 24)
    if (expirou) {
      return rejeicaoCancelamento(catalogo[opcoes.codigoPrazoExcedido])
    }
  }

  // Aprovado: grava o cancelamento.
  const cstat = simulado?.cstat ?? opcoes.codigoSucesso
  const codigo = catalogo[cstat]
  const protocolo = gerarProtocolo()
  const dhEvento = new Date()

  // Monta o XML do evento de cancelamento (procEvento...) se houver gerador.
  const xmlEvento = opcoes.gerarEventoXml ? opcoes.gerarEventoXml(documento, protocolo, dhEvento) : null

  // A partir daqui o PDF baixado sai com o carimbo de cancelado.
  const texto = documento.tipo.startsWith('NF') ? 'CANCELADA' : 'CANCELADO'
  const pdfBase64 = documento.pdfBase64 && (await carimbarCancelado(documento.pdfBase64, texto))

  await documentosRepo.atualizar(documento.id, {
    pdfBase64,
    status: 'CANCELADO',
    cstat,
    motivo: codigo.mensagem,
    canceladoEm: dhEvento,
    justificativaCancelamento: opcoes.justificativa ?? null,
    protocoloCancelamento: protocolo,
    xmlEvento,
  })

  return {
    sucesso: true,
    cstat,
    mensagem: codigo.mensagem,
    protocolo,
    arquivos: montarLinksArquivos(documento.chaveAcesso, Boolean(xmlEvento)),
    aviso: AVISO_TREINAMENTO,
  }
}
