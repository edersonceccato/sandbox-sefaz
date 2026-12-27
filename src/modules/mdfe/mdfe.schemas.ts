// ─────────────────────────────────────────────
// Schemas de validacao estrutural do MDF-e (Zod) - formato rico.
// Vincula os CT-e/NF-e transportados e carrega dados de veiculo,
// condutor, CIOT, vale-pedagio e seguros (como no MDF-e real).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'
import { CODIGO_UF } from '../../shared/utils/uf'
import { limparDocumento } from '../../shared/utils/validadores'
import { textoSefaz } from '../../shared/xml/mdfe.xml'

const schemaProprietario = z.object({
  documento: z.string().optional(),
  rntrc: z.string().optional(),
  nome: z.string().optional(),
  ie: z.string().optional(),
  uf: z.string().optional(),
  tipo: z.enum(['0', '1', '2']).optional(), // tpProp: 0=TAC Agregado 1=TAC Independente 2=Outros
})
const schemaCondutor = z.object({ nome: z.string().optional(), cpf: z.string().optional() })
const pesoVeiculo = z.number().int().min(0).max(999999).optional() // kg, ate 6 digitos no leiaute
const tipoCarroceria = z.enum(['00', '01', '02', '03', '04', '05']).optional()

// Pagamento do frete (infPag): obrigatorio na carga lotacao, isto e, quando o
// prestador transporta um unico documento (302, NT 2025.001).
const valorPositivo = z.number().positive().max(9999999999999.99)
const schemaPagamento = z.object({
  nome: z.string().min(2).optional(),
  documento: z.string().min(11), // CNPJ/CPF do responsavel pelo pagamento
  // tpComp: 01=Vale Pedagio 02=Impostos 03=Despesas 04=Frete 99=Outros
  componentes: z.array(z.object({ tipo: z.enum(['01', '02', '03', '04', '99']), valor: valorPositivo, descricao: z.string().min(2).optional() })).min(1),
  valorContrato: valorPositivo,
  indicador: z.enum(['0', '1']), // indPag: 0=A vista 1=A prazo
  adiantamento: valorPositivo.optional(),
  parcelas: z.array(z.object({ numero: z.string().optional(), vencimento: z.string().date(), valor: valorPositivo })).optional(),
  // Dados bancarios: banco + agencia, OU CNPJ da IPEF, OU chave PIX.
  banco: z
    .object({ codBanco: z.string().min(3).max(5).optional(), codAgencia: z.string().min(1).max(10).optional(), cnpjIpef: z.string().optional(), pix: z.string().min(2).max(60).optional() })
    .refine((b) => (b.codBanco && b.codAgencia) || b.cnpjIpef || b.pix, 'Informe codBanco e codAgencia, cnpjIpef ou pix'),
})

