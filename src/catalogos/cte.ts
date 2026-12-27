// ─────────────────────────────────────────────
// Catalogo de cStat do CT-e (57, inclusive Simplificado) e do CT-e OS (67) - AMBIENTE DE TREINAMENTO
//
// 1) Rejeicoes de AUTORIZACAO: tabela oficial completa do MOC CT-e 4.00
//    (Anexo I, 393 codigos) em ./cte-moc400.ts. Ela PREVALECE: alguns
//    codigos antigos deste arquivo tinham significado errado (306, 319,
//    320, 321, 489, 490) e foram substituidos pelo texto oficial.
// 2) Abaixo: codigos de status/lote/evento/webservice que nao fazem parte
//    da tabela de validacao da autorizacao (cancelamento, schema, etc.).
//    Texto oficial do MOC CT-e 4.00 - Visao Geral, itens 4.1 (schema),
//    5.1.5 (regras gerais de evento) e 6 (cada evento):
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
  // Eventos (MOC CT-e 4.00 - Visao Geral, itens 5.1.5 e 6.4 a 6.9)
  '216': 'Rejeição: Chave de acesso difere da cadastrada',
  '522': 'Rejeição: Nro Item Alterado inválido. Preencher com valor numérico (01 – 99)',
  '525': 'Rejeição: Carta de correção inválida (campo/grupo “xxxx” informado não existe no schema do CTe ou não existe no grupo informado)',
  '681': 'Rejeição: Informação não pode ser alterada por carta de correção',
  '721': 'Rejeição: Chave de acesso inválida (modelo diferente de 67)',
  '787': 'Rejeição: Data do evento de Prestação do Serviço em desacordo deve ocorrer em até 45 dias da autorização do CTe',
  '860': 'Rejeição: Chave de acesso da NFe indicada no comprovante de entrega inválida',
  '861': 'Rejeição: NFe em duplicidade no evento comprovante de entrega',
  '863': 'Rejeição: NFe já possui comprovante de entrega para este CTe',
  '864': 'Rejeição: NFe não possui relação com este CTe',
  '865': 'Rejeição: Comprovante de entrega deve relacionar NFe para CTe de tipo de serviço Normal',
  '866': 'Rejeição: Protocolo do evento a ser cancelado não existe, não está associado ao CTe ou já está cancelado',
  '869': 'Rejeição: Evento não permitido para CTe Complementar',
  '870': 'Rejeição: Não é permitido mais de um comprovante de entrega para CTe (exceto CTe Globalizado)',
  '871': 'Rejeição: Comprovante de entrega não pode informar NFe para CTe de tipo de serviço diferente de Normal',
  '872': 'Rejeição: Data e hora da entrega inválida',
  '873': 'Rejeição: Data e hora do hash do comprovante de entrega inválida',
  // CT-e Simplificado (NT 2024.002 v1.05, item 2.3)
  '941': 'Rejeição: O Grupo de informações da NFe devem ser informado para Tipo de Serviço Normal',
  '942': 'Rejeição: Os documentos de transporte anterior devem ser informados para os tipos de serviço Subcontratação e Redespacho',
  '943': 'Rejeição: Chave de acesso da NFe transportada muito antiga',
  '944': 'Rejeição: CPF/CNPJ base do tomador deve ser igual ao CPF/CNPJ base dos CTe relacionados',
  '945': 'Rejeição: Chave de acesso do CTe anterior muito antiga',
  '946': 'Rejeição: Prestação parcial exige informação das notas que foram entregues',
  '947': 'Rejeição: Prestação total não permite relacionar notas de prestação parcial',
  '948': 'Rejeição: NFe duplicada na indicação de prestação parcial',
  '949': 'Rejeição: Chave de acesso da NFe indicada na prestação parcial inválida',
  '950': 'Rejeição: Chave de acesso da NFe indicada na prestação parcial muito antiga',
  '951': 'Rejeição: NFe indicada na prestação parcial inexistente na base de dados da SEFAZ',
  '952': 'Rejeição: NFe indicada na prestação parcial com diferença de Chave de Acesso',
  '953': 'Rejeição: NFe indicada na prestação parcial não pode estar cancelada ou denegada',
  '954': 'Rejeição: CFOP inválido, não informar 5932 ou 6932',
  '955': 'Rejeição: CTe a ser substituído deve ter Tipo = 5 (simplificado) ou 6 (Substituição de CTe Simplificado)',
  '956': 'Rejeição: Os CTe anteriores relacionados no CTe substituto devem ser iguais aos informados no CTe substituído',
  // CT-e OS (MOC CT-e 4.00 - Anexo I, item 2.2)
  '380': 'Rejeição: UF e Município de Fim da prestação devem estar preenchidas para Transporte de Valores', // NT 2025.001, item 14
  '751': 'Rejeição: UF de início e Fim da prestação devem estar preenchidas para Transporte de Pessoas',
  '752': 'Rejeição: Município de início e Fim da prestação devem estar preenchidos para Transporte de Pessoas',
  '753': 'Rejeição: Percurso inválido',
  '754': 'Rejeição: Os documentos referenciados devem estar preenchidos para excesso de bagagem',
  '757': 'Rejeição: O tomador do serviço deve estar informado para Transporte de Pessoas e Valores',
  '758': 'Rejeição: Existe CTe OS de Transporte de Valores autorizado há mais de 45 dias sem informar as GTV',
  '760': 'Rejeição: INSS deve ser preenchido para tomador pessoa jurídica',
  '798': 'Rejeição: Os dados específicos do modal devem estar preenchidos para Transporte de Pessoas e Excesso de Bagagem',
  '815': 'Rejeição: Não é permitido referenciar CTe cancelado para este tipo de serviço',
  '824': 'Rejeição: CTe referenciado inexistente na base de dados da SEFAZ',
  '825': 'Rejeição: CTe referenciado existe com diferença de chave de acesso',
  '826': 'Rejeição: CTe referenciado deve estar cancelado',
  '827': 'Rejeição: CTe referenciado deve ser do mesmo emitente do CTe',
  '829': 'Rejeição: Grupo infModal não deve ser preenchido',
  '830': 'Rejeição: CTe referenciado deve ser do mesmo tipo de serviço',
  '831': 'Rejeição: Número do Registro Estadual Inválido',
  '837': 'Rejeição: Data e hora da viagem deve ser informada para tipo de fretamento eventual',
  '838': 'Rejeição: Data e hora da viagem deve ser superior a data de emissão do CTe',
  '839': 'Rejeição: Número do Registro Estadual é obrigatório para transporte de pessoas rodoviário nas operações internas.',
  '840': 'Rejeição: Termo de Autorização de Fretamento é obrigatório para transporte de pessoas rodoviário interestadual',
  '841': 'Rejeição: Informação do fretamento é obrigatória para transporte de pessoas',
  '856': 'Rejeição: Chave de acesso do CTe referenciado inválida',
  '858': 'Rejeição: Chave de acesso do CTe OS substituído inválida',
  '859': 'Rejeição: Chave de acesso do CTe OS complementado inválida',
  '881': 'Rejeição: Informações da GTVe não podem ser preenchidas para CTe OS diferente de transporte de valores',
  '882': 'Rejeição: Chave de acesso da GTVe inválida',
  '883': 'Rejeição: GTVe inexistente',
  '884': 'Rejeição: GTVe com diferença de Chave de Acesso',
  '885': 'Rejeição: GTVe referenciada não pode estar cancelada',
  '886': 'Rejeição: GTVe referenciada deve ser do mesmo emitente do CTe OS',
  '887': 'Rejeição: GTVe em duplicidade no CTe OS',
  '891': 'Rejeição: Chave de acesso do BP-e referenciado inválida',
  '892': 'Rejeição: BP-e referenciado inexistente',
  '893': 'Rejeição: BP-e referenciado com diferença de Chave de Acesso',
  '894': 'Rejeição: O BP-e referenciado não pode estar cancelado / substituído',
  '895': 'Rejeição: O BP-e referenciado não pode possuir evento de não embarque',
  '896': 'Rejeição: O BP-e referenciado deve possuir evento de excesso de bagagem',
  '897': 'Rejeição: O BP-e referenciado deve ser do mesmo CNPJ emitente do BP-e',
  '898': 'Rejeição: O nome do componente da GTVe para o tipo outros deve ser informado',
  '899': 'Rejeição: A soma dos componentes da GTVe deve ser igual ao valor da prestação do serviço',
  '999': 'Rejeicao: Erro nao catalogado',
}

