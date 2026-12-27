// ─────────────────────────────────────────────
// Schemas de validacao estrutural da NF-e (Zod) - formato rico.
// Aceita itens (produtos); se nao vierem, o service cria 1 item com o total.
// Os limites de tamanho sao os do schema XML oficial (leiaute 4.00).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { CODIGO_UF } from '../../shared/utils/uf'
import { schemaParticipante } from '../../shared/schemas/comuns'
import { schemaImpostos, schemaTotais } from './nfe.impostos'

const texto = (max: number) => z.string().trim().min(1).max(max)
// 11 inteiros: limite do valor unitario (11v10), que tambem recebe o total quando so ele e informado.
const valor = z.number().nonnegative().max(99999999999)

const schemaItem = z.object({
  codigo: texto(60).optional(),
  descricao: texto(120),
  ncm: z.string().optional(),
  cest: z.string().regex(/^\d{2}\.?\d{3}\.?\d{2}$/).optional(), // exigido com ST
  origem: z.enum(['0', '1', '2', '3', '4', '5', '6', '7', '8']).default('0'), // orig: 0=Nacional 1=Estrangeira...
  cfop: z.string().regex(/^\d\.?\d{3}$/).optional(),
  unidade: texto(6).optional(),
  quantidade: z.number().nonnegative().max(99999999999).optional(),
  valorUnitario: z.number().nonnegative().max(99999999999).optional(),
  valorTotal: valor.optional(),
  frete: valor.default(0),
  seguro: valor.default(0),
  desconto: valor.default(0),
  outrasDespesas: valor.default(0),
  // Opcional para o Simples (sai CSOSN 102); obrigatorio para CRT 2 e 3.
  impostos: schemaImpostos.optional(),
})

export const schemaEmitirNfe = z.object({
  emitente: schemaParticipante.extend({
    crt: z.enum(['1', '2', '3']).default('1'), // 1=Simples Nacional 2=Simples com excesso de sublimite 3=Regime normal
  }),
  destinatario: schemaParticipante,
  naturezaOperacao: texto(60).default('VENDA DE MERCADORIA'),
  serie: z.union([z.string().regex(/^\d{1,3}$/), z.number().int().min(0).max(999)]).default('1'),
  // Opcional: se nao informado, o servidor atribui o proximo numero (auto-incremento).
  numero: z.union([z.string().regex(/^(0*[1-9]\d{0,8})?$/), z.number().int().min(1).max(999999999)]).optional(),
  finNFe: z.enum(['1', '2', '3', '4']).default('1'), // 1=Normal 2=Complementar 3=Ajuste 4=Devolucao
  tpNF: z.enum(['0', '1']).default('1'), // 0=Entrada 1=Saida
  // 1=Interna 2=Interestadual. Sem ele, sai da UF do emitente x destinatario.
  idDest: z.enum(['1', '2']).optional(),
  indFinal: z.enum(['0', '1']).default('1'), // 0=Normal (revenda, industria) 1=Consumidor final
  // modFrete: 0=Emitente 1=Destinatario 2=Terceiros 3=Proprio emitente 4=Proprio destinatario 9=Sem frete
  modalidadeFrete: z.enum(['0', '1', '2', '3', '4', '9']).optional(),
  itens: z.array(schemaItem).max(990).optional(),
  // Opcional: os totais saem da soma dos itens; os informados sao conferidos (rejeicoes 531 a 538...).
  totais: schemaTotais.optional(),
  valorTotal: valor, // vNF = produtos - desconto + ST + frete + seguro + outras despesas + IPI
  chaveReferenciada: z.string().optional(),
  informacoesComplementares: z.string().max(5000).optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})

export type DadosEmitirNfe = z.infer<typeof schemaEmitirNfe>

