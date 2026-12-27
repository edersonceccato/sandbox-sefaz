// ─────────────────────────────────────────────
// Catalogo de codigos do Vale-Pedagio Obrigatorio - AMBIENTE DE TREINAMENTO
//
// Os codigos "VP-xxx" sao PROPRIOS deste sandbox: nao encontramos tabela
// oficial de codigos do Vale-Pedagio. As REGRAS sao reais:
//   Lei nº 10.209/2001 e Resolucao ANTT nº 6.024/2023 (art. 4º §2º, art. 7º I
//   e art. 23) - https://www.legisweb.com.br/legislacao/?id=448214
//   FAQ da ANTT - https://www.gov.br/antt/pt-br/assuntos/cargas/vale-pedagio-obrigatorio/perguntas-frequentes-vpo
//
//   - Vale-Pedagio obrigatorio no transporte rodoviario de carga.
//   - Responsabilidade do embarcador/contratante (pagamento antecipado).
//   - Deve ser fornecido ao transportador ATE O MOMENTO DO EMBARQUE.
//   - NAO e permitida a antecipacao em ESPECIE. Cupom e cartao acabaram em
//     31/12/2024 (FAQ, pergunta 12): os modelos habilitados sao TAG e
//     OCR/leitura de placa, os mesmos 01 e 04 do tpValePed do MDF-e (NT 2025.001).
//   https://www.gov.br/antt/pt-br/assuntos/cargas/vale-pedagio-obrigatorio/fornecedores-de-vpo-habilitadas
//   - Multa por descumprimento: R$ 3.000,00 por veiculo e por viagem.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'

const MAPA_VP: Record<string, string> = {
  'VP-000': 'Vale-Pedagio Obrigatorio emitido com sucesso',
  'VP-001': 'Cancelamento de Vale-Pedagio efetuado com sucesso',
  'VP-100': 'Rejeicao: CNPJ do contratante/embarcador invalido',
  'VP-101': 'Rejeicao: CPF/CNPJ do transportador invalido',
  'VP-102': 'Rejeicao: Vale-Pedagio deve ser fornecido ate o momento do embarque',
  'VP-103': 'Rejeicao: Antecipacao em especie, cartao ou cupom nao permitida, utilize modelo habilitado pela ANTT (TAG ou leitura de placa)',
  'VP-104': 'Rejeicao: Categoria/numero de eixos do veiculo nao informada',
  'VP-105': 'Rejeicao: Rota (origem/destino) nao informada',
  'VP-106': 'Rejeicao: Valor do Vale-Pedagio invalido ou incompativel com a rota',
  'VP-107': 'Rejeicao: Vale-Pedagio nao encontrado',
  'VP-108': 'Rejeicao: Vale-Pedagio ja cancelado',
}

export const CATALOGO_VP = montarCatalogo(MAPA_VP)

// Unicos modelos de fornecimento aceitos hoje (comparados sem acento/pontuacao).
export const MODELOS_HABILITADOS = ['TAG', 'OCR', 'PLACA', 'LEITURA DE PLACA']

// Codigos-chave usados nas regras de negocio do Vale-Pedagio.
export const CODIGOS_VP = {
  EMITIDO: 'VP-000',
  CANCELAMENTO_EFETUADO: 'VP-001',
  CONTRATANTE_INVALIDO: 'VP-100',
  TRANSPORTADOR_INVALIDO: 'VP-101',
  APOS_EMBARQUE: 'VP-102',
  MODELO_NAO_HABILITADO: 'VP-103',
  VEICULO_NAO_INFORMADO: 'VP-104',
  ROTA_NAO_INFORMADA: 'VP-105',
  VALOR_INVALIDO: 'VP-106',
  NAO_ENCONTRADO: 'VP-107',
  JA_CANCELADO: 'VP-108',
} as const
