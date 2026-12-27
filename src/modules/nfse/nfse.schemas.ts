// ─────────────────────────────────────────────
// Schemas de validacao estrutural da NFS-e (padrao NACIONAL) - Zod.
// Tamanhos e formatos seguem o XSD oficial (leiaute 1.02).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'
import { CLASSIFICACOES_IBSCBS } from '../../catalogos/nfse-ibscbs'

const duasCasas = (v: number) => Number(v.toFixed(2)) === v
const MSG_CASAS = 'Use no maximo 2 casas decimais'
// Teto da coluna valorTotal (Decimal 15,2).
const schemaDinheiro = z.number().positive().max(9999999999999.99).refine(duasCasas, MSG_CASAS)
// Data real no formato AAAA-MM-DD, do ano 2000 em diante (tipo TSData do XSD).
const schemaData = z
  .string()
  .date('Data invalida, use AAAA-MM-DD')
  .refine((d) => d.startsWith('20'), 'O leiaute aceita datas a partir de 2000')

const schemaPessoa = schemaParticipante.extend({ nome: z.string().trim().min(1).max(300) })

// Texto aceito pelo XSD: Latin-1, sem quebra de linha.
const textoXsd = (max: number) => z.string().trim().min(1).max(max).regex(/^[ -ÿ]+$/, 'Caractere nao aceito pelo leiaute')

// Imovel da operacao (grupo IBSCBS/imovel): cada unidade leva o CIB ou o endereco.
const schemaUnidadeImobiliaria = z
  .object({
    inscricaoFiscal: textoXsd(30).optional().describe('Inscricao imobiliaria fiscal'),
    cib: z.string().trim().length(8).optional().describe('Cadastro Imobiliario Brasileiro (8 posicoes)'),
    endereco: z
      .object({
        cep: z.string().regex(/^\d{5}-?\d{3}$/, 'CEP deve ter 8 digitos'),
        logradouro: textoXsd(255),
        numero: textoXsd(60),
        complemento: textoXsd(156).optional(),
        bairro: textoXsd(60),
      })
      .optional(),
  })
  .refine((u) => Boolean(u.cib) !== Boolean(u.endereco), 'Informe o cib ou o endereco da unidade (um dos dois)')

const schemaIbsCbs = z.object({
  cIndOp: z.string().regex(/^\d{6}$/).optional().describe('Indicador da operacao. Padrao: o do item da LC 116 (Anexo VIII)'),
  cst: z.string().regex(/^\d{3}$/).optional().describe('Padrao: os 3 primeiros digitos do cClassTrib'),
  cClassTrib: z
    .string()
    .regex(/^\d{6}$/)
    .refine((c) => CLASSIFICACOES_IBSCBS[c] !== null, 'cClassTrib com diferimento, tributacao regular ou aliquota propria: nao suportado pelo sandbox')
    .optional()
    .describe('Classificacao tributaria. Padrao: a do item da LC 116 (Anexo VIII)'),
  consumidorFinal: z.boolean().optional().describe('indFinal: operacao de uso ou consumo pessoal'),
  imovel: z
    .object({
      codMunicipio: z.string().regex(/^\d{7}$/, 'Codigo IBGE de 7 digitos'),
      unidades: z.array(schemaUnidadeImobiliaria).max(99).optional(),
    })
    .optional()
    .describe('Obrigatorio nas operacoes com imovel (cIndOp 02XXXX) que nao levam o grupo obra'),
})

