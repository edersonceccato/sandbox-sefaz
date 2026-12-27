// ─────────────────────────────────────────────
// Payloads de exemplo usados na documentacao.
// Cada rota aponta o seu exemplo no `schema.exemplo`, e o Swagger UI ja
// entrega o corpo preenchido no "Try it out" — o pessoal so aperta Execute.
// Os CNPJ/CPF abaixo sao validos no modulo 11 (senao a API rejeita de verdade).
// ─────────────────────────────────────────────

import { dataIso } from '../shared/xml/base-xml'
import { calcularDvModulo11 } from '../shared/utils/chave-acesso'

const CNPJ = '11222333000181'
const CPF = '52998224725'
// Chaves do mes corrente: a SEFAZ recusa documento antigo demais.
const chaveDeExemplo = (modelo: string, numero = 321) => {
  const base = `35${dataIso(new Date()).slice(2, 7).replace('-', '')}${CNPJ}${modelo}001${String(numero).padStart(9, '0')}100006904`
  return base + calcularDvModulo11(base)
}
const CHAVE_EXEMPLO = chaveDeExemplo('55')
const CHAVE_CTE = chaveDeExemplo('57')
const CHAVE_CTEOS = chaveDeExemplo('67')
const CHAVE_MDFE = chaveDeExemplo('58')
// Sempre no futuro: data fixa venceria (CIOT recusa viagem passada ou a mais de 30 dias).
// ponytail: calculada no boot; reinicie o servidor ao menos a cada 6 dias ou o exemplo vence.
const INICIO_VIAGEM = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
const FIM_VIAGEM = new Date(Date.now() + 12 * 24 * 60 * 60 * 1000).toISOString()

// ── NF-e ──
export const EXEMPLO_EMITIR_NFE = {
  emitente: {
    documento: CNPJ,
    ie: '123456785004',
    nome: 'EMPRESA TREINO LTDA',
    endereco: {
      logradouro: 'RUA A',
      numero: '10',
      bairro: 'CENTRO',
      codMunicipio: '3548500',
      municipio: 'SANTOS',
      uf: 'SP',
      cep: '11013151',
    },
  },
  destinatario: {
    documento: CPF,
    nome: 'CLIENTE EXEMPLO',
    endereco: {
      logradouro: 'RUA B',
      numero: '20',
      bairro: 'CENTRO',
      codMunicipio: '3550308',
      municipio: 'SAO PAULO',
      uf: 'SP',
      cep: '01000000',
    },
  },
  naturezaOperacao: 'VENDA DE MERCADORIA',
  serie: 1,
  finNFe: '1',
  itens: [
    { codigo: 'P1', descricao: 'PRODUTO DE TREINAMENTO A', ncm: '84714900', cfop: '5102', unidade: 'UN', quantidade: 2, valorUnitario: 500.25, valorTotal: 1000.5 },
    { codigo: 'P2', descricao: 'PRODUTO DE TREINAMENTO B', ncm: '84714900', cfop: '5102', unidade: 'UN', quantidade: 1, valorUnitario: 500.0, valorTotal: 500.0 },
  ],
  valorTotal: 1500.5,
  informacoesComplementares: 'Documento emitido em ambiente de treinamento.',
}

export const EXEMPLO_CANCELAR_NFE = {
  chaveAcesso: CHAVE_EXEMPLO,
  justificativa: 'Cancelamento de teste dentro do prazo legal de 24 horas',
}

