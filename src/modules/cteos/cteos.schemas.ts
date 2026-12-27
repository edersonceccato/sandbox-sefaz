// ─────────────────────────────────────────────
// Schemas do CT-e OS (modelo 67): transporte de pessoas, de valores e
// excesso de bagagem. O que a SEFAZ rejeita com cStat proprio (tomador,
// modal, fretamento, INSS...) fica opcional aqui.
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'
import { limparDocumento } from '../../shared/utils/validadores'
import { VALOR_MAXIMO, camposCte, dataHora } from '../cte/cte.schemas'

const valor = z.number().nonnegative().max(VALOR_MAXIMO)
const chave = z.string()

export const schemaEmitirCteos = camposCte
  .pick({
    emitente: true,
    indIEToma: true,
    serie: true,
    numero: true,
    cfop: true,
    naturezaOperacao: true,
    inicioPrestacao: true,
    terminoPrestacao: true,
    valorTotal: true,
    valorReceber: true,
    componentes: true,
    icms: true,
    observacoes: true,
    _simular: true,
  })
  .extend({
    tpCTe: z.enum(['0', '1', '3']).default('0').describe('0 = Normal, 1 = Complemento de Valores, 3 = Substituicao'),
    tpServico: z.enum(['6', '7', '8']).default('6').describe('6 = Transporte de Pessoas, 7 = Transporte de Valores, 8 = Excesso de Bagagem'),
    tomador: schemaParticipante.optional().describe('Obrigatorio em pessoas e valores (757)'),
    percurso: z.array(z.string().length(2)).max(25).optional().describe('UFs entre a de inicio e a de fim, em ordem'),
    servico: z
      .object({ descricao: z.string().trim().min(1), quantidade: z.number().nonnegative().max(99999999999).optional().describe('Passageiros, volumes ou valores') })
      .optional()
      .describe('Obrigatorio no Normal e no Substituto (458)'),
    tributosFederais: z.object({ pis: valor.optional(), cofins: valor.optional(), ir: valor.optional(), inss: valor.optional(), csll: valor.optional() }).optional(),
    modal: z
      .object({
        taf: z.string().optional().describe('Termo de Autorizacao de Fretamento da ANTT (12 digitos): prestacao interestadual'),
        numeroRegistroEstadual: z.string().optional().describe('Registro no orgao estadual (25 digitos): prestacao dentro da UF'),
        veiculo: z.object({ placa: z.string(), renavam: z.string().optional(), uf: z.string().length(2).optional() }).optional(),
        fretamento: z
          .object({ tipo: z.enum(['1', '2']).describe('1 = Eventual, 2 = Continuo'), dataHoraViagem: dataHora.optional() })
          .optional(),
      })
      .optional()
      .describe('Modal rodoviario: obrigatorio em pessoas e excesso de bagagem, proibido em valores'),
    documentosReferenciados: z
      .array(
        z
          .object({
            chaveBpe: chave.optional().describe('Bilhete de Passagem Eletronico (modelo 63)'),
            numero: z.string().min(1).max(20).optional(),
            serie: z.string().min(1).max(3).optional(),
            subserie: z.string().min(1).max(3).optional(),
            dataEmissao: z.string().date().optional(),
            valor: valor.optional(),
          })
          .refine((d) => d.chaveBpe || (d.numero && d.dataEmissao), 'Informe chaveBpe ou numero e dataEmissao'),
      )
      .optional(),
    seguros: z
      .array(z.object({ responsavel: z.enum(['4', '5']).describe('4 = Emitente, 5 = Tomador'), seguradora: z.string().optional(), apolice: z.string().optional() }))
      .optional(),
    chaveCteCancelado: chave.optional().describe('CT-e OS cancelado que este substitui (refCTeCanc). Nao vale para transporte de pessoas'),
    gtves: z
      .array(
        z.object({
          chave,
          componentes: z
            .array(z.object({ tipo: z.enum(['1', '2', '3', '4', '5', '6']).describe('1 = Custodia, 2 = Embarque, 3 = Tempo de espera, 4 = Malote, 5 = Ad Valorem, 6 = Outros'), valor, nome: z.string().optional() }))
            .min(1),
        }),
      )
      .optional()
      .describe('GTV-e (modelo 64) do transporte de valores'),
    chaveReferenciada: z.string().optional().describe('CT-e OS complementado (tpCTe 1) ou substituido (3)'),
  })
  .refine((d) => d.tpCTe === '0' || (d.chaveReferenciada && limparDocumento(d.chaveReferenciada).length === 44), {
    message: 'Complemento e Substituicao exigem chaveReferenciada de 44 digitos',
    path: ['chaveReferenciada'],
  })
export type DadosEmitirCteos = z.infer<typeof schemaEmitirCteos>