const camposEmitirMdfe = z.object({
  emitente: schemaParticipante,
  // tpEmit: 1=Prestador de servico de transporte 2=Carga propria 3=Prestador que emitira CT-e globalizado.
  // Se omitido: 2 quando so ha NF-e nos documentos, senao 1.
  tipoEmitente: z.enum(['1', '2', '3']).optional(),
  // tpTransp: 1=ETC 2=TAC 3=CTC. Se omitido, sai do documento do proprietario (CPF=2, CNPJ=1).
  tipoTransportador: z.enum(['1', '2', '3']).optional(),
  serie: z.union([z.string(), z.number()]).default('1'),
  // Opcional: se nao informado, o servidor atribui o proximo numero (auto-incremento).
  numero: z.union([z.string(), z.number()]).optional(),
  modal: z.enum(['1', '2', '3', '4']).default('1'), // 1=Rodoviario 2=Aereo 3=Aquaviario 4=Ferroviario
  ufInicio: z.string().length(2),
  ufFim: z.string().length(2),
  municipioCarregamento: z.object({ codMunicipio: z.string().optional(), municipio: z.string().optional() }).optional(),
  percurso: z.array(z.string().length(2)).optional(), // UFs de percurso
  // indCarregaPosterior: carga propria que coleta ao longo do percurso. Emita sem documentos
  // e inclua as NF-e depois, em POST /mdfe/incluir-dfe.
  carregamentoPosterior: z.boolean().optional(),
  // Documentos transportados (pelo menos 1, salvo no carregamento posterior).
  documentos: z
    .array(
      z.object({
        tipo: z.enum(['CTE', 'NFE']),
        chave: z.string().min(44),
        codMunDescarga: z.string().optional(),
        municipioDescarga: z.string().optional(),
      }),
    )
    .default([]),
  veiculo: z
    .object({
      placa: z.string().optional(),
      renavam: z.string().optional(),
      tara: pesoVeiculo,
      uf: z.string().length(2).optional(),
      tipoRodado: z.enum(['01', '02', '03', '04', '05', '06']).optional(), // 03=Cavalo mecanico; padrao 06=Outros
      tipoCarroceria, // padrao 00=Nao aplicavel
      condutor: schemaCondutor.optional(),
      condutores: z.array(schemaCondutor).optional(), // demais condutores (ate 10 no total)
      proprietario: schemaProprietario.optional(),
    })
    .optional(),
  reboques: z
    .array(
      z.object({
        placa: z.string(),
        renavam: z.string().optional(),
        tara: pesoVeiculo,
        capacidadeKg: pesoVeiculo,
        uf: z.string().length(2).optional(),
        tipoCarroceria,
        proprietario: schemaProprietario.optional(),
      }),
    )
    .max(3)
    .optional(),
  rntrc: z.string().optional(),
  // Vinculo com um CIOT/Vale-Pedagio JA EMITIDOS neste sandbox: informe o
  // numero do CIOT / codigo do VPO. O service busca no banco e preenche os
  // grupos infANTT (infCIOT / valePed). Se nao referenciar, sai EM BRANCO.
  ciotRef: z.string().optional(),
  valePedagioRef: z.string().optional(),
  // Preenchimento manual (avancado) - so use se nao quiser referenciar.
  ciot: z.string().optional(),
  valePedagio: z
    .object({ cnpjFornecedor: z.string().optional(), cnpjPagador: z.string().optional(), numeroCompra: z.string().optional(), valor: z.number().optional(), categoria: z.string().optional(), tipo: z.enum(['01', '04']).optional() })
    .optional(),
  contratante: z.object({ nome: z.string().optional(), documento: z.string().optional() }).optional(),
  seguros: z.array(z.object({ seguradora: z.string().optional(), cnpj: z.string().optional(), apolice: z.string().optional(), averbacao: z.string().optional() })).optional(),
  produtoPredominante: z.string().optional(),
  ncm: z.string().optional(),
  // Carga lotacao (um unico documento): CEP de carregamento e de descarregamento (726).
  lotacao: z.object({ cepCarregamento: z.string(), cepDescarregamento: z.string() }).optional(),
  pagamento: schemaPagamento.optional(),
  valorCarga: z.number().nonnegative().max(9999999999999.99).optional(),
  pesoKg: z.number().nonnegative().max(99999999999).optional(),
  inicioViagem: z.string().datetime().optional(),
  observacoes: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosEmitirMdfe = z.infer<typeof camposEmitirMdfe>

const siglaUfValida = (uf: string) => uf.toUpperCase() === 'EX' || uf.toUpperCase() in CODIGO_UF

// Campos que o schema XML oficial (mdfeTiposBasico_v3.00.xsd) exige: sem eles o
// mdfeProc sairia invalido. Nao se aplica quando a resposta e forcada (_simular)
// nem quando faltam os documentos (rejeicao fiscal 616).
export const schemaEmitirMdfe = camposEmitirMdfe.superRefine((d, ctx) => {
  if ((d._simular !== undefined && d._simular !== '') || (d.documentos.length === 0 && !d.carregamentoPosterior)) return
  const erro = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })

  for (const campo of ['logradouro', 'numero', 'bairro', 'codMunicipio', 'municipio', 'uf'] as const) {
    if (!d.emitente.endereco?.[campo]?.trim()) erro(['emitente', 'endereco', campo], 'Obrigatorio no leiaute do MDF-e (enderEmit)')
  }
  for (const campo of ['codMunicipio', 'municipio'] as const) {
    if (!d.municipioCarregamento?.[campo]?.trim()) erro(['municipioCarregamento', campo], 'Obrigatorio no leiaute do MDF-e (infMunCarrega)')
  }
  d.documentos.forEach((doc, i) => {
    if (!doc.codMunDescarga?.trim()) erro(['documentos', i, 'codMunDescarga'], 'Obrigatorio no leiaute do MDF-e (infMunDescarga)')
    if (!doc.municipioDescarga?.trim()) erro(['documentos', i, 'municipioDescarga'], 'Obrigatorio no leiaute do MDF-e (infMunDescarga)')
  })
  if (!/^(0|[1-9]\d{0,2})$/.test(String(d.serie))) erro(['serie'], 'Serie deve ser de 0 a 999, sem zeros a esquerda')
  if (d.numero !== undefined && String(d.numero).trim() !== '' && !/^[1-9]\d{0,8}$/.test(String(d.numero))) erro(['numero'], 'Numero deve ser de 1 a 999999999')
  if (!siglaUfValida(d.ufInicio)) erro(['ufInicio'], 'UF inexistente')
  if (!siglaUfValida(d.ufFim)) erro(['ufFim'], 'UF inexistente')
  d.percurso?.forEach((uf, i) => { if (!siglaUfValida(uf)) erro(['percurso', i], 'UF inexistente') })
  for (const campo of ['cepCarregamento', 'cepDescarregamento'] as const) {
    if (d.lotacao && d.lotacao[campo].replace(/\D/g, '').length !== 8) erro(['lotacao', campo], 'CEP deve ter 8 digitos')
  }
  if (d.ncm && !/^(\d{2}|\d{8})$/.test(d.ncm)) erro(['ncm'], 'NCM deve ter 2 ou 8 digitos')
})

