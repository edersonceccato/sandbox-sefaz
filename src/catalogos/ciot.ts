// ─────────────────────────────────────────────
// Catalogo de codigos do CIOT - AMBIENTE DE TREINAMENTO
// (Codigo Identificador da Operacao de Transporte - regulado pela ANTT)
//
// FONTE / APROXIMACAO: a ANTT nao publica uma tabela numerica de codigos
// de status como a SEFAZ (cStat). As integradoras habilitadas retornam
// mensagens proprias. Os codigos "CIOT-xxx" abaixo sao marcadores DESTE
// SANDBOX, mas as REGRAS que eles representam sao reais (Resolucao ANTT
// nº 6.078 / Portaria SUROC nº 16/2026):
//   - CIOT obrigatorio para toda operacao de transporte remunerado de carga.
//   - Frete abaixo do PISO MINIMO bloqueia a geracao do CIOT.
//   - Cancelamento permitido ate 24h ANTES do inicio do transporte.
//   - Encerramento em ate 5 dias apos o fim do servico (senao encerra auto).
//   - Campos obrigatorios: contratante, contratado, veiculo(s), carga,
//     origem, destino, valor do frete e forma de pagamento.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'

const MAPA_CIOT: Record<string, string> = {
  'CIOT-000': 'Operacao de transporte registrada com sucesso, CIOT gerado',
  'CIOT-001': 'Cancelamento de CIOT efetuado com sucesso',
  'CIOT-002': 'Encerramento da operacao de transporte efetuado',
  'CIOT-100': 'Rejeicao: CNPJ/CPF do contratante invalido',
  'CIOT-101': 'Rejeicao: CPF/CNPJ do contratado (transportador) invalido',
  'CIOT-102': 'Rejeicao: Valor do frete abaixo do piso minimo da ANTT, geracao do CIOT bloqueada',
  'CIOT-103': 'Rejeicao: Dados do veiculo nao informados',
  'CIOT-104': 'Rejeicao: Origem e/ou destino da operacao nao informados',
  'CIOT-105': 'Rejeicao: Forma de pagamento do frete nao informada',
  'CIOT-106': 'Rejeicao: CIOT nao encontrado',
  'CIOT-107': 'Rejeicao: Cancelamento permitido apenas ate 24h antes do inicio do transporte',
  'CIOT-108': 'Rejeicao: CIOT ja cancelado',
  'CIOT-109': 'Rejeicao: CIOT ja encerrado',
  'CIOT-110': 'Rejeicao: Informacoes da carga (origem, destino, peso) incompletas',
}

export const CATALOGO_CIOT = montarCatalogo(MAPA_CIOT)

// Codigos-chave usados nas regras de negocio do CIOT.
export const CODIGOS_CIOT = {
  GERADO: 'CIOT-000',
  CANCELAMENTO_EFETUADO: 'CIOT-001',
  ENCERRAMENTO_EFETUADO: 'CIOT-002',
  CONTRATANTE_INVALIDO: 'CIOT-100',
  CONTRATADO_INVALIDO: 'CIOT-101',
  FRETE_ABAIXO_PISO: 'CIOT-102',
  VEICULO_NAO_INFORMADO: 'CIOT-103',
  ROTA_NAO_INFORMADA: 'CIOT-104',
  PAGAMENTO_NAO_INFORMADO: 'CIOT-105',
  NAO_ENCONTRADO: 'CIOT-106',
  PRAZO_CANCELAMENTO_EXCEDIDO: 'CIOT-107',
  JA_CANCELADO: 'CIOT-108',
  JA_ENCERRADO: 'CIOT-109',
} as const