// POST /nfe/emitir - regime normal: ICMS 18%, IPI 10%, PIS, COFINS e IBS/CBS (vNF = 1000 + 100 de IPI)
export const EXEMPLO_EMITIR_NFE_REGIME_NORMAL = {
  ...EXEMPLO_EMITIR_NFE,
  emitente: { ...EXEMPLO_EMITIR_NFE.emitente, crt: '3' },
  destinatario: { ...EXEMPLO_EMITIR_NFE.destinatario, documento: '11444777000161', ie: '110042490114', nome: 'COMERCIO EXEMPLO LTDA' },
  indFinal: '0',
  itens: [
    {
      codigo: 'P100', descricao: 'NOTEBOOK DE TREINAMENTO', ncm: '84714900', cfop: '5102', unidade: 'UN', quantidade: 10, valorUnitario: 100,
      impostos: {
        icms: { cst: '00', pICMS: 18 },
        ipi: { cst: '50', pIPI: 10 },
        pis: { cst: '01', pPIS: 1.65 },
        cofins: { cst: '01', pCOFINS: 7.6 },
        ibsCbs: { cst: '000', cClassTrib: '000001' },
      },
    },
  ],
  valorTotal: 1100,
}

// POST /nfe/emitir - substituicao tributaria com MVA de 40% (vNF = 1000 + 100 de IPI + 97,20 de ST)
export const EXEMPLO_EMITIR_NFE_ST = {
  ...EXEMPLO_EMITIR_NFE_REGIME_NORMAL,
  itens: [
    {
      ...EXEMPLO_EMITIR_NFE_REGIME_NORMAL.itens[0], cfop: '5401', cest: '2100100',
      impostos: { ...EXEMPLO_EMITIR_NFE_REGIME_NORMAL.itens[0].impostos, icms: { cst: '10', pICMS: 18, pMVAST: 40, pICMSST: 18 } },
    },
  ],
  valorTotal: 1197.2,
}

// POST /nfe/emitir - venda de SP para consumidor final do RJ, com DIFAL (12% x 20%) e FCP de 2%
export const EXEMPLO_EMITIR_NFE_DIFAL = {
  ...EXEMPLO_EMITIR_NFE_REGIME_NORMAL,
  destinatario: { ...EXEMPLO_EMITIR_NFE.destinatario, endereco: { ...EXEMPLO_EMITIR_NFE.destinatario.endereco, uf: 'RJ', codMunicipio: '3304557', municipio: 'RIO DE JANEIRO' } },
  indFinal: '1',
  itens: [
    {
      codigo: 'P100', descricao: 'NOTEBOOK DE TREINAMENTO', ncm: '84714900', cfop: '6108', unidade: 'UN', quantidade: 10, valorUnitario: 100,
      impostos: {
        icms: { cst: '00', pICMS: 12 },
        icmsUfDest: { pICMSUFDest: 20, pFCPUFDest: 2 },
        pis: { cst: '01', pPIS: 1.65 },
        cofins: { cst: '01', pCOFINS: 7.6 },
        ibsCbs: { cst: '000', cClassTrib: '000001' },
      },
    },
  ],
  valorTotal: 1000,
}

// POST /nfe/carta-correcao
export const EXEMPLO_CARTA_CORRECAO_NFE = { chaveAcesso: CHAVE_EXEMPLO, correcao: 'Onde se le RUA B, 20, leia-se RUA B, 200' }

// POST /nfe/comprovante-entrega
export const EXEMPLO_COMPROVANTE_ENTREGA_NFE = {
  chaveAcesso: CHAVE_EXEMPLO,
  recebedor: { nome: 'MARIA EXEMPLO', documento: '123456789' },
  imagemBase64: 'aW1hZ2VtIGRvIGNvbXByb3ZhbnRl',
  latitude: -23.55052,
  longitude: -46.633308,
}

// POST /nfe/comprovante-entrega/cancelar - protocoloEvento e o protocolo devolvido no registro
export const EXEMPLO_CANCELAR_COMPROVANTE_NFE = { chaveAcesso: CHAVE_EXEMPLO, protocoloEvento: '135000000000001' }

// POST /nfe/manifestacao - quem recebeu a nota confirma a operacao
export const EXEMPLO_MANIFESTACAO_NFE = { chaveAcesso: CHAVE_EXEMPLO, documentoDestinatario: CPF, tipo: 'confirmacao' }

