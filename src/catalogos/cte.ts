// ─────────────────────────────────────────────
// Catalogo de cStat do CT-e (modelo 57) - AMBIENTE DE TREINAMENTO
//
// 1) Rejeicoes de AUTORIZACAO: tabela oficial completa do MOC CT-e 4.00
//    (Anexo I, 393 codigos) em ./cte-moc400.ts. Ela PREVALECE: alguns
//    codigos antigos deste arquivo tinham significado errado (306, 319,
//    320, 321, 489, 490) e foram substituidos pelo texto oficial.
// 2) Abaixo: codigos de status/lote/evento/webservice que nao fazem parte
//    da tabela de validacao da autorizacao (cancelamento, schema, etc.).
//    Confirmados em fontes publicas, ex.: 528 "Vedado o cancelamento,
//    existe MDF-e Autorizado para o CT-e"; 220 (prazo de cancelamento).
// NAO foram inventados codigos.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'
import { REJEICOES_CTE_MOC400 } from './cte-moc400'

const STATUS_E_EVENTOS_CTE: Record<string, string> = {
  '100': 'Autorizado o uso do CT-e',
  '101': 'Cancelamento de CT-e homologado',
  '103': 'Lote recebido com sucesso',
  '104': 'Lote processado',
  '105': 'Lote em processamento',
  '107': 'Servico em Operacao',
  '108': 'Servico Paralisado Momentaneamente (curto prazo)',
  '109': 'Servico Paralisado sem Previsao',
  '110': 'Uso Denegado',
  '134': 'Evento registrado com alerta para a situacao do CT-e',
  '135': 'Evento registrado e vinculado ao CT-e',
  '136': 'Evento registrado, mas nao vinculado ao CT-e',
  '150': 'Autorizado o uso do CT-e, autorizacao fora de prazo',
  '151': 'Cancelamento de CT-e homologado fora de prazo',
  '206': 'Rejeicao: CT-e ja esta inutilizado na Base de dados da SEFAZ',
  '215': 'Rejeicao: Falha no schema XML',
  '217': 'Rejeicao: CT-e nao consta na base de dados da SEFAZ',
  '220': 'Rejeicao: Prazo de cancelamento superior ao previsto na Legislacao',
  '236': 'Rejeicao: Chave de Acesso com digito verificador invalido',
  '239': 'Rejeicao: Cabecalho - Versao do arquivo XML nao suportada',
  '243': 'Rejeicao: XML Mal Formado',
  '245': 'Rejeicao: CNPJ Emitente nao cadastrado',
  '280': 'Rejeicao: Certificado Transmissor invalido',
  '297': 'Rejeicao: Assinatura difere do calculado',
  '301': 'Uso Denegado: Irregularidade fiscal do emitente',
  '302': 'Uso Denegado: Irregularidade fiscal do remetente',
  '410': 'Rejeicao: UF informada no campo cUF nao e atendida pelo Web Service',
  '420': 'Rejeicao: Cancelamento para CT-e ja cancelado',
  '450': 'Rejeicao: Modelo do CT-e diferente de 57',
  '494': 'Rejeicao: Chave de Acesso inexistente',
  '501': 'Rejeicao: Autorizacao do CT-e de Anulacao deve ocorrer em ate 60 dias da autorizacao do CT-e a ser anulado',
  '502': 'Rejeicao: Erro na Chave de Acesso - Campo Id nao corresponde',
  '528': 'Rejeicao: Vedado o cancelamento, existe MDF-e Autorizado para o CT-e',
  '595': 'Rejeicao: Obrigatoria a informacao da justificativa do evento',
  '596': 'Rejeicao: Evento apresentado fora do prazo',
  '598': 'Rejeicao: CT-e emitido em ambiente de homologacao',
  '999': 'Rejeicao: Erro nao catalogado',
}

// A tabela oficial vem por ultimo: em caso de conflito, ela vence.
export const CATALOGO_CTE = montarCatalogo({ ...STATUS_E_EVENTOS_CTE, ...REJEICOES_CTE_MOC400 })

// Codigos-chave usados no fluxo de cancelamento do CT-e.
export const CODIGOS_CTE = {
  AUTORIZADO: '100',
  CANCELAMENTO_HOMOLOGADO: '101',
  NAO_CONSTA: '217',
  JA_CANCELADO: '218',
  PRAZO_CANCELAMENTO_EXCEDIDO: '220',
  // Bloqueio de cancelamento quando existe MDF-e vinculado ainda nao encerrado.
  BLOQUEADO_MDFE_ATIVO: '528',
  JUSTIFICATIVA_OBRIGATORIA: '595',
} as const

// Tipos de CT-e (campo tpCTe).
export const TIPOS_CTE: Record<string, string> = {
  '0': 'Normal',
  '1': 'Complemento de Valores',
  '2': 'Anulacao (extinto no leiaute 4.00)',
  '3': 'Substituto',
}

// Tipos de servico do CT-e (campo tpServ / tpServico).
export const TIPOS_SERVICO_CTE: Record<string, string> = {
  '0': 'Normal',
  '1': 'Subcontratacao',
  '2': 'Redespacho',
  '3': 'Redespacho Intermediario',
  '4': 'Servico Vinculado a Multimodal',
}
