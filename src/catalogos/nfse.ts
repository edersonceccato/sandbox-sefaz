// ─────────────────────────────────────────────
// Catalogo de codigos da NFS-e - AMBIENTE DE TREINAMENTO
//
// As rejeicoes sao as OFICIAIS do Sistema Nacional NFS-e (codigos "E" + 4
// digitos, leiaute 1.02), geradas das planilhas publicadas em gov.br/nfse:
// ver ./nfse-regras.ts (URLs e abas). A API oficial nao devolve um codigo de
// sucesso (ela devolve a propria NFS-e, com cStat 100 dentro do XML), por isso
// "A000"/"A001" continuam existindo como marcadores PROPRIOS DESTE SANDBOX.
// ─────────────────────────────────────────────

import { Catalogo } from './tipos'
import { REJEICOES_NFSE_DPS, REJEICOES_NFSE_EVENTO } from './nfse-regras'

// Os textos oficiais nao comecam com "Rejeicao:", entao o flag de sucesso nao
// pode ser deduzido da mensagem (como faz o montarCatalogo dos outros documentos).
function montar(sucessos: Record<string, string>, rejeicoes: Record<string, string>): Catalogo {
  const catalogo: Catalogo = {}
  for (const [cstat, mensagem] of Object.entries(sucessos)) catalogo[cstat] = { cstat, mensagem, sucesso: true }
  for (const [cstat, mensagem] of Object.entries(rejeicoes)) catalogo[cstat] = { cstat, mensagem, sucesso: false }
  return catalogo
}

const SUCESSOS = {
  A000: 'NFS-e gerada com sucesso',
  A001: 'Cancelamento de NFS-e homologado',
}

// Catalogo da emissao (e o listado em GET /catalogos/nfse). Quando o mesmo
// codigo existe nos dois anexos com textos diferentes, vale o da DPS.
export const CATALOGO_NFSE = montar(SUCESSOS, { ...REJEICOES_NFSE_EVENTO, ...REJEICOES_NFSE_DPS })

// Catalogo do pedido de registro de evento: vale o texto do Anexo II.
export const CATALOGO_NFSE_EVENTO = montar(SUCESSOS, {
  ...REJEICOES_NFSE_DPS,
  ...REJEICOES_NFSE_EVENTO,
  // Unico evento que o sandbox registra: o proprio cancelamento.
  E0840: REJEICOES_NFSE_EVENTO.E0840.replace('<nome_evento_vinculado_a_NFS-e>', 'Cancelamento de NFS-e'),
})

// Codigos-chave usados no cancelamento e na emissao.
export const CODIGOS_NFSE = {
  GERADA: 'A000',
  CANCELAMENTO_HOMOLOGADO: 'A001',
  SCHEMA_INVALIDO: 'E1235',
  JA_CANCELADA: 'E0840',
  PRAZO_CANCELAMENTO_EXCEDIDO: 'E0822',
  NAO_ENCONTRADA: 'E1831',
} as const