export const schemaCancelarNfe = z.object({
  chaveAcesso: z.string().min(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosCancelarNfe = z.infer<typeof schemaCancelarNfe>

// ── Eventos ──
// Tamanho errado nos textos nao e erro 400: o evento volta 493 (schema do evento), como na SEFAZ.
const baseEvento = z.object({
  chaveAcesso: z.string().min(44),
  _simular: z.union([z.string(), z.number()]).optional(),
})
const dataHora = z.string().datetime({ offset: true })

export const schemaCartaCorrecaoNfe = baseEvento.extend({
  correcao: z.string().describe('Texto livre, de 15 a 1000 caracteres. Substitui as cartas anteriores'),
})
export type DadosCartaCorrecaoNfe = z.infer<typeof schemaCartaCorrecaoNfe>

export const schemaComprovanteEntregaNfe = baseEvento
  .extend({
    recebedor: z.object({ nome: z.string(), documento: z.string().describe('Documento de quem recebeu (nDoc, 2 a 20 caracteres)') }),
    dataHoraEntrega: dataHora.optional().describe('Se omitida, vale o momento do registro'),
    imagemBase64: z.string().min(1).optional().describe('Imagem do comprovante. So o hash dela vai para o evento'),
    hashComprovante: z.string().optional().describe('Hash SHA-1 em Base64 ja calculado (28 caracteres), no lugar da imagem'),
    dataHoraHash: dataHora.optional().describe('Se omitida, vale o momento do registro'),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .refine((d) => d.imagemBase64 || d.hashComprovante, { message: 'Informe imagemBase64 ou hashComprovante', path: ['imagemBase64'] })
export type DadosComprovanteEntregaNfe = z.infer<typeof schemaComprovanteEntregaNfe>

export const schemaCancelarEntregaNfe = baseEvento.extend({
  protocoloEvento: z.string().describe('Protocolo (15 digitos) do comprovante de entrega a cancelar'),
})
export type DadosCancelarEntregaNfe = z.infer<typeof schemaCancelarEntregaNfe>

export const schemaManifestacaoNfe = baseEvento.extend({
  documentoDestinatario: z.string().min(11).describe('CNPJ ou CPF do destinatario da nota, autor do evento'),
  tipo: z.enum(['ciencia', 'confirmacao', 'desconhecimento', 'naoRealizada']).describe('Eventos 210210, 210200, 210220 e 210240'),
  justificativa: z.string().optional().describe('Obrigatoria em naoRealizada (15 a 255 caracteres), opcional em desconhecimento'),
})
export type DadosManifestacaoNfe = z.infer<typeof schemaManifestacaoNfe>

// ── Inutilizacao de numeracao (NF-e e NFC-e) ──
const numeroNota = z.number().int().min(1).max(999999999)
export const schemaInutilizar = z.object({
  cnpj: z.string().min(14).describe('CNPJ do emitente'),
  uf: z.string().toUpperCase().refine((uf) => CODIGO_UF[uf], 'UF inexistente'),
  ano: z.number().int().min(0).max(99).optional().describe('Ano da numeracao, com 2 digitos. Se omitido, o ano atual'),
  serie: z.union([z.string().regex(/^\d{1,3}$/), z.number().int().min(0).max(999)]).default('1'),
  numeroInicial: numeroNota,
  numeroFinal: numeroNota.describe('Igual ao inicial para inutilizar um numero so'),
  justificativa: z.string().describe('De 15 a 255 caracteres'),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosInutilizar = z.infer<typeof schemaInutilizar>
export const schemaRespostaInutilizacao = z.object({
  sucesso: z.boolean(),
  cstat: z.string().describe('102 = Inutilizacao de numero homologado'),
  mensagem: z.string(),
  protocolo: z.string().optional(),
  xml: z.string().optional().describe('ProcInutNFe no leiaute oficial'),
  aviso: z.string(),
})

// ── Status do servico ──
export const schemaConsultaStatusNfe = z.object({
  uf: z.string().toUpperCase().refine((uf) => CODIGO_UF[uf], 'UF inexistente').default('SP').describe('UF consultada'),
  _simular: z.string().optional().describe('Forca um cStat do catalogo (ex.: 108, 109)'),
})
export const schemaRespostaStatusNfe = z.object({
  sucesso: z.boolean().describe('false quando o servico esta paralisado'),
  cstat: z.string(),
  mensagem: z.string().describe('xMotivo'),
  cUF: z.string(),
  dhRecbto: z.string(),
  xml: z.string().describe('retConsStatServ no leiaute oficial'),
  aviso: z.string(),
})