// POST /nfce/emitir - consumidor nao identificado, em dinheiro com troco
export const EXEMPLO_EMITIR_NFCE = {
  emitente: EXEMPLO_EMITIR_NFE.emitente,
  itens: [
    { codigo: 'A1', descricao: 'CAFE TORRADO 500G', ncm: '09012100', cfop: '5102', unidade: 'UN', quantidade: 2, valorUnitario: 18.9 },
    { codigo: 'B2', descricao: 'PAO FRANCES', ncm: '19059090', cfop: '5102', unidade: 'KG', quantidade: 0.35, valorUnitario: 20 },
  ],
  valorTotal: 44.8,
  pagamentos: [{ meio: '01', valor: 50 }],
  troco: 5.2,
}

// POST /nfce/emitir - consumidor so com CPF, cartao integrado (TEF) e PIX
export const EXEMPLO_EMITIR_NFCE_CARTAO = {
  ...EXEMPLO_EMITIR_NFCE,
  destinatario: { documento: '52998224725' },
  pagamentos: [
    { meio: '03', valor: 24.8, cartao: { integracao: '1', cnpj: '11444777000161', bandeira: '01', autorizacao: 'A1B2C3' } },
    { meio: '17', valor: 20, cartao: { integracao: '2' } },
  ],
  troco: undefined,
}

// POST /nfce/cancelar - ate 30 minutos depois da autorizacao
export const EXEMPLO_CANCELAR_NFCE = { chaveAcesso: chaveDeExemplo('65'), justificativa: 'Cliente desistiu da compra' }

// POST /nfe/inutilizar e /nfce/inutilizar - faixa pulada na sequencia
export const EXEMPLO_INUTILIZAR = {
  cnpj: CNPJ,
  uf: 'SP',
  serie: 900,
  numeroInicial: 101,
  numeroFinal: 110,
  justificativa: 'Falha no sistema pulou a sequencia de numeros',
}

// POST /nfce/emitir - em contingencia off-line, com a SEFAZ fora do ar
export const EXEMPLO_EMITIR_NFCE_CONTINGENCIA = {
  ...EXEMPLO_EMITIR_NFCE,
  contingencia: { dataHoraEntrada: new Date().toISOString(), justificativa: 'SEFAZ fora do ar no momento da venda' },
}

// POST /nfce/cancelar-substituicao - a venda ficou com duas notas: cancela a que saiu sem resposta
export const EXEMPLO_CANCELAR_SUBSTITUICAO_NFCE = {
  chaveAcesso: chaveDeExemplo('65'),
  chaveSubstituta: chaveDeExemplo('65'),
  justificativa: 'Nota emitida em duplicidade por falta de resposta da SEFAZ',
}

// ── CT-e ──
export const EXEMPLO_EMITIR_CTE = {
  emitente: {
    documento: CNPJ,
    ie: '123456785004',
    nome: 'TRANSPORTADORA TREINO LTDA',
    fantasia: 'TREINO - SANTOS - SP',
    endereco: {
      logradouro: 'RUA EXEMPLO',
      numero: '41',
      complemento: 'SALA 01',
      bairro: 'CENTRO',
      codMunicipio: '3548500',
      municipio: 'SANTOS',
      uf: 'SP',
      cep: '11013151',
      fone: '4730000000',
    },
  },
  remetente: {
    documento: CNPJ,
    ie: '234567895000',
    nome: 'REMETENTE EXEMPLO LTDA',
    endereco: { logradouro: 'RUA MODELO', numero: '113', bairro: 'BAIRRO MODELO', codMunicipio: '3518800', municipio: 'GUARULHOS', uf: 'SP', cep: '07042250' },
  },
  destinatario: {
    documento: CPF,
    nome: 'DESTINATARIO EXEMPLO',
    endereco: { logradouro: 'AVENIDA MODELO', numero: '3000', bairro: 'BAIRRO MODELO', codMunicipio: '5108402', municipio: 'VARZEA GRANDE', uf: 'MT', cep: '78120850' },
  },
  tomador: 'destinatario',
  tpCTe: '0',
  tpServico: '0',
  serie: 1,
  cfop: '6353',
  naturezaOperacao: 'TRANSPORTE RODOVIARIO DE CARGAS',
  inicioPrestacao: { codMunicipio: '3518800', municipio: 'GUARULHOS', uf: 'SP' },
  terminoPrestacao: { codMunicipio: '5108402', municipio: 'VARZEA GRANDE', uf: 'MT' },
  valorTotal: 16911.16,
  componentes: [
    { nome: 'VALOR FRETE', valor: 16178.86 },
    { nome: 'VALOR PEDAGIO', valor: 732.3 },
  ],
  icms: { cst: '00', vBC: 16911.16, pICMS: 7, vICMS: 1183.78 },
  carga: { valorCarga: 219241.86, produtoPredominante: 'OUTROS', pesoKg: 15855 },
  documentos: [{ tipo: 'NFE', chave: CHAVE_EXEMPLO }],
  rntrc: '00000000',
  observacoes: 'Seguro EXEMPLO Ap. 0000000001. Motorista TREINAMENTO. Tracao ABC1D23.',
}

