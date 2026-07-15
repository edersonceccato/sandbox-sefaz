// ─────────────────────────────────────────────
// Catalogo de cStat do MDF-e (modelo 58) - AMBIENTE DE TREINAMENTO
// Fonte: tabela de cStat do MDF-e (familia SEFAZ). Codigo especifico
// confirmado em fonte publica:
//   - 132: "Encerramento de MDF-e homologado"
// NAO foram inventados codigos.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'

const MAPA_MDFE: Record<string, string> = {
  '100': 'Autorizado o uso do MDF-e',
  '101': 'Cancelamento de MDF-e homologado',
  '103': 'Lote recebido com sucesso',
  '104': 'Lote processado',
  '105': 'Lote em processamento',
  '107': 'Servico em Operacao',
  '108': 'Servico Paralisado Momentaneamente (curto prazo)',
  '109': 'Servico Paralisado sem Previsao',
  '110': 'Uso Denegado',
  '112': 'Encerramento de MDF-e homologado fora de prazo',
  '132': 'Encerramento de MDF-e homologado',
  '134': 'Evento registrado com alerta para a situacao do MDF-e',
  '135': 'Evento registrado e vinculado ao MDF-e',
  '136': 'Evento registrado, mas nao vinculado ao MDF-e',
  '150': 'Autorizado o uso do MDF-e, autorizacao fora de prazo',
  '203': 'Rejeicao: Emissor nao habilitado para emissao do MDF-e',
  '204': 'Rejeicao: Duplicidade de MDF-e',
  '207': 'Rejeicao: CNPJ do emitente invalido',
  '209': 'Rejeicao: IE do emitente invalida',
  '215': 'Rejeicao: Falha no schema XML',
  '217': 'Rejeicao: MDF-e nao consta na base de dados da SEFAZ',
  '218': 'Rejeicao: MDF-e ja esta cancelado na base de dados da SEFAZ',
  '220': 'Rejeicao: Prazo de cancelamento superior ao previsto na Legislacao',
  '226': 'Rejeicao: Codigo da UF do Emitente diverge da UF autorizadora',
  '228': 'Rejeicao: Data de Emissao muito atrasada',
  '236': 'Rejeicao: Chave de Acesso com digito verificador invalido',
  '243': 'Rejeicao: XML Mal Formado',
  '252': 'Rejeicao: Ambiente informado diverge do Ambiente de recebimento',
  '297': 'Rejeicao: Assinatura difere do calculado',
  '301': 'Uso Denegado: Irregularidade fiscal do emitente',
  '396': 'Rejeicao: MDF-e deve conter ao menos um documento (CT-e/NF-e) vinculado',
  '410': 'Rejeicao: UF informada no campo cUF nao e atendida pelo Web Service',
  '420': 'Rejeicao: Cancelamento para MDF-e ja cancelado',
  '421': 'Rejeicao: MDF-e ja encerrado, operacao nao permitida',
  '450': 'Rejeicao: Modelo do MDF-e diferente de 58',
  '489': 'Rejeicao: CNPJ informado invalido (DV ou zeros)',
  '494': 'Rejeicao: Chave de Acesso inexistente',
  '501': 'Rejeicao: Pedido de Cancelamento intempestivo',
  '539': 'Rejeicao: MDF-e ja possui evento de Encerramento',
  '595': 'Rejeicao: Obrigatoria a informacao da justificativa do evento',
  '598': 'Rejeicao: MDF-e emitido em ambiente de homologacao',
  '999': 'Rejeicao: Erro nao catalogado',
}

export const CATALOGO_MDFE = montarCatalogo(MAPA_MDFE)

// Codigos-chave usados nas regras de negocio do MDF-e.
export const CODIGOS_MDFE = {
  AUTORIZADO: '100',
  CANCELAMENTO_HOMOLOGADO: '101',
  ENCERRAMENTO_HOMOLOGADO: '132',
  CNPJ_EMITENTE_INVALIDO: '207',
  NAO_CONSTA: '217',
  JA_CANCELADO: '218',
  PRAZO_CANCELAMENTO_EXCEDIDO: '220',
  SEM_DOCUMENTO_VINCULADO: '396',
  JA_ENCERRADO: '421',
  JA_POSSUI_ENCERRAMENTO: '539',
  CANCELAMENTO_INTEMPESTIVO: '501',
  JUSTIFICATIVA_OBRIGATORIA: '595',
} as const
