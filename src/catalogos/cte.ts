// ─────────────────────────────────────────────
// Catalogo de cStat do CT-e (modelo 57) - AMBIENTE DE TREINAMENTO
//
// 1) Rejeicoes de AUTORIZACAO: tabela oficial completa do MOC CT-e 4.00
//    (Anexo I, 393 codigos) em ./cte-moc400.ts. Ela PREVALECE: alguns
//    codigos antigos deste arquivo tinham significado errado (306, 319,
//    320, 321, 489, 490) e foram substituidos pelo texto oficial.
// 2) Abaixo: codigos de status/lote/evento/webservice que nao fazem parte
//    da tabela de validacao da autorizacao (cancelamento, schema, etc.).
//    Texto oficial do MOC CT-e 4.00 - Visao Geral, itens 4.1 (schema),
//    5.1.5 (regras gerais de evento) e 6.2.1 (cancelamento):
//    https://dfe-portal.svrs.rs.gov.br/CTE/Documentos
//    Ex.: no CT-e, justificativa ausente/curta cai em 630 (schema do evento);
//    595 significa "modelo diferente de 57 ou 67".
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
  '205': 'Rejeição: CTe está denegado na base de dados da SEFAZ',
  '215': 'Rejeição: Falha no schema XML',
  '217': 'Rejeição: CTe não consta na base de dados da SEFAZ',
  '219': 'Rejeição: Circulação do CTe verificada',
  '220': 'Rejeição: CTe autorizado há mais de 7 dias (168 horas)',
  '236': 'Rejeição: Chave de Acesso inválida',
  '239': 'Rejeição: Versão informada para o CTe não suportada',
  '243': 'Rejeição: XML Mal-formado',
  '245': 'Rejeicao: CNPJ Emitente nao cadastrado',
  '280': 'Rejeicao: Certificado Transmissor invalido',
  '297': 'Rejeicao: Assinatura difere do calculado',
  '301': 'Uso Denegado: Irregularidade fiscal do emitente',
  '302': 'Uso Denegado: Irregularidade fiscal do remetente',
  '410': 'Rejeição: UF não atendida pelo WebService',
  '420': 'Rejeicao: Cancelamento para CT-e ja cancelado',
  '450': 'Rejeicao: Modelo do CT-e diferente de 57',
  '494': 'Rejeicao: Chave de Acesso inexistente',
  '501': 'Rejeicao: Autorizacao do CT-e de Anulacao deve ocorrer em ate 60 dias da autorizacao do CT-e a ser anulado',
  '502': 'Rejeicao: Erro na Chave de Acesso - Campo Id nao corresponde',
  '523': 'Rejeição: Vedado cancelamento quando existir evento Carta de Correção',
  '528': 'Rejeição: Vedado cancelamento se existir MDF-e autorizado para o CTe',
  '574': 'Rejeição: Vedado o cancelamento de CTe do tipo substituição (tipo=3)',
  '576': 'Rejeição: Vedado o cancelamento se possuir CTe de Substituição associado',
  '595': 'Rejeição: Chave de acesso inválida (modelo diferente de 57 ou 67)',
  '596': 'Rejeicao: Evento apresentado fora do prazo',
  '598': 'Rejeição: Usar somente o namespace padrão do CTe',
  '627': 'Rejeição: CNPJ do autor do evento inválido',
  '628': 'Rejeição: Erro Atributo ID do evento não corresponde a concatenação dos campos (“ID” + tpEvento + chCTe + nSeqEvento)',
  '629': 'Rejeição: O tpEvento informado inválido',
  '630': 'Rejeição: Falha no Schema XML específico para o evento',
  '631': 'Rejeição: Duplicidade de evento',
  '632': 'Rejeição: O autor do evento diverge do emissor do CTe',
  '634': 'Rejeição: A data do evento não pode ser menor que a data de emissão do CTe',
  '635': 'Rejeição: A data do evento não pode ser maior que a data do processamento',
  '637': 'Rejeição: A data do evento não pode ser menor que a data de autorização do CTe',
  '660': 'Rejeição: Vedado o cancelamento se possuir CTe complementar associado',
  '677': 'Rejeição: Órgão de recepção do evento inválido',
  '862': 'Rejeição: Vedado o cancelamento quando houver evento de Comprovante de Entrega associado',
  '999': 'Rejeicao: Erro nao catalogado',
}

// A tabela oficial vem por ultimo: em caso de conflito, ela vence.
export const CATALOGO_CTE = montarCatalogo({ ...STATUS_E_EVENTOS_CTE, ...REJEICOES_CTE_MOC400 })
// Servico paralisado tem efeito de rejeicao no MOC, embora o texto nao comece com "Rejeicao".
for (const cstat of ['108', '109']) CATALOGO_CTE[cstat].sucesso = false

// Codigos-chave usados no fluxo de cancelamento do CT-e.
export const CODIGOS_CTE = {
  AUTORIZADO: '100',
  CANCELAMENTO_HOMOLOGADO: '101',
  NAO_CONSTA: '217',
  JA_CANCELADO: '218',
  PRAZO_CANCELAMENTO_EXCEDIDO: '220',
  // Bloqueio de cancelamento quando existe MDF-e vinculado ainda nao encerrado.
  BLOQUEADO_MDFE_ATIVO: '528',
  // Justificativa (xJust, 15 a 255 caracteres) ausente ou fora do tamanho -> falha no schema do evento.
  JUSTIFICATIVA_OBRIGATORIA: '630',
  CHAVE_INVALIDA: '236',
  SUBSTITUTO_NAO_CANCELA: '574',
  POSSUI_SUBSTITUTO: '576',
  POSSUI_COMPLEMENTAR: '660',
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