export const EXEMPLO_CANCELAR_CTE = {
  chaveAcesso: CHAVE_CTE,
  justificativa: 'Cancelamento de teste do conhecimento de transporte eletronico',
}

// POST /cte/carta-correcao (modelos 57 e 67)
export const EXEMPLO_CARTA_CORRECAO_CTE = {
  chaveAcesso: CHAVE_CTE,
  correcoes: [{ grupo: 'compl', campo: 'xObs', valor: 'ENTREGAR SOMENTE EM HORARIO COMERCIAL' }],
}

// POST /cte/comprovante-entrega
export const EXEMPLO_COMPROVANTE_ENTREGA_CTE = {
  chaveAcesso: CHAVE_CTE,
  recebedor: { nome: 'RECEBEDOR DE TREINAMENTO', documento: '123456789' },
  imagemBase64: 'aW1hZ2VtIGRvIGNvbXByb3ZhbnRl',
  latitude: -15.6467,
  longitude: -56.1325,
  nfes: EXEMPLO_EMITIR_CTE.documentos.map((d) => d.chave), // as NF-e do CT-e entregue
}

// POST /cte/comprovante-entrega/cancelar
export const EXEMPLO_CANCELAR_COMPROVANTE_CTE = { chaveAcesso: CHAVE_CTE, protocoloEvento: '135000000000001' } // protocolo devolvido no comprovante

// POST /cte/desacordo (modelos 57 e 67). No EXEMPLO_EMITIR_CTE o tomador e o destinatario.
export const EXEMPLO_DESACORDO_CTE = {
  chaveAcesso: CHAVE_CTE,
  documentoTomador: EXEMPLO_EMITIR_CTE.destinatario.documento,
  observacao: 'Valor do frete diferente do combinado',
}

// POST /cte/desacordo/cancelar
export const EXEMPLO_CANCELAR_DESACORDO_CTE = { chaveAcesso: CHAVE_CTE, documentoTomador: EXEMPLO_EMITIR_CTE.destinatario.documento, protocoloEvento: '135000000000002' }

// POST /cte/simplificado/emitir
export const EXEMPLO_EMITIR_CTE_SIMPLIFICADO = {
  emitente: EXEMPLO_EMITIR_CTE.emitente,
  tomador: EXEMPLO_EMITIR_CTE.remetente,
  cfop: '6353',
  rntrc: '12345678',
  icms: { cst: '00', pICMS: 7 },
  carga: { valorCarga: 50000, produtoPredominante: 'ELETRONICOS', pesoKg: 1200 },
  entregas: [
    {
      origem: { codMunicipio: '3548500', municipio: 'SANTOS' },
      destino: { codMunicipio: '5108402', municipio: 'VARZEA GRANDE' },
      valor: 1000,
      componentes: [{ nome: 'FRETE PESO', valor: 1000 }],
      nfes: [chaveDeExemplo('55', 1), chaveDeExemplo('55', 2)],
    },
    {
      origem: { codMunicipio: '3548500', municipio: 'SANTOS' },
      destino: { codMunicipio: '5103403', municipio: 'CUIABA' },
      valor: 500,
      componentes: [{ nome: 'FRETE PESO', valor: 500 }],
      nfes: [chaveDeExemplo('55', 3)],
    },
  ],
}

