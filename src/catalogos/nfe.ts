// ─────────────────────────────────────────────
// Catalogo de cStat da NF-e (modelo 55) - AMBIENTE DE TREINAMENTO
//
// 1) Tabela oficial completa (MOC 7.0 + NT 2025.002) em ./nfe-moc7.ts.
//    Ela PREVALECE: varios codigos antigos deste arquivo tinham significado
//    errado. Ex.: 220 e "destinatario igual ao emitente", nao "prazo de
//    cancelamento" (que e o 501).
// 2) Abaixo: codigos que nao estao naquela tabela.
//    - 155: MOC 7.0 Visao Geral, item 5.9.4
//      https://www.confaz.fazenda.gov.br/legislacao/arquivo-manuais/moc7-visao-geral.pdf
//    - 202, 216, 420, 491, 493: textos oficiais replicados em
//      https://github.com/nfephp-org/sped-nfe (storage/cstat.json)
//    - 459, 460, 821 a 826: NT 2021.001 v1.01 (Comprovante de Entrega da NF-e)
//      https://dfe-portal.svrs.rs.gov.br/NFE/Documentos
//    - 921: MOC atualizado, evento 110112, regra 5P31-44
//      https://moc.sped.fazenda.pr.gov.br/RecepcaoEventoCancelamento.html
// NAO foram inventados codigos.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'
import { CSTAT_NFE_MOC7 } from './nfe-moc7'

const COMPLEMENTO_NFE: Record<string, string> = {
  '155': 'Cancelamento homologado fora de prazo',
  '202': 'Rejeição: Falha no reconhecimento da autoria ou integridade do arquivo digital',
  '216': 'Rejeição: Chave de Acesso difere da cadastrada',
  '420': 'Rejeição: Cancelamento para NF-e já cancelada',
  '459': 'Rejeição: Cancelamento de Evento inexistente',
  '460': 'Rejeição: Protocolo do Evento difere do cadastrado',
  '491': 'Rejeição: O tpEvento informado inválido',
  '493': 'Rejeição: Evento não atende o Schema XML específico',
  '821': 'Rejeição: Data-Hora de Entrega superior a data de emissão do evento',
  '822': 'Rejeição: Data-Hora do Hash do Comprovante de Entrega superior a data de emissão do evento',
  '823': 'Rejeição: Data-Hora de Entrega inferior a data de emissão da NF-e',
  '824': 'Rejeição: Data-Hora do Hash do Comprovante de Entrega inferior a data de emissão da NF-e',
  '825': 'Rejeição: Não permitido mais de um Evento deste tipo para a NF-e',
  '921': 'Rejeição: Tipo de emissão da NF-e substituta deve ser de contingência',
  '826': 'Rejeição: Pedido de Cancelamento para NF-e com evento de registro de Entrega',
}

// A tabela oficial vem por ultimo: em caso de conflito, ela vence.
export const CATALOGO_NFE = montarCatalogo({ ...COMPLEMENTO_NFE, ...CSTAT_NFE_MOC7 })

// Codigos-chave usados no fluxo de emissao/cancelamento da NF-e.
export const CODIGOS_NFE = {
  AUTORIZADO: '100',
  CANCELAMENTO_HOMOLOGADO: '101',
  CHAVE_DV_INVALIDO: '236',
  // Justificativa (xJust, 15 a 255 caracteres) ausente ou fora do tamanho -> falha no schema do evento.
  JUSTIFICATIVA_OBRIGATORIA: '493',
  CHAVE_INEXISTENTE: '494',
  PRAZO_CANCELAMENTO_EXCEDIDO: '501',
  // Segundo cancelamento da mesma nota: o evento 110111 ja existe para a chave.
  JA_CANCELADA: '573',
  CHAVE_MODELO_INVALIDO: '618',
  COM_CTE_OU_MDFE: '690',
  COM_COMPROVANTE_ENTREGA: '826',
  EVENTO_REGISTRADO: '135',
  EVENTO_FORA_DO_SCHEMA: '493',
  SERVICO_EM_OPERACAO: '107',
} as const
