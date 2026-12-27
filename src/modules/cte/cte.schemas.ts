// ─────────────────────────────────────────────
// Schemas de validacao estrutural do CT-e (Zod) - formato rico.
// Campos minimos obrigatorios; o resto e opcional (treinamento pode
// mandar payload simples ou completo, igual a SEFAZ pede).
// tpCTe e tpServico cobrem TODOS os tipos exigidos.
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'
import { limparDocumento } from '../../shared/utils/validadores'
import { CODIGO_UF } from '../../shared/utils/uf'

const TP_CTE = ['0', '1', '2', '3'] as const // 0=Normal 1=Complemento 2=Anulacao 3=Substituto
const TP_SERVICO = ['0', '1', '2', '3', '4'] as const // 0=Normal 1=Subcontr 2=Redesp 3=RedespInter 4=Multimodal

// Maior valor do tipo TDec_1302 do leiaute (13 inteiros e 2 decimais).
export const VALOR_MAXIMO = 9999999999999.99

const schemaLocal = z.object({
  codMunicipio: z.string().optional(),
  municipio: z.string().optional(),
  uf: z.string().length(2),
})

export const camposCte = z.object({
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
  serie: z.union([z.string().regex(/^\d{1,3}$/, 'serie deve ter de 1 a 3 digitos'), z.number().int().min(0).max(999)]).default('1'),
  // Opcional: se nao informado, o servidor atribui o proximo numero (auto-incremento).
  numero: z.union([z.string().regex(/^(0*[1-9]\d{0,8})?$/, 'numero deve ser de 1 a 999999999'), z.number().int().min(1).max(999999999)]).optional(),
  cfop: z.string().regex(/^\d{4}$/, 'CFOP deve ter 4 digitos'),
  naturezaOperacao: z.string().optional(),
  inicioPrestacao: schemaLocal.optional(),
  terminoPrestacao: schemaLocal.optional(),
  // Valor total da prestacao (vTPrest)
  valorTotal: z.number().nonnegative().max(VALOR_MAXIMO),
  // Valor a receber (vRec). Se omitido, igual ao valorTotal.
  valorReceber: z.number().nonnegative().max(VALOR_MAXIMO).optional(),
  componentes: z.array(z.object({ nome: z.string().min(1), valor: z.number().nonnegative().max(VALOR_MAXIMO) })).optional(),
  icms: z
    .object({
      // 00, 20 (exige pRedBC), 40, 41, 51, 60, 90 ou SN (Simples Nacional). Outro valor -> 215.
      cst: z.string().optional(),
      pRedBC: z.number().positive().max(100).optional(),
      vBC: z.number().nonnegative().max(VALOR_MAXIMO).optional(),
      pICMS: z.number().nonnegative().max(100).optional(),
      vICMS: z.number().nonnegative().max(VALOR_MAXIMO).optional(),
    })
    .optional(),
  carga: z
    .object({
      valorCarga: z.number().nonnegative().max(VALOR_MAXIMO).optional(),
      produtoPredominante: z.string().optional(),
      pesoKg: z.number().nonnegative().max(99999999999).optional(),
    })
    .optional(),
  documentos: z
    .array(
      z.object({
        tipo: z.enum(['NFE', 'CTE', 'NF', 'OUTROS']),
        chave: z.string().optional(),
        numero: z.string().optional(),
        // So para NF em papel e outros documentos (grupos infNF/infOutros do XML).
        serie: z.string().optional(),
        dataEmissao: z.string().date().optional(),
        valor: z.number().nonnegative().max(VALOR_MAXIMO).optional(),
        cfop: z.string().regex(/^\d{4}$/).optional(),
        // Unidade de carga = container (tpUnidCarga=1). idUnidCarga = numero do
        // container; lacres = numeros dos lacres.
        containers: z.array(z.object({ numero: z.string(), lacres: z.array(z.string()).optional() })).optional(),
        // Unidade de transporte (carreta/reboque). tipo: 1=Rodoviario Tracao
        // 2=Rodoviario Reboque 3=Navio 4=Balsa 5=Aeronave 6=Vagao 7=Outros.
        unidadeTransporte: z.object({ tipo: z.string().regex(/^[1-7]$/).optional(), id: z.string(), lacres: z.array(z.string()).optional() }).optional(),
      }),
    )
    .optional(),
  // RNTRC da ANTT (modal rodoviario): 8 digitos ou "ISENTO". Fora disso -> 580.
  rntrc: z.string().optional(),
  observacoes: z.string().optional(),
  // Obrigatoria para Complemento (1), Anulacao (2) e Substituto (3).
  chaveReferenciada: z.string().optional(),
  alteraTomador: z.boolean().optional().describe('Substituto (tpCTe 3) que troca o tomador do original (indAlteraToma)'),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export const schemaEmitirCte = camposCte
  .refine((d) => d.tomador !== 'outros' || d.tomadorOutros, {
    message: 'tomador "outros" (toma4) exige o grupo tomadorOutros',
    path: ['tomadorOutros'],
  })
  .refine((d) => d.tpCTe === '0' || (d.chaveReferenciada && limparDocumento(d.chaveReferenciada).length === 44), {
    message: 'CT-e do tipo Complemento/Anulacao/Substituto exige chaveReferenciada de 44 digitos',
    path: ['chaveReferenciada'],
  })

export type DadosEmitirCte = z.infer<typeof schemaEmitirCte>

// ── CT-e Simplificado (NT 2024.002): varias entregas para um unico tomador ──
const schemaMunicipio = z.object({ codMunicipio: z.string().regex(/^\d{7}$/, 'codMunicipio deve ter 7 digitos (IBGE)'), municipio: z.string().trim().min(2) })
const valor = z.number().nonnegative().max(VALOR_MAXIMO)

export const schemaEmitirCteSimplificado = z
  .object({
    ...camposCte.pick({ emitente: true, indIEToma: true, serie: true, numero: true, cfop: true, naturezaOperacao: true, icms: true, rntrc: true, observacoes: true, _simular: true }).shape,
    tpCTe: z.enum(['5', '6']).default('5').describe('5 = CT-e Simplificado, 6 = Substituicao do CT-e Simplificado'),
    tpServico: z.enum(['0', '1', '2']).default('0').describe('0 = Normal, 1 = Subcontratacao, 2 = Redespacho'),
    tomador: schemaParticipante,
    papelTomador: z.enum(['remetente', 'expedidor', 'recebedor', 'destinatario', 'outros']).default('remetente').describe('Papel do tomador na prestacao (tag toma)'),
    ufInicio: z.string().length(2).optional().describe('Se omitida, a UF do municipio de origem da primeira entrega'),
    ufFim: z.string().length(2).optional().describe('Se omitida, a UF do municipio de destino da primeira entrega'),
    carga: z.object({ valorCarga: valor, produtoPredominante: z.string().optional(), pesoKg: z.number().nonnegative().max(99999999999).optional() }),
    entregas: z
      .array(
        z.object({
          origem: schemaMunicipio,
          destino: schemaMunicipio,
          valor: valor.describe('Valor da prestacao desta entrega (vPrest). O total do CT-e e a soma'),
          valorReceber: valor.optional(),
          componentes: z.array(z.object({ nome: z.string().min(1), valor })).optional(),
          nfes: z.array(z.string()).optional().describe('Chaves das NF-e transportadas (servico Normal)'),
          ctesAnteriores: z
            .array(z.object({ chave: z.string(), tpPrest: z.enum(['1', '2']).default('1').describe('1 = total, 2 = parcial'), nfes: z.array(z.string()).optional().describe('NF-e da prestacao parcial') }))
            .optional()
            .describe('CT-e anteriores (Subcontratacao e Redespacho)'),
        }),
      )
      .min(1)
      .max(990),
    chaveReferenciada: z.string().optional().describe('CT-e Simplificado substituido (tpCTe 6)'),
    alteraTomador: z.boolean().optional().describe('indAlteraToma: a substituicao troca o tomador'),
  })
  .refine((d) => d.tpCTe === '5' || (d.chaveReferenciada && limparDocumento(d.chaveReferenciada).length === 44), {
    message: 'Substituicao do CT-e Simplificado exige chaveReferenciada de 44 digitos',
    path: ['chaveReferenciada'],
  })
export type DadosEmitirCteSimplificado = z.infer<typeof schemaEmitirCteSimplificado>

export const schemaCancelarCte = z.object({
  chaveAcesso: z.string().min(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export type DadosCancelarCte = z.infer<typeof schemaCancelarCte>

// ── Eventos (MOC CT-e 4.00, Visao Geral, item 6) ──
// Tamanho de texto fora do leiaute nao da 400: e a rejeicao 630, como na SEFAZ.
const baseEvento = z.object({
  chaveAcesso: z.string().min(44),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export const dataHora = z.string().datetime({ offset: true })

export const schemaCartaCorrecao = baseEvento.extend({
  correcoes: z.array(
    z.object({
      grupo: z.string().describe('Tag do grupo alterado (ex.: compl)'),
      campo: z.string().describe('Tag do campo alterado (ex.: xObs)'),
      valor: z.string().describe('Novo conteudo do campo'),
      item: z.number().int().optional().describe('nroItemAlterado (1 a 99), quando o grupo se repete'),
    }),
  ),
})
export type DadosCartaCorrecao = z.infer<typeof schemaCartaCorrecao>

const protocoloCte = z.string().optional().describe('Protocolo de autorizacao do CT-e. Se informado e diferente do real -> 222')
export const schemaComprovanteEntrega = baseEvento
  .extend({
    protocolo: protocoloCte,
    recebedor: z.object({ nome: z.string(), documento: z.string().describe('Documento de quem recebeu (nDoc, 2 a 20 caracteres)') }),
    dataHoraEntrega: dataHora.optional().describe('Se omitida, vale o momento do registro'),
    imagemBase64: z.string().min(1).optional().describe('Imagem do comprovante. So o hash dela vai para o evento'),
    hashEntrega: z.string().optional().describe('Hash SHA-1 em Base64 ja calculado (28 caracteres), no lugar da imagem'),
    dataHoraHash: dataHora.optional().describe('Se omitida, vale o momento do registro'),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    nfes: z.array(z.string()).optional().describe('Chaves das NF-e entregues (obrigatorias no servico Normal com NF-e)'),
  })
  .refine((d) => d.imagemBase64 || d.hashEntrega, { message: 'Informe imagemBase64 ou hashEntrega', path: ['imagemBase64'] })
export type DadosComprovanteEntrega = z.infer<typeof schemaComprovanteEntrega>

const protocoloEvento = z.string().describe('Protocolo (15 digitos) do evento a cancelar')
export const schemaCancelarComprovante = baseEvento.extend({ protocolo: protocoloCte, protocoloEvento })
export type DadosCancelarComprovante = z.infer<typeof schemaCancelarComprovante>

const documentoTomador = z.string().describe('CNPJ/CPF do tomador do servico, autor do evento')
export const schemaDesacordo = baseEvento.extend({ documentoTomador, observacao: z.string().describe('Motivo do desacordo (15 a 255 caracteres)') })
export type DadosDesacordo = z.infer<typeof schemaDesacordo>
export const schemaCancelarDesacordo = baseEvento.extend({ documentoTomador, protocoloEvento })
export type DadosCancelarDesacordo = z.infer<typeof schemaCancelarDesacordo>

// ── Status do servico ──
export const schemaConsultaStatusCte = z.object({
  uf: z.string().toUpperCase().refine((uf) => CODIGO_UF[uf], 'UF inexistente').optional().describe('UF consultada (padrao SP)'),
  _simular: z.string().optional().describe('Forca um cStat do catalogo (ex.: 108, 109)'),
})
export type DadosConsultaStatusCte = z.infer<typeof schemaConsultaStatusCte>
export const schemaRespostaStatusCte = z.object({
  sucesso: z.boolean().describe('false quando o servico esta paralisado'),
  cstat: z.string(),
  mensagem: z.string().describe('xMotivo'),
  cUF: z.string(),
  dhRecbto: z.string(),
  xml: z.string().describe('retConsStatServCTe no leiaute oficial'),
  aviso: z.string(),
})