// POST /cteos/emitir - transporte de pessoas (fretamento continuo, que nao exige data da viagem)
export const EXEMPLO_EMITIR_CTEOS_PESSOAS = {
  emitente: EXEMPLO_EMITIR_CTE.emitente,
  tomador: EXEMPLO_EMITIR_CTE.remetente,
  tpServico: '6',
  cfop: '6357',
  inicioPrestacao: { codMunicipio: '3548500', municipio: 'SANTOS', uf: 'SP' },
  terminoPrestacao: { codMunicipio: '4106902', municipio: 'CURITIBA', uf: 'PR' },
  servico: { descricao: 'FRETAMENTO DE PASSAGEIROS', quantidade: 40 },
  valorTotal: 3500,
  componentes: [{ nome: 'FRETAMENTO', valor: 3500 }],
  icms: { cst: '00', pICMS: 12 },
  tributosFederais: { inss: 385 },
  modal: { taf: '123456789012', veiculo: { placa: 'ABC1D23', renavam: '12345678901', uf: 'SP' }, fretamento: { tipo: '2' } },
  seguros: [{ responsavel: '4', seguradora: 'SEGURADORA EXEMPLO', apolice: '123' }],
}

// POST /cteos/emitir - transporte de valores
export const EXEMPLO_EMITIR_CTEOS_VALORES = {
  emitente: EXEMPLO_EMITIR_CTE.emitente,
  tomador: EXEMPLO_EMITIR_CTE.remetente,
  tpServico: '7',
  cfop: '5359',
  inicioPrestacao: { codMunicipio: '3548500', municipio: 'SANTOS', uf: 'SP' },
  terminoPrestacao: { codMunicipio: '3550308', municipio: 'SAO PAULO', uf: 'SP' },
  servico: { descricao: 'TRANSPORTE DE VALORES' },
  valorTotal: 800,
  icms: { cst: '40' },
  gtves: [{ chave: chaveDeExemplo('64', 1), componentes: [{ tipo: '1', valor: 500 }, { tipo: '6', nome: 'ESCOLTA', valor: 300 }] }],
}

// POST /cteos/emitir - excesso de bagagem
export const EXEMPLO_EMITIR_CTEOS_BAGAGEM = {
  emitente: EXEMPLO_EMITIR_CTE.emitente,
  tpServico: '8',
  cfop: '6357',
  inicioPrestacao: { codMunicipio: '3548500', municipio: 'SANTOS', uf: 'SP' },
  terminoPrestacao: { codMunicipio: '4106902', municipio: 'CURITIBA', uf: 'PR' },
  servico: { descricao: 'EXCESSO DE BAGAGEM', quantidade: 2 },
  valorTotal: 90,
  icms: { cst: '00', pICMS: 12 },
  modal: { taf: '123456789012' },
  documentosReferenciados: [{ chaveBpe: chaveDeExemplo('63', 1) }],
}

// POST /cteos/cancelar
export const EXEMPLO_CANCELAR_CTEOS = { chaveAcesso: CHAVE_CTEOS, justificativa: 'Cancelamento de teste do CT-e para outros servicos' }