export const schemaCancelarMdfe = z.object({
  chaveAcesso: z.string().min(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosCancelarMdfe = z.infer<typeof schemaCancelarMdfe>

export const schemaEncerrarMdfe = z.object({
  chaveAcesso: z.string().min(44),
  ufEncerramento: z.string().length(2).optional(),
  municipioEncerramento: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosEncerrarMdfe = z.infer<typeof schemaEncerrarMdfe>

const texto2 = z.string().refine((v) => textoSefaz(v, 60).length >= 2, 'Informe ao menos 2 caracteres')
export const schemaIncluirCondutorMdfe = z.object({
  chaveAcesso: z.string().min(44),
  condutor: z.object({
    nome: texto2,
    cpf: z.string(),
  }),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosIncluirCondutorMdfe = z.infer<typeof schemaIncluirCondutorMdfe>

const codigoMunicipio = z.string().refine((v) => v.replace(/\D/g, '').length === 7, 'Codigo IBGE deve ter 7 digitos')
export const schemaIncluirDfeMdfe = z.object({
  chaveAcesso: z.string().min(44),
  municipioCarregamento: z.object({ codMunicipio: codigoMunicipio, municipio: texto2 }),
  // So NF-e: o leiaute do evento nao aceita CT-e.
  documentos: z.array(z.object({ chave: z.string().min(44), codMunDescarga: codigoMunicipio, municipioDescarga: texto2 })).min(1),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosIncluirDfeMdfe = z.infer<typeof schemaIncluirDfeMdfe>

const simularConsulta = z.string().optional().describe('Forca um cStat do catalogo do MDF-e')

export const schemaConsultaNaoEncerrados = z.object({
  documento: z
    .string()
    .refine((doc) => [11, 14].includes(limparDocumento(doc).length), 'Informe um CNPJ (14) ou CPF (11 digitos)')
    .describe('CNPJ ou CPF do emitente, com ou sem mascara'),
  _simular: simularConsulta,
})
export type DadosConsultaNaoEncerrados = z.infer<typeof schemaConsultaNaoEncerrados>

export const schemaConsultaStatus = z.object({ _simular: simularConsulta })

// Respostas das consultas: os campos do retorno oficial, mais o XML.
const camposRetornoConsulta = z.object({
  sucesso: z.boolean().describe('false quando a consulta foi rejeitada ou o servico esta paralisado'),
  cstat: z.string(),
  mensagem: z.string().describe('xMotivo'),
  cUF: z.string().describe('UF que atendeu a solicitacao (43 = SVRS)'),
  xml: z.string().describe('XML de retorno no leiaute oficial'),
  aviso: z.string(),
})
export const schemaRespostaStatusMdfe = camposRetornoConsulta.extend({ dhRecbto: z.string() })
export const schemaRespostaNaoEncerrados = camposRetornoConsulta.extend({
  infMDFe: z.array(z.object({ chMDFe: z.string(), nProt: z.string() })).describe('MDF-e autorizados e ainda nao encerrados, do mais antigo ao mais novo'),
})
