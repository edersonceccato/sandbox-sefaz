// ─────────────────────────────────────────────
// Schemas de validacao estrutural do CT-e (Zod) - formato rico.
// Campos minimos obrigatorios; o resto e opcional (treinamento pode
// mandar payload simples ou completo, igual a SEFAZ pede).
// tpCTe e tpServico cobrem TODOS os tipos exigidos.
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'

const TP_CTE = ['0', '1', '2', '3'] as const // 0=Normal 1=Complemento 2=Anulacao 3=Substituto
const TP_SERVICO = ['0', '1', '2', '3', '4'] as const // 0=Normal 1=Subcontr 2=Redesp 3=RedespInter 4=Multimodal

const schemaLocal = z.object({
  codMunicipio: z.string().optional(),
  municipio: z.string().optional(),
  uf: z.string().length(2),
})

export const schemaEmitirCte = z
  .object({
    emitente: schemaParticipante,
    // Remetente/destinatario sao opcionais no leiaute (Redespacho Intermediario e
    // Vinculado a Multimodal nao tem); a falta deles nos outros casos e rejeicao 469/470.
    remetente: schemaParticipante.optional(),
    expedidor: schemaParticipante.optional(),
    recebedor: schemaParticipante.optional(),
    destinatario: schemaParticipante.optional(),
    // toma3 (um dos participantes) ou toma4 ("outros" + tomadorOutros).
    tomador: z.enum(['remetente', 'expedidor', 'recebedor', 'destinatario', 'outros']).default('remetente'),
    tomadorOutros: schemaParticipante.optional(),
    // indIEToma: 1=Contribuinte ICMS, 2=Contribuinte isento de inscricao, 9=Nao contribuinte.
    indIEToma: z.enum(['1', '2', '9']).optional(),
    tpCTe: z.enum(TP_CTE).default('0'),
    tpServico: z.enum(TP_SERVICO).default('0'),
    serie: z.union([z.string(), z.number()]).default('1'),
    // Opcional: se nao informado, o servidor atribui o proximo numero (auto-incremento).
    numero: z.union([z.string(), z.number()]).optional(),
    cfop: z.string().regex(/^\d{4}$/, 'CFOP deve ter 4 digitos'),
    naturezaOperacao: z.string().optional(),
    inicioPrestacao: schemaLocal.optional(),
    terminoPrestacao: schemaLocal.optional(),
    // Valor total da prestacao (vTPrest)
    valorTotal: z.number().nonnegative(),
    // Valor a receber (vRec). Se omitido, igual ao valorTotal.
    valorReceber: z.number().nonnegative().optional(),
    componentes: z.array(z.object({ nome: z.string(), valor: z.number() })).optional(),
    icms: z
      .object({ cst: z.string().optional(), vBC: z.number().optional(), pICMS: z.number().optional(), vICMS: z.number().optional() })
      .optional(),
    carga: z
      .object({ valorCarga: z.number().optional(), produtoPredominante: z.string().optional(), pesoKg: z.number().optional() })
      .optional(),
    documentos: z
      .array(
        z.object({
          tipo: z.enum(['NFE', 'CTE', 'NF', 'OUTROS']),
          chave: z.string().optional(),
          numero: z.string().optional(),
          // Unidade de carga = container (tpUnidCarga=1). idUnidCarga = numero do
          // container; lacres = numeros dos lacres.
          containers: z.array(z.object({ numero: z.string(), lacres: z.array(z.string()).optional() })).optional(),
          // Unidade de transporte (carreta/reboque). tipo: 1=Rodoviario Tracao
          // 2=Rodoviario Reboque 3=Navio 4=Balsa 5=Aeronave 6=Vagao 7=Outros.
          unidadeTransporte: z.object({ tipo: z.string().optional(), id: z.string(), lacres: z.array(z.string()).optional() }).optional(),
        }),
      )
      .optional(),
    // RNTRC da ANTT (modal rodoviario): 8 digitos ou "ISENTO". Fora disso -> 580.
    rntrc: z.string().optional(),
    observacoes: z.string().optional(),
    // Obrigatoria para Complemento (1), Anulacao (2) e Substituto (3).
    chaveReferenciada: z.string().optional(),
    _simular: z.union([z.string(), z.number()]).optional(),
  })
  .refine((d) => d.tomador !== 'outros' || d.tomadorOutros, {
    message: 'tomador "outros" (toma4) exige o grupo tomadorOutros',
    path: ['tomadorOutros'],
  })
  .refine((d) => d.tpCTe === '0' || (d.chaveReferenciada && d.chaveReferenciada.replace(/\D/g, '').length === 44), {
    message: 'CT-e do tipo Complemento/Anulacao/Substituto exige chaveReferenciada de 44 digitos',
    path: ['chaveReferenciada'],
  })

export type DadosEmitirCte = z.infer<typeof schemaEmitirCte>

export const schemaCancelarCte = z.object({
  chaveAcesso: z.string().min(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export type DadosCancelarCte = z.infer<typeof schemaCancelarCte>
