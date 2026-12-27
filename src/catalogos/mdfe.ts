// ─────────────────────────────────────────────
// Catalogo de cStat do MDF-e (modelo 58) - AMBIENTE DE TREINAMENTO
//
// 1) Rejeicoes: tabela oficial completa (MOC 3.00b + NTs) em ./mdfe-moc300.ts.
// 2) Abaixo: situacoes de sucesso do MDF-e e dos eventos, citadas no MOC 3.00b
//    Visao Geral (itens 4.3.6, 4.4.6, 4.5.6, 5.1.7, 6.1.2 e 6.2.2).
//
// Sairam do catalogo antigo codigos que nao existem no MOC do MDF-e (110, 150,
// 396, 410, 420, 421, 450, 489, 494, 501, 595, 999...) ou que tinham outro
// significado: 112, 301, 539 (= duplicidade com diferenca na chave) e 598.
// NAO foram inventados codigos.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'
import { REJEICOES_MDFE_MOC300 } from './mdfe-moc300'

const SITUACOES_MDFE: Record<string, string> = {
  '100': 'Autorizado o uso do MDF-e',
  '101': 'Cancelamento de MDF-e homologado',
  '107': 'Serviço em Operação',
  '111': 'MDFe não encerrados localizados',
  '112': 'MDFe não encerrados não localizados',
  '132': 'Encerramento de MDF-e homologado',
  '134': 'Evento registrado com alerta para a situacao do MDF-e',
  '135': 'Evento registrado e vinculado ao MDF-e',
  '136': 'Evento registrado, mas nao vinculado ao MDF-e',
}

export const CATALOGO_MDFE = montarCatalogo({ ...SITUACOES_MDFE, ...REJEICOES_MDFE_MOC300 })

// Codigos-chave usados nos fluxos do MDF-e e dos eventos.
export const CODIGOS_MDFE = {
  AUTORIZADO: '100',
  CANCELAMENTO_HOMOLOGADO: '101',
  SERVICO_EM_OPERACAO: '107',
  NAO_ENCERRADOS_LOCALIZADOS: '111',
  NAO_ENCERRADOS_NAO_LOCALIZADOS: '112',
  ENCERRAMENTO_HOMOLOGADO: '132',
  EVENTO_VINCULADO: '135',
  NAO_CONSTA: '217',
  JA_CANCELADO: '218',
  PRAZO_CANCELAMENTO_EXCEDIDO: '220',
  CHAVE_INVALIDA: '236',
  JA_ENCERRADO: '609',
  // Justificativa fora de 15 a 255 caracteres (TJust) falha no schema do evento.
  FALHA_SCHEMA_EVENTO: '630',
  // Segundo evento do mesmo tipo (mesmo nSeqEvento) para a mesma chave.
  DUPLICIDADE_EVENTO: '631',
} as const