// ── MDF-e ──
export const EXEMPLO_EMITIR_MDFE = {
  emitente: {
    documento: CNPJ,
    ie: '123456785004',
    nome: 'TRANSPORTADORA TREINO LTDA',
    fantasia: 'TREINO - SANTOS - SP',
    endereco: { logradouro: 'RUA EXEMPLO', numero: '41', bairro: 'CENTRO', codMunicipio: '3548500', municipio: 'SANTOS', uf: 'SP', cep: '11013151' },
  },
  serie: 1,
  modal: '1',
  ufInicio: 'SP',
  ufFim: 'MT',
  municipioCarregamento: { codMunicipio: '3518800', municipio: 'GUARULHOS' },
  percurso: ['MS', 'GO'],
  documentos: [{ tipo: 'CTE', chave: CHAVE_CTE, codMunDescarga: '5108402', municipioDescarga: 'VARZEA GRANDE' }],
  veiculo: {
    placa: 'ABC1D23',
    renavam: '12345678900',
    uf: 'SP',
    condutor: { nome: 'MOTORISTA DE TREINAMENTO', cpf: CPF },
  },
  rntrc: '00000000',
  // Prestador de servico rodoviario precisa de CIOT (684) e, com um so documento,
  // dos dados da carga lotacao e do pagamento (726/302).
  ciot: '123456789012',
  contratante: { nome: 'EMBARCADOR CONTRATANTE LTDA', documento: CNPJ },
  lotacao: { cepCarregamento: '07042250', cepDescarregamento: '78120850' },
  pagamento: {
    nome: 'TRANSPORTADORA TREINO LTDA',
    documento: CNPJ,
    componentes: [{ tipo: '04', valor: 11400 }],
    valorContrato: 11400,
    indicador: '0',
    banco: { codBanco: '001', codAgencia: '0001' },
  },
  seguros: [{ seguradora: 'SEGURADORA EXEMPLO S.A.', cnpj: CNPJ, apolice: '0000000001', averbacao: '0000000000000000000000001' }],
  produtoPredominante: 'OUTROS',
  ncm: '39032000',
  valorCarga: 219241.86,
  pesoKg: 15855,
  inicioViagem: INICIO_VIAGEM,
  observacoes: 'Documento emitido em ambiente de treinamento.',
}

export const EXEMPLO_ENCERRAR_MDFE = {
  chaveAcesso: CHAVE_MDFE,
  ufEncerramento: 'MT',
  municipioEncerramento: '5108402',
}

export const EXEMPLO_CANCELAR_MDFE = {
  chaveAcesso: CHAVE_MDFE,
  justificativa: 'Cancelamento de teste do manifesto de documentos fiscais',
}

// POST /mdfe/incluir-condutor
export const EXEMPLO_INCLUIR_CONDUTOR_MDFE = {
  chaveAcesso: CHAVE_MDFE,
  condutor: { nome: 'SEGUNDO MOTORISTA DE TREINAMENTO', cpf: CPF },
}

// POST /mdfe/emitir, com carregamento posterior (carga propria, sem documentos)
export const EXEMPLO_EMITIR_MDFE_POSTERIOR = {
  emitente: {
    documento: CNPJ,
    ie: '123456785004',
    nome: 'INDUSTRIA TREINO LTDA',
    endereco: { logradouro: 'RUA EXEMPLO', numero: '41', bairro: 'CENTRO', codMunicipio: '3548500', municipio: 'SANTOS', uf: 'SP', cep: '11013151' },
  },
  tipoEmitente: '2',
  carregamentoPosterior: true,
  serie: 1,
  modal: '1',
  ufInicio: 'SP',
  ufFim: 'SP',
  municipioCarregamento: { codMunicipio: '3548500', municipio: 'SANTOS' },
  veiculo: { placa: 'DEF4G56', renavam: '12345678900', uf: 'SP', condutor: { nome: 'MOTORISTA DE TREINAMENTO', cpf: CPF } },
  valorCarga: 1000,
  pesoKg: 500,
}

// POST /mdfe/incluir-dfe (no MDF-e emitido com o exemplo acima)
export const EXEMPLO_INCLUIR_DFE_MDFE = {
  chaveAcesso: CHAVE_MDFE,
  municipioCarregamento: { codMunicipio: '3548500', municipio: 'SANTOS' },
  documentos: [{ chave: CHAVE_EXEMPLO, codMunDescarga: '3550308', municipioDescarga: 'SAO PAULO' }],
}

