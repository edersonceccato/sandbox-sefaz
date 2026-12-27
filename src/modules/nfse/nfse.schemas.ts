// ─────────────────────────────────────────────
// Schemas de validacao estrutural da NFS-e (padrao NACIONAL) - Zod.
// Tamanhos e formatos seguem o XSD oficial (leiaute 1.02).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'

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
  _simular: z.string().optional(),
})
export type DadosEmitirNfse = z.infer<typeof schemaEmitirNfse>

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