// A tabela oficial vem por ultimo: em caso de conflito, ela vence.
export const CATALOGO_CTE = montarCatalogo({ ...STATUS_E_EVENTOS_CTE, ...REJEICOES_CTE_MOC400 })
// Servico paralisado tem efeito de rejeicao no MOC, embora o texto nao comece com "Rejeicao".
for (const cstat of ['108', '109']) CATALOGO_CTE[cstat].sucesso = false

// Codigos-chave usados no fluxo de cancelamento do CT-e.
export const CODIGOS_CTE = {
  AUTORIZADO: '100',
  EVENTO_REGISTRADO: '135',
  EM_OPERACAO: '107',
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
  POSSUI_CARTA_CORRECAO: '523',
  POSSUI_COMPROVANTE_ENTREGA: '862',
} as const

// Tipos de CT-e (campo tpCTe).
export const TIPOS_CTE: Record<string, string> = {
  '0': 'Normal',
  '1': 'Complemento de Valores',
  '2': 'Anulacao (extinto no leiaute 4.00)',
  '3': 'Substituto',
  '5': 'Simplificado',
  '6': 'Substituicao do Simplificado',
}

// Tipos de servico do CT-e (campo tpServ / tpServico).
export const TIPOS_SERVICO_CTE: Record<string, string> = {
  '0': 'Normal',
  '1': 'Subcontratacao',
  '2': 'Redespacho',
  '3': 'Redespacho Intermediario',
  '4': 'Servico Vinculado a Multimodal',
  // CT-e OS
  '6': 'Transporte de Pessoas',
  '7': 'Transporte de Valores',
  '8': 'Excesso de Bagagem',
}