// ── NFS-e ──
export const EXEMPLO_EMITIR_NFSE = {
  prestador: {
    documento: CNPJ,
    nome: 'PRESTADOR DE SERVICOS TREINO LTDA',
    inscricaoMunicipal: '123456',
    optanteSimples: true,
    fone: '4730000000',
    endereco: { logradouro: 'RUA EXEMPLO', numero: '145', bairro: 'CENTRO', codMunicipio: '4208203', uf: 'SC', cep: '88301100' },
  },
  tomador: {
    documento: CPF,
    nome: 'TOMADOR EXEMPLO',
    endereco: { logradouro: 'RUA MODELO', numero: '113', bairro: 'BAIRRO MODELO', codMunicipio: '3518800', cep: '07042250' },
  },
  municipio: 'Itajai',
  codMunicipio: '4208203',
  serieDps: '1001',
  servico: {
    codTribNacional: '160201',
    descricaoTributacao: 'Outros servicos de transporte de natureza municipal',
    descricao: 'TRANSPORTE RODOVIARIO DE CARGA - Frete 4.853,65 - GUARULHOS/SP para VARZEA GRANDE/MT',
  },
  valores: { valorServico: 4853.65, aliquota: 2, issRetido: false },
}

export const EXEMPLO_CANCELAR_NFSE = {
  chaveAcesso: '42082032211222333000181000000000000226120100121116',
  justificativa: 'Cancelamento de teste da nota de servico',
}

export const EXEMPLO_SUBSTITUIR_NFSE = {
  ...EXEMPLO_EMITIR_NFSE,
  servico: { ...EXEMPLO_EMITIR_NFSE.servico, descricao: 'TRANSPORTE RODOVIARIO DE CARGA - DESCRICAO CORRIGIDA' },
  substituicao: {
    chaveSubstituida: EXEMPLO_CANCELAR_NFSE.chaveAcesso,
    codigoMotivo: '99',
    motivo: 'Correcao da descricao do servico',
  },
}

// ── CIOT ──
export const EXEMPLO_EMITIR_CIOT = {
  contratante: { documento: CNPJ, nome: 'EMBARCADOR CONTRATANTE LTDA' },
  contratado: { documento: CPF, nome: 'JOSE MOTORISTA AUTONOMO' },
  veiculo: { placa: 'ABC1D23', eixos: 6 },
  carga: { origem: 'GUARULHOS/SP', destino: 'VARZEA GRANDE/MT', pesoKg: 15855, tipoCarga: 5 },
  frete: { valor: 11400.0, formaPagamento: 'PIX' },
  inicioViagem: INICIO_VIAGEM,
  fimViagem: FIM_VIAGEM,
  distanciaKm: 1345,
}

export const EXEMPLO_CANCELAR_CIOT = {
  ciot: '000000000000',
  justificativa: 'Cancelamento antes do inicio da viagem',
}

// Carga lotacao: pesoKg obrigatorio. Na fracionada, sem pesoKg.
export const EXEMPLO_ENCERRAR_CIOT = { ciot: '000000000000', pesoKg: 15855 }

// So carga fracionada (tipoOperacao 2).
export const EXEMPLO_RETIFICAR_CIOT = { ciot: '000000000000', valorFrete: 11900.5, pesoKg: 16200 }

// ── Vale-Pedagio ──
export const EXEMPLO_EMITIR_VP = {
  contratante: { cnpj: CNPJ, nome: 'EMBARCADOR CONTRATANTE LTDA' },
  transportador: { documento: CPF, nome: 'JOSE MOTORISTA AUTONOMO' },
  veiculo: { placa: 'ABC1D23', eixos: 6 },
  rota: { origem: 'GUARULHOS/SP', destino: 'VARZEA GRANDE/MT' },
  valor: 732.3,
  formaPagamento: 'TAG',
  cnpjFornecedor: '99999999000191',
}

export const EXEMPLO_CANCELAR_VP = {
  codigo: '00000000000000',
  justificativa: 'Cancelamento do vale-pedagio de teste',
}
