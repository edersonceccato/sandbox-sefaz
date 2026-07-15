// ─────────────────────────────────────────────
// Catalogo de codigos do Vale-Pedagio Obrigatorio - AMBIENTE DE TREINAMENTO
//
// FONTE / APROXIMACAO: assim como o CIOT, o Vale-Pedagio nao tem tabela
// numerica oficial de status. Os codigos "VP-xxx" sao marcadores DESTE
// SANDBOX; as REGRAS sao reais (Lei nº 10.209/2001 e regulamentacao ANTT):
//   - Vale-Pedagio obrigatorio no transporte rodoviario de carga.
//   - Responsabilidade do embarcador/contratante (pagamento antecipado).
//   - Deve ser fornecido ao transportador ATE O MOMENTO DO EMBARQUE.
//   - NAO e permitida a antecipacao do valor em ESPECIE (apenas modelos
//     habilitados pela ANTT).
//   - Multa por descumprimento: R$ 3.000,00 por veiculo e por viagem.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'

const MAPA_VP: Record<string, string> = {
  'VP-000': 'Vale-Pedagio Obrigatorio emitido com sucesso',
  'VP-001': 'Cancelamento de Vale-Pedagio efetuado com sucesso',
  'VP-100': 'Rejeicao: CNPJ do contratante/embarcador invalido',
  'VP-101': 'Rejeicao: CPF/CNPJ do transportador invalido',
  'VP-102': 'Rejeicao: Vale-Pedagio deve ser fornecido ate o momento do embarque',
  'VP-103': 'Rejeicao: Antecipacao em especie nao permitida, utilize modelo habilitado pela ANTT',
  'VP-104': 'Rejeicao: Categoria/numero de eixos do veiculo nao informada',
  'VP-105': 'Rejeicao: Rota (origem/destino) nao informada',
  'VP-106': 'Rejeicao: Valor do Vale-Pedagio invalido ou incompativel com a rota',
  'VP-107': 'Rejeicao: Vale-Pedagio nao encontrado',
  'VP-108': 'Rejeicao: Vale-Pedagio ja cancelado',
}

export const CATALOGO_VP = montarCatalogo(MAPA_VP)

// Formas de pagamento NAO aceitas (regra: nada em especie).
export const FORMAS_PAGAMENTO_PROIBIDAS = ['ESPECIE', 'DINHEIRO']

// Codigos-chave usados nas regras de negocio do Vale-Pedagio.
export const CODIGOS_VP = {
  EMITIDO: 'VP-000',
  CANCELAMENTO_EFETUADO: 'VP-001',
  CONTRATANTE_INVALIDO: 'VP-100',
  TRANSPORTADOR_INVALIDO: 'VP-101',
  APOS_EMBARQUE: 'VP-102',
  ESPECIE_NAO_PERMITIDA: 'VP-103',
  VEICULO_NAO_INFORMADO: 'VP-104',
  ROTA_NAO_INFORMADA: 'VP-105',
  VALOR_INVALIDO: 'VP-106',
  NAO_ENCONTRADO: 'VP-107',
  JA_CANCELADO: 'VP-108',
} as const
