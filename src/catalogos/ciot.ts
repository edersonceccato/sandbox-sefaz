// ─────────────────────────────────────────────
// Catalogo de codigos do CIOT - AMBIENTE DE TREINAMENTO
// (Codigo Identificador da Operacao de Transporte - regulado pela ANTT)
//
// CODIGOS: a ANTT publica uma tabela oficial de codigos de retorno no DCS
// (Documento de Contrato de Servico do web service PEF, v1.2 de 18/05/2026):
//   https://www.gov.br/antt/pt-br/assuntos/cargas/ciot-para-todos-1/dcs_pef_v1-2.pdf
// O sandbox usa duas faixas:
//   - CIOT-000 a CIOT-110: codigos PROPRIOS deste sandbox. Equivalentes na
//     ANTT: 000=110, 100/101=205, 102=291, 103/104/105=229, 106=220,
//     107=221, 108=222, 109=251.
//   - CIOT-2xx/3xx: prefixo do sandbox + codigo OFICIAL da ANTT, com o texto
//     do DCS (ex.: CIOT-208 = codigo 208, regra B6).
//
// REGRAS:
//   - CIOT obrigatorio em todo transporte remunerado (Res. ANTT 6.078/2026;
//     Res. ANTT 6.090/2026 e Lei 15.485/2026, desde 18/09/2026).
//   - Frete de carga lotacao abaixo do PISO MINIMO bloqueia a geracao
//     (Portaria SUROC 6/2026, art. 15, redacao da Portaria SUROC 16/2026).
//   - Cancelamento ate 24h ANTES do inicio (Portaria SUROC 6/2026, art. 18 II
//     e art. 20 III). ATENCAO: a regra B35 do DCS fala em ate 24h APOS o
//     inicio; aqui vale a Portaria, que e a norma.
//   - Encerramento em ate 5 dias do termino previsto; depois disso o CIOT e
//     encerrado automaticamente (arts. 18 I e 20 II).
//   - Retificacao so da carga fracionada, ate o encerramento (art. 20 I; DCS
//     servico 05 e regra B121). A lotacao nao pode ser retificada.
//   - Termino em ate 90 dias do inicio (art. 14; DCS regra B21).
//   https://anttlegis.antt.gov.br/action/ActionDatalegis.php?acao=abrirTextoAto&tipo=POR&numeroAto=00000006&seqAto=000&valorAno=2026&orgao=SUROC/ANTT/MT&cod_modulo=623&cod_menu=9230
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'

const MAPA_CIOT: Record<string, string> = {
  'CIOT-000': 'Operacao de transporte registrada com sucesso, CIOT gerado',
  'CIOT-001': 'Cancelamento de CIOT efetuado com sucesso',
  'CIOT-002': 'Encerramento da operacao de transporte efetuado',
  'CIOT-003': 'Retificacao da operacao de transporte efetuada',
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
  // Codigos oficiais da ANTT (DCS PEF v1.2) - ver cabecalho.
  'CIOT-204': 'Rejeicao: Nao e permitido o tipo de pagamento informado para transportador TAC ou equiparado', // B100
  'CIOT-205': 'Rejeicao: O campo Placa e invalido', // B4
  'CIOT-208': 'Rejeicao: A data de inicio da viagem nao pode ser inferior a data atual', // B6
  'CIOT-226': 'Rejeicao: Peso da carga deve ser maior que 0 e menor 9999999.99', // B18
  'CIOT-229': 'Rejeicao: O campo MotivoCancelamento e obrigatorio', // B1
  'CIOT-234': 'Rejeicao: O intervalo entre a data de inicio e a data de fim da viagem nao pode ser superior a 90 dias', // B21
  'CIOT-239': 'Rejeicao: O campo PesoCarga e obrigatorio no servico de encerramento para operacoes do tipo carga lotacao', // B65
  'CIOT-263': 'Rejeicao: Nao e possivel encerrar uma operacao de transporte antes da data de inicio cadastrada', // B46
  'CIOT-270': 'Rejeicao: A data prevista para termino da viagem deve ser maior ou igual a data de inicio da viagem', // B13
  'CIOT-271': 'Rejeicao: A data de inicio da viagem excede o limite maximo de 30 dias em relacao a data atual', // B22
  'CIOT-274': 'Rejeicao: Nao e permitido informar o campo PesoCarga no servico de encerramento para operacoes do tipo carga fracionada', // B57
  'CIOT-319': 'Rejeicao: O valor do frete deve ser informado', // B120
  'CIOT-320': 'Rejeicao: Nao e permitido realizar retificacao para operacoes do tipo carga lotacao', // B121
}

export const CATALOGO_CIOT = montarCatalogo(MAPA_CIOT)

// Formas que a ANTT classifica como TipoPagamento 5 (Outros), vedadas quando
// o contratado e TAC (DCS, campo 16.1 e regra B100).
export const FORMAS_PAGAMENTO_OUTROS = ['ESPECIE', 'DINHEIRO', 'CHEQUE', 'CARTA FRETE', 'OUTROS']

// Codigos-chave usados nas regras de negocio do CIOT.
export const CODIGOS_CIOT = {
  GERADO: 'CIOT-000',
  CANCELAMENTO_EFETUADO: 'CIOT-001',
  ENCERRAMENTO_EFETUADO: 'CIOT-002',
  RETIFICACAO_EFETUADA: 'CIOT-003',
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
  PAGAMENTO_NAO_PERMITIDO_TAC: 'CIOT-204',
  PLACA_INVALIDA: 'CIOT-205',
  INICIO_ANTERIOR_HOJE: 'CIOT-208',
  PESO_INVALIDO: 'CIOT-226',
  MOTIVO_OBRIGATORIO: 'CIOT-229',
  INTERVALO_ALEM_90_DIAS: 'CIOT-234',
  PESO_OBRIGATORIO_LOTACAO: 'CIOT-239',
  ENCERRAMENTO_ANTES_DO_INICIO: 'CIOT-263',
  FIM_ANTES_DO_INICIO: 'CIOT-270',
  INICIO_ALEM_30_DIAS: 'CIOT-271',
  PESO_VEDADO_FRACIONADA: 'CIOT-274',
  FRETE_NAO_INFORMADO: 'CIOT-319',
  RETIFICACAO_VEDADA_LOTACAO: 'CIOT-320',
} as const