export const schemaEmitirNfse = z.object({
  // O endereco do prestador faz o papel do cadastro CNPJ/CNC (a DPS real nao o leva).
  prestador: schemaPessoa.extend({
    inscricaoMunicipal: z.string().max(15).optional(),
    optanteSimples: z.boolean().optional().describe('true = ME/EPP optante do Simples Nacional (opSimpNac 3)'),
    opSimpNac: z
      .enum(['1', '2', '3'])
      .optional()
      .describe('1=Nao optante, 2=MEI, 3=ME/EPP. Tem prioridade sobre optanteSimples'),
  }),
  tomador: schemaPessoa.optional(),
  // Municipio emissor
  municipio: z.string().min(1), // nome (ex.: "Itajai")
  codMunicipio: z.string().min(1), // IBGE (ex.: "4208203")
  competencia: schemaData.optional(), // AAAA-MM-DD (default: hoje)
  serieDps: z
    .string()
    .regex(/^(\d{1,4}|[0-8]\d{4})$/, 'Serie da DPS deve ter de 1 a 5 digitos (ate 89999)')
    .optional(),
  // O leiaute aceita 15 digitos; o limite de 9 e do contador do sandbox.
  nDPS: z
    .union([z.string().regex(/^0*[1-9]\d{0,8}$/, 'nDPS deve ser de 1 a 999999999'), z.number().int().min(1).max(999999999)])
    .optional()
    .describe('Numero da DPS. Padrao: o proximo da serie. Repetido no mesmo municipio, serie e prestador: E0014'),
  servico: z.object({
    codTribNacional: z.string().min(1), // cTribNac (ex.: "160201")
    descricaoTributacao: z.string().optional().describe('Ignorado: a descricao oficial vem da lista nacional'),
    descricao: z.string().trim().min(1).max(2000),
    codMunPrestacao: z.string().optional().describe('IBGE, ou 0000000 para aguas maritimas'),
    obra: z
      .object({ codigo: z.string().trim().min(1).max(30) })
      .optional()
      .describe('CNO/CEI da obra (cObra): obrigatorio nos servicos de construcao'),
    evento: z
      .object({
        nome: z.string().trim().min(1).max(255),
        dataInicio: schemaData,
        dataFim: schemaData,
        identificacao: z.string().trim().min(1).max(30),
      })
      .optional()
      .describe('Atividade/evento (atvEvento): obrigatorio no item 12 e no subitem 17.10'),
  }),
  valores: z.object({
    valorServico: schemaDinheiro,
    // A aliquota faz o papel da parametrizacao do municipio de incidencia.
    aliquota: z.number().nonnegative().max(100).refine(duasCasas, MSG_CASAS).default(0),
    issRetido: z.boolean().optional().describe('ISSQN retido pelo tomador'),
    descontoIncondicionado: schemaDinheiro.optional(),
    descontoCondicionado: schemaDinheiro.optional(),
    deducoes: schemaDinheiro.optional().describe('Ajuste (deducao/reducao) da base de calculo do ISSQN, em R$'),
  }),
  ibsCbs: schemaIbsCbs
    .optional()
    .describe('Grupo IBS/CBS. Sem ele, o sandbox preenche para o nao optante do Simples (competencia desde 01/10/2026)'),
  _simular: z.string().optional(),
})
export type DadosEmitirNfse = z.infer<typeof schemaEmitirNfse>

// Substituicao: a DPS da nova NFS-e mais o grupo subst.
export const schemaSubstituirNfse = schemaEmitirNfse.extend({
  competencia: schemaData.optional().describe('Padrao: a da NFS-e substituida, que nao pode ser alterada'),
  substituicao: z.object({
    chaveSubstituida: z.string().min(1).describe('Chave de 50 posicoes da NFS-e que sera cancelada'),
    codigoMotivo: z
      .enum(['01', '02', '03', '04', '05', '99'])
      .describe(
        'cMotivo: 01=Desenquadramento do Simples, 02=Enquadramento no Simples, 03=Inclusao retroativa de imunidade/isencao, ' +
          '04=Exclusao retroativa de imunidade/isencao, 05=Rejeicao pelo tomador ou intermediario, 99=Outros',
      ),
    motivo: textoXsd(255).min(15).optional().describe('xMotivo (15 a 255 caracteres): obrigatorio no motivo 99'),
  }),
})
export type DadosSubstituirNfse = z.infer<typeof schemaSubstituirNfse>

export const schemaCancelarNfse = z.object({
  chaveAcesso: z.string().min(1), // chave de 50 posicoes
  justificativa: z.string().optional().describe('xMotivo do evento: 15 a 255 caracteres'),
  codigoMotivo: z
    .enum(['1', '2', '9'])
    .optional()
    .describe('cMotivo: 1=Erro na emissao, 2=Servico nao prestado, 9=Outros (padrao)'),
  _simular: z.string().optional(),
})
export type DadosCancelarNfse = z.infer<typeof schemaCancelarNfse>
