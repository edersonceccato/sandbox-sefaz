// ─────────────────────────────────────────────
// Motor comum de emissao/cancelamento.
// Centraliza a logica compartilhada por todos os documentos:
//   - resolucao do campo _simular (forcar qualquer codigo do catalogo)
//   - montagem padronizada das respostas de sucesso e rejeicao
//   - marca d'agua textual de treinamento em toda resposta
// ─────────────────────────────────────────────

import { Catalogo, Codigo } from '../../catalogos/tipos'
import { BadRequest } from '../erros/erros-http'
import { ambiente } from '../../config/ambiente'

export const AVISO_TREINAMENTO = 'AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL'

// Links prontos dos arquivos gerados (o ERP nao precisa montar URL na mao).
export interface LinksArquivos {
  visualizar: string
  pdf: string
  xml: string
  evento?: string
}

export interface RespostaEmissao {
  sucesso: boolean
  cstat: string
  mensagem: string
  documentoId?: string
  chaveAcesso?: string
  protocolo?: string
  xml?: string
  pdfBase64?: string
  dados?: Record<string, unknown>
  arquivos?: LinksArquivos
  aviso: string
}

export interface RespostaCancelamento {
  sucesso: boolean
  cstat: string
  mensagem: string
  protocolo?: string
  arquivos?: LinksArquivos
  aviso: string
}

// Monta as URLs de download/preview do documento. Ficam absolutas quando
// URL_PUBLICA esta configurada; caso contrario, saem relativas.
export function montarLinksArquivos(chave?: string | null, temEvento = false): LinksArquivos | undefined {
  if (!chave) return undefined
  const base = `${ambiente.URL_PUBLICA}/documentos/${encodeURIComponent(chave)}`
  return {
    visualizar: `${base}/visualizar`,
    pdf: `${base}/pdf`,
    xml: `${base}/xml`,
    ...(temEvento ? { evento: `${base}/evento` } : {}),
  }
}

// Monta uma resposta de rejeicao a partir de um codigo do catalogo.
export function rejeicao(codigo: Codigo): RespostaEmissao {
  return { sucesso: false, cstat: codigo.cstat, mensagem: codigo.mensagem, aviso: AVISO_TREINAMENTO }
}

// Rejeicao para o fluxo de cancelamento.
export function rejeicaoCancelamento(codigo: Codigo): RespostaCancelamento {
  return { sucesso: false, cstat: codigo.cstat, mensagem: codigo.mensagem, aviso: AVISO_TREINAMENTO }
}

// Resolve o campo _simular: se veio um codigo, devolve o Codigo do catalogo.
// Lanca BadRequest (400) se o codigo pedido nao existir no catalogo do documento.
export function resolverSimulacao(catalogo: Catalogo, simular?: string | number | null): Codigo | null {
  if (simular === undefined || simular === null || simular === '') return null
  // hasOwn: evita que "constructor" etc. resolva para algo do prototipo.
  const codigo = Object.hasOwn(catalogo, String(simular)) ? catalogo[String(simular)] : undefined
  if (!codigo) {
    throw new BadRequest(`Codigo _simular '${simular}' nao existe no catalogo deste documento`)
  }
  return codigo
}

// Outros codigos de sucesso que cada operacao aceita via _simular, alem do padrao.
const SUCESSOS_EQUIVALENTES: Record<string, string[]> = {
  '100': ['150'], // autorizado / autorizado fora de prazo
  '135': ['134', '136'], // evento vinculado / com alerta / nao vinculado
  '101': ['135', '136', '151', '155'], // cancelado / evento registrado / fora de prazo
}

// Impede forcar o sucesso de OUTRA operacao (ex.: emitir com "Cancelamento homologado").
export function conferirSucessoSimulado(simulado: Codigo | null, codigoPadrao: string): void {
  if (!simulado?.sucesso || simulado.cstat === codigoPadrao) return
  if (SUCESSOS_EQUIVALENTES[codigoPadrao]?.includes(simulado.cstat)) return
  throw new BadRequest(`Codigo _simular '${simulado.cstat}' (${simulado.mensagem}) nao se aplica a esta operacao`)
}

interface OpcoesEmissao {
  catalogo: Catalogo
  simular?: string | number | null
  // Validacoes reais do documento: retorna o Codigo de rejeicao ou null se ok.
  // Pode ser sincrona ou assincrona (ex.: quando precisa consultar o banco).
  validar: () => Codigo | null | Promise<Codigo | null>
  // Codigo de sucesso padrao do documento (ex.: '100', 'A000', 'CIOT-000').
  codigoSucessoPadrao: string
  // Persiste o documento como AUTORIZADO e devolve os campos extras da resposta.
  persistir: (cstat: string, codigo: Codigo) => Promise<Partial<RespostaEmissao>>
}

// Orquestra a emissao: aplica _simular, roda validacoes, persiste e responde.
export async function processarEmissao(opcoes: OpcoesEmissao): Promise<RespostaEmissao> {
  const simulado = resolverSimulacao(opcoes.catalogo, opcoes.simular)
  conferirSucessoSimulado(simulado, opcoes.codigoSucessoPadrao)

  // Se o usuario forcou uma rejeicao via _simular, devolve na hora.
  if (simulado && !simulado.sucesso) {
    return rejeicao(simulado)
  }

  // Sem forcar sucesso -> roda as validacoes reais do documento.
  if (!simulado) {
    const reprovado = await opcoes.validar()
    if (reprovado) return rejeicao(reprovado)
  }

  // Passou (ou sucesso foi forcado): persiste e monta a resposta.
  const cstat = simulado?.cstat ?? opcoes.codigoSucessoPadrao
  const codigo = opcoes.catalogo[cstat]
  const extra = await opcoes.persistir(cstat, codigo)

  return {
    sucesso: true,
    cstat,
    mensagem: codigo.mensagem,
    aviso: AVISO_TREINAMENTO,
    ...extra,
    arquivos: montarLinksArquivos(extra.chaveAcesso),
  }
}
