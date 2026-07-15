// ─────────────────────────────────────────────
// Catalogo de cStat do CT-e (modelo 57) - AMBIENTE DE TREINAMENTO
// Fonte: tabela de cStat do CT-e (mesma familia da SEFAZ replicada
// por bibliotecas open-source do setor, ex.: nfephp-org). Codigos
// especificos confirmados em fontes publicas:
//   - 528: "Vedado o cancelamento, existe MDF-e Autorizado para o CT-e"
//   - 501: prazo de autorizacao do CT-e de Anulacao (60 dias)
//   - 220: prazo de cancelamento superior ao previsto (CT-e = 168h/7 dias)
// NAO foram inventados codigos.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'

const MAPA_CTE: Record<string, string> = {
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
  '203': 'Rejeicao: Emissor nao habilitado para emissao do CT-e',
  '204': 'Rejeicao: Duplicidade de CT-e',
  '206': 'Rejeicao: CT-e ja esta inutilizado na Base de dados da SEFAZ',
  '207': 'Rejeicao: CNPJ do emitente invalido',
  '209': 'Rejeicao: IE do emitente invalida',
  '211': 'Rejeicao: IE do tomador invalida',
  '215': 'Rejeicao: Falha no schema XML',
  '217': 'Rejeicao: CT-e nao consta na base de dados da SEFAZ',
  '218': 'Rejeicao: CT-e ja esta cancelado na base de dados da SEFAZ',
  '220': 'Rejeicao: Prazo de cancelamento superior ao previsto na Legislacao',
  '226': 'Rejeicao: Codigo da UF do Emitente diverge da UF autorizadora',
  '228': 'Rejeicao: Data de Emissao muito atrasada',
  '236': 'Rejeicao: Chave de Acesso com digito verificador invalido',
  '239': 'Rejeicao: Cabecalho - Versao do arquivo XML nao suportada',
  '243': 'Rejeicao: XML Mal Formado',
  '245': 'Rejeicao: CNPJ Emitente nao cadastrado',
  '252': 'Rejeicao: Ambiente informado diverge do Ambiente de recebimento',
  '280': 'Rejeicao: Certificado Transmissor invalido',
  '297': 'Rejeicao: Assinatura difere do calculado',
  '301': 'Uso Denegado: Irregularidade fiscal do emitente',
  '302': 'Uso Denegado: Irregularidade fiscal do remetente',
  '306': 'Rejeicao: O tomador do servico deve ser um dos participantes do transporte',
  '319': 'Rejeicao: CT-e de Substituicao referencia um CT-e inexistente',
  '320': 'Rejeicao: CT-e de Complemento de Valores referencia um CT-e inexistente',
  '321': 'Rejeicao: CT-e de Anulacao referencia um CT-e inexistente',
  '410': 'Rejeicao: UF informada no campo cUF nao e atendida pelo Web Service',
  '420': 'Rejeicao: Cancelamento para CT-e ja cancelado',
  '450': 'Rejeicao: Modelo do CT-e diferente de 57',
  '489': 'Rejeicao: CNPJ informado invalido (DV ou zeros)',
  '490': 'Rejeicao: CPF informado invalido (DV ou zeros)',
  '494': 'Rejeicao: Chave de Acesso inexistente',
  '501': 'Rejeicao: Autorizacao do CT-e de Anulacao deve ocorrer em ate 60 dias da autorizacao do CT-e a ser anulado',
  '502': 'Rejeicao: Erro na Chave de Acesso - Campo Id nao corresponde',
  '528': 'Rejeicao: Vedado o cancelamento, existe MDF-e Autorizado para o CT-e',
  '595': 'Rejeicao: Obrigatoria a informacao da justificativa do evento',
  '596': 'Rejeicao: Evento apresentado fora do prazo',
  '598': 'Rejeicao: CT-e emitido em ambiente de homologacao',
  '999': 'Rejeicao: Erro nao catalogado',
}

export const CATALOGO_CTE = montarCatalogo(MAPA_CTE)

// Codigos-chave usados nas regras de negocio do CT-e.
export const CODIGOS_CTE = {
  AUTORIZADO: '100',
  CANCELAMENTO_HOMOLOGADO: '101',
  CNPJ_EMITENTE_INVALIDO: '207',
  NAO_CONSTA: '217',
  JA_CANCELADO: '218',
  PRAZO_CANCELAMENTO_EXCEDIDO: '220',
  TOMADOR_INVALIDO: '306',
  SUBSTITUTO_SEM_REFERENCIA: '319',
  COMPLEMENTO_SEM_REFERENCIA: '320',
  ANULACAO_SEM_REFERENCIA: '321',
  REFERENCIA_INEXISTENTE: '494',
  // Bloqueio de cancelamento quando existe MDF-e vinculado ainda nao encerrado.
  BLOQUEADO_MDFE_ATIVO: '528',
  JUSTIFICATIVA_OBRIGATORIA: '595',
} as const

// Tipos de CT-e (campo tpCTe).
export const TIPOS_CTE: Record<string, string> = {
  '0': 'Normal',
  '1': 'Complemento de Valores',
  '2': 'Anulacao',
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
