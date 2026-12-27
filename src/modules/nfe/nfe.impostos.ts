// ─────────────────────────────────────────────
// Impostos da NF-e e da NFC-e, por item: calculo e rejeicoes.
// ICMS (com ST e DIFAL), IPI, PIS, COFINS e IBS/CBS. O que o payload nao traz e
// calculado aqui; o que ele traz e conferido como a SEFAZ confere.
// Fontes:
//  - MOC 7.0, Anexo I (grupos N, NA, O, Q, S, W): https://dfe-portal.svrs.rs.gov.br/NFE/Documentos
//  - NT 2025.002 v1.62 (grupos UB e W), publicada em 12/2026
//  - NT 2023.003 v1.40 (CFOP da NFC-e)
//  - Base do IBS/CBS: LC 214/2025, art. 12, par. 2
//  - Aliquota da CBS de 2027 e adiamento da cobranca para 01/03/2027: comunicado RFB/CGIBS de 23/12/2026
//    https://cgibs.gov.br/comite-gestor-do-ibs-e-receita-federal-emitem-comunicado-conjunto-sobre-adiamento-da-reforma-tributaria
//    e Ato Conjunto RFB/CGIBS 27/2026
// ─────────────────────────────────────────────

import { z } from 'zod'
import { CFOPS_REMESSA, CFOPS_RETORNO } from '../../catalogos/nfe-cfop'
import { CCLASSTRIB, CST_IBSCBS } from '../../catalogos/nfe-classtrib'
import { BadRequest } from '../../shared/erros/erros-http'

// Arredonda para 2 casas sem o erro binario do JS (1.005 -> 1.01).
export function arred(v: number): number {
  return Math.round(Number((v * 100).toPrecision(15))) / 100
}

// ── IBS/CBS por data de emissao ──
// Unico lugar para mexer quando sair nova aliquota ou novo adiamento.
const IBSCBS_2026 = { pIBSUF: 0.1, pIBSMun: 0, pCBS: 0.9 }
const IBSCBS_2027 = { pIBSUF: 0.05, pIBSMun: 0.05, pCBS: 10.4 }
const VIGENCIAS_IBSCBS = [
  // Homologacao aceita as de 2027 ja em 2026 (UB18-10, UB37-10 e UB56-10, excecoes de teste).
  { ate: '2026-12-31', padrao: IBSCBS_2026, aceitas: [IBSCBS_2026, IBSCBS_2027] },
  // O comunicado pede o destaque com as aliquotas reais; as de 2026 ainda passam (excecoes 4 e 7).
  { ate: '2027-02-28', padrao: IBSCBS_2027, aceitas: [IBSCBS_2026, IBSCBS_2027] },
  // ponytail: a CBS de 2028 em diante ainda nao foi publicada; repete a de 2027.
  { ate: '9999-12-31', padrao: IBSCBS_2027, aceitas: [IBSCBS_2027] },
]
// Ate a vespera, IBS e CBS sao so informativos e nao entram no total da nota.
const INICIO_COBRANCA_IBSCBS = '2027-03-01'
const vigenciaIbsCbs = (data: string) => VIGENCIAS_IBSCBS.find((v) => data <= v.ate)!

// ── Payload (nomes das tags oficiais) ──
const valor = z.number().nonnegative().max(99999999999)
const aliquota = z.number().nonnegative().max(100)
const positiva = z.number().positive().max(999)

const schemaIcms = z.object({
  cst: z.enum(['00', '10', '20', '30', '40', '41', '50', '51', '60', '70', '90']).optional(),
  csosn: z.enum(['101', '102', '103', '201', '202', '203', '300', '400', '500', '900']).optional(),
  modBC: z.enum(['0', '1', '2', '3']).optional(), // padrao 3 = valor da operacao
  pRedBC: z.number().positive().max(100).optional(),
  vBC: valor.optional(),
  pICMS: aliquota.optional(),
  vICMS: valor.optional(),
  // Diferimento (CST 51)
  vICMSOp: valor.optional(),
  pDif: aliquota.optional(),
  vICMSDif: valor.optional(),
  // Substituicao tributaria
  modBCST: z.enum(['0', '1', '2', '3', '4', '5', '6']).optional(), // padrao 4 (MVA) ou 6 (valor da operacao)
  pMVAST: positiva.optional(),
  pRedBCST: z.number().positive().max(100).optional(),
  vBCST: valor.optional(),
  pICMSST: aliquota.optional(),
  vICMSST: valor.optional(),
  // ST retida antes (CST 60 / CSOSN 500)
  vBCSTRet: valor.optional(),
  pST: positiva.optional(),
  vICMSSubstituto: valor.optional(),
  vICMSSTRet: valor.optional(),
  // Credito do Simples Nacional (CSOSN 101, 201 e 900)
  pCredSN: aliquota.optional(),
  vCredICMSSN: valor.optional(),
})
const cstPisCofins = z.string().regex(/^(0[1246789]|49|5[0-6]|6[0-7]|7[0-5]|9[89])$/, 'CST invalido (o 03, por quantidade, nao e simulado)')

export const schemaImpostos = z.object({
  icms: schemaIcms.optional(),
  ipi: z
    .object({
      cst: z.enum(['00', '01', '02', '03', '04', '05', '49', '50', '51', '52', '53', '54', '55', '99']),
      cEnq: z.string().regex(/^\d{3}$/).default('999'),
      vBC: valor.optional(),
      pIPI: aliquota.optional(),
      vIPI: valor.optional(),
    })
    .optional(),
  pis: z.object({ cst: cstPisCofins, vBC: valor.optional(), pPIS: aliquota.optional(), vPIS: valor.optional() }).optional(),
  cofins: z.object({ cst: cstPisCofins, vBC: valor.optional(), pCOFINS: aliquota.optional(), vCOFINS: valor.optional() }).optional(),
  // DIFAL: venda interestadual a consumidor final nao contribuinte.
  icmsUfDest: z
    .object({
      vBCUFDest: valor.optional(),
      pFCPUFDest: positiva.optional(),
      pICMSUFDest: aliquota,
      pICMSInter: z.union([z.literal(4), z.literal(7), z.literal(12)]).optional(),
      vFCPUFDest: valor.optional(),
      vICMSUFDest: valor.optional(),
    })
    .optional(),
  ibsCbs: z
    .object({
      cst: z.string().regex(/^\d{3}$/),
      cClassTrib: z.string().regex(/^\d{6}$/),
      vBC: valor.optional(),
      pIBSUF: aliquota.optional(),
      vIBSUF: valor.optional(),
      pIBSMun: aliquota.optional(),
      vIBSMun: valor.optional(),
      vIBS: valor.optional(),
      pCBS: aliquota.optional(),
      vCBS: valor.optional(),
    })
    .optional(),
})
type Impostos = z.infer<typeof schemaImpostos>

// Item como sai do payload, com os valores ja resolvidos.
export interface BaseItem {
  cfop: string
  valorTotal: number
  origem: string
  cest?: string
  frete: number
  seguro: number
  desconto: number
  outrasDespesas: number
}
export type Icms = NonNullable<Impostos['icms']>
export interface ImpostosItem {
  icms: Icms
  ipi?: { cst: string; cEnq: string; vBC?: number; pIPI?: number; vIPI: number }
  pis?: { cst: string; vBC?: number; pPIS?: number; vPIS: number }
  cofins?: { cst: string; vBC?: number; pCOFINS?: number; vCOFINS: number }
  icmsUfDest?: { vBCUFDest: number; pFCPUFDest?: number; pICMSUFDest: number; pICMSInter: number; vFCPUFDest: number; vICMSUFDest: number }
  ibsCbs?: { cst: string; cClassTrib: string; gIBSCBS?: { vBC: number; pRedAliq: number } & Record<'pIBSUF' | 'vIBSUF' | 'pIBSMun' | 'vIBSMun' | 'vIBS' | 'pCBS' | 'vCBS', number> }
  vItem: number // valor do item no total da nota (com IBS/CBS a partir da cobranca)
}
export type ItemComImpostos = BaseItem & ImpostosItem

// O que as regras precisam saber da nota.
export interface ContextoFiscal {
  modelo: '55' | '65'
  crt: '1' | '2' | '3'
  finNFe: string
  tpNF: string
  idDest: string
  indFinal: string
  indIEDest: string // 1=contribuinte 2=isento 9=nao contribuinte
  ufEmit: string
  ufDest: string
  data: string // emissao, AAAA-MM-DD
  chaveReferenciada: string
}

const COM_ICMS_PROPRIO = ['00', '10', '20', '70']
const COM_ST = ['10', '30', '70', '201', '202', '203']
const SUL_SUDESTE = ['PR', 'SC', 'RS', 'SP', 'RJ', 'MG']
const IMPORTADO = ['1', '2', '3', '8']
const IPI_TRIBUTADO = ['00', '49', '50', '99']
export const pisCofinsNaoTributado = (cst: string) => /^0[4-9]$/.test(cst)

// Aliquota interestadual do ICMS (regras N16-04, N16-20 e NA09-30).
function aliquotaInterestadual(ctx: ContextoFiscal, origem: string): 4 | 7 | 12 {
  if (IMPORTADO.includes(origem)) return 4
  return SUL_SUDESTE.includes(ctx.ufEmit) && !SUL_SUDESTE.includes(ctx.ufDest) ? 7 : 12
}

// Campos sem os quais o grupo do schema XML nao fecha: erro 400.
export function exigirImpostos(ctx: ContextoFiscal, informado: Impostos | undefined, i: number): void {
  const falha = (campo: string, regra: string) => {
    throw new BadRequest(`itens.${i}.impostos.${campo}: ${regra}`)
  }
  const { icms, pis, cofins, ibsCbs } = informado ?? {}
  if (ctx.crt !== '1' && !icms) falha('icms', 'obrigatorio para emitente com CRT 2 ou 3')
  if (icms) {
    if (Boolean(icms.cst) === Boolean(icms.csosn)) falha('icms', 'informe cst (CRT 2 ou 3) ou csosn (CRT 1)')
    const codigo = icms.cst ?? icms.csosn!
    if (COM_ICMS_PROPRIO.includes(codigo) && icms.pICMS === undefined) falha('icms.pICMS', `obrigatorio no CST ${codigo}`)
    if (['20', '70'].includes(codigo) && icms.pRedBC === undefined) falha('icms.pRedBC', `obrigatorio no CST ${codigo}`)
    if (COM_ST.includes(codigo) && icms.pICMSST === undefined) falha('icms.pICMSST', `obrigatorio no CST/CSOSN ${codigo}`)
    if (['101', '201'].includes(codigo) && icms.pCredSN === undefined) falha('icms.pCredSN', `obrigatorio no CSOSN ${codigo}`)
    if (['60', '500'].includes(codigo) && icms.vBCSTRet !== undefined && (icms.pST === undefined || icms.vICMSSTRet === undefined)) falha('icms', 'vBCSTRet exige pST e vICMSSTRet')
  }
  if (informado?.ipi && IPI_TRIBUTADO.includes(informado.ipi.cst) && informado.ipi.pIPI === undefined) falha('ipi.pIPI', `obrigatorio no CST ${informado.ipi.cst}`)
  if (pis && !pisCofinsNaoTributado(pis.cst) && pis.pPIS === undefined) falha('pis.pPIS', `obrigatorio no CST ${pis.cst}`)
  if (cofins && !pisCofinsNaoTributado(cofins.cst) && cofins.pCOFINS === undefined) falha('cofins.pCOFINS', `obrigatorio no CST ${cofins.cst}`)

  if (ibsCbs) {
    if (ctx.crt !== '3') falha('ibsCbs', 'o sandbox so simula o grupo IBS/CBS para CRT 3 (o Simples Nacional nao optante pelo regime regular nao destaca)')
    const classe = CCLASSTRIB[ibsCbs.cClassTrib]
    // ponytail: diferimento, monofasia, suspensao, tributacao regular e estorno de credito exigem outros grupos.
    if (classe?.cst === ibsCbs.cst && (classe.grupoExtra || !['000', '200', '410'].includes(classe.cst)) && (ctx.modelo === '55' ? classe.nfe : classe.nfce))
      falha('ibsCbs.cClassTrib', `o sandbox ainda nao simula o ${ibsCbs.cClassTrib} (so os CST 000, 200 e 410, sem grupo complementar)`)
  }
}

// Completa os impostos do item. Valor informado no payload prevalece (e depois e conferido).
export function calcularImpostos(ctx: ContextoFiscal, item: BaseItem, informado: Impostos = {}): ImpostosItem {
  const operacao = arred(item.valorTotal - item.desconto + item.frete + item.seguro + item.outrasDespesas)
  const parte = (base: number, p = 0) => arred((base * p) / 100)

  let ipi: ImpostosItem['ipi']
  if (informado.ipi) {
    const tributado = IPI_TRIBUTADO.includes(informado.ipi.cst)
    const vBC = tributado ? (informado.ipi.vBC ?? operacao) : undefined
    ipi = { ...informado.ipi, vBC, vIPI: tributado ? (informado.ipi.vIPI ?? parte(vBC!, informado.ipi.pIPI)) : 0 }
  }
  const vIPI = ipi?.vIPI ?? 0

  // ICMS: o IPI entra na base quando a venda e para consumidor final (LC 87/1996, art. 13, par. 2).
  const icms: Icms = { ...(informado.icms ?? { csosn: '102' }) }
  const codigo = icms.cst ?? icms.csosn!
  const reduzida = (base: number, p = 0) => arred(base * (1 - p / 100))
  if (COM_ICMS_PROPRIO.includes(codigo) || (['51', '90', '900'].includes(codigo) && icms.pICMS !== undefined)) {
    icms.modBC ??= '3'
    icms.vBC ??= reduzida(operacao + (ctx.indFinal === '1' ? vIPI : 0), icms.pRedBC)
    if (codigo === '51') {
      icms.vICMSOp ??= parte(icms.vBC, icms.pICMS)
      icms.pDif ??= 100
      icms.vICMSDif ??= parte(icms.vICMSOp, icms.pDif)
      icms.vICMS ??= arred(icms.vICMSOp - icms.vICMSDif)
    } else icms.vICMS ??= parte(icms.vBC, icms.pICMS)
  }
  if (COM_ST.includes(codigo) || (['90', '900'].includes(codigo) && icms.pICMSST !== undefined)) {
    icms.modBCST ??= icms.pMVAST ? '4' : '6'
    icms.vBCST ??= reduzida((operacao + vIPI) * (1 + (icms.pMVAST ?? 0) / 100), icms.pRedBCST)
    // No Simples, abate o ICMS proprio presumido pela aliquota da operacao (Res. CGSN 140/2018, art. 28).
    const proprio = icms.csosn ? parte(operacao, icms.pICMS ?? icms.pICMSST) : (icms.vICMS ?? 0)
    icms.vICMSST ??= Math.max(0, arred(parte(icms.vBCST, icms.pICMSST) - proprio))
  }
  if (icms.pCredSN !== undefined) icms.vCredICMSSN ??= parte(operacao, icms.pCredSN)
  const vICMS = icms.vICMS ?? 0
  const vICMSST = icms.vICMSST ?? 0

  let icmsUfDest: ImpostosItem['icmsUfDest']
  if (informado.icmsUfDest) {
    const d = informado.icmsUfDest
    const vBCUFDest = d.vBCUFDest ?? icms.vBC ?? operacao
    const pICMSInter = d.pICMSInter ?? aliquotaInterestadual(ctx, item.origem)
    icmsUfDest = {
      ...d,
      vBCUFDest,
      pICMSInter,
      vFCPUFDest: d.vFCPUFDest ?? parte(vBCUFDest, d.pFCPUFDest),
      // Partilha de 100% para o destino desde 2019 (tag pICMSInterPart).
      vICMSUFDest: d.vICMSUFDest ?? parte(vBCUFDest, Math.max(0, d.pICMSUFDest - pICMSInter)),
    }
  }

  // PIS/COFINS: a base sai sem o ICMS destacado (STF, RE 574.706). No Simples sem dados, CST 07 zerado.
  const basePis = arred(operacao - vICMS)
  const pisInformado = informado.pis ?? (ctx.crt === '1' ? { cst: '07' } : undefined)
  const cofinsInformada = informado.cofins ?? (ctx.crt === '1' ? { cst: '07' } : undefined)
  const pis = pisInformado && (pisCofinsNaoTributado(pisInformado.cst)
    ? { cst: pisInformado.cst, vPIS: 0 }
    : { ...pisInformado, vBC: pisInformado.vBC ?? basePis, vPIS: pisInformado.vPIS ?? parte(pisInformado.vBC ?? basePis, pisInformado.pPIS) })
  const cofins = cofinsInformada && (pisCofinsNaoTributado(cofinsInformada.cst)
    ? { cst: cofinsInformada.cst, vCOFINS: 0 }
    : { ...cofinsInformada, vBC: cofinsInformada.vBC ?? basePis, vCOFINS: cofinsInformada.vCOFINS ?? parte(cofinsInformada.vBC ?? basePis, cofinsInformada.pCOFINS) })

  let ibsCbs: ImpostosItem['ibsCbs']
  if (informado.ibsCbs) {
    const { cst, cClassTrib, ...g } = informado.ibsCbs
    ibsCbs = { cst, cClassTrib }
    // CST 410 (imunidade e nao incidencia) nao leva o gIBSCBS (UB13-20).
    if (cst !== '410') {
      const padrao = vigenciaIbsCbs(ctx.data).padrao
      const pRedAliq = CCLASSTRIB[cClassTrib]?.red ?? 0
      const vBC = g.vBC ?? Math.max(0, arred(operacao - vICMS - (icmsUfDest?.vICMSUFDest ?? 0) - (icmsUfDest?.vFCPUFDest ?? 0) - (pis?.vPIS ?? 0) - (cofins?.vCOFINS ?? 0)))
      const pIBSUF = g.pIBSUF ?? padrao.pIBSUF
      const pIBSMun = g.pIBSMun ?? padrao.pIBSMun
      const pCBS = g.pCBS ?? padrao.pCBS
      const vIBSUF = g.vIBSUF ?? parte(vBC, aliquotaEfetiva(pIBSUF, pRedAliq))
      const vIBSMun = g.vIBSMun ?? parte(vBC, aliquotaEfetiva(pIBSMun, pRedAliq))
      ibsCbs.gIBSCBS = {
        vBC, pRedAliq, pIBSUF, pIBSMun, pCBS, vIBSUF, vIBSMun,
        vIBS: g.vIBS ?? arred(vIBSUF + vIBSMun),
        vCBS: g.vCBS ?? parte(vBC, aliquotaEfetiva(pCBS, pRedAliq)),
      }
    }
  }

  const porFora = ctx.data >= INICIO_COBRANCA_IBSCBS && ibsCbs?.gIBSCBS ? ibsCbs.gIBSCBS.vIBS + ibsCbs.gIBSCBS.vCBS : 0
  return { icms, ipi, pis, cofins, icmsUfDest, ibsCbs, vItem: arred(operacao + vIPI + vICMSST + porFora) }
}

// pAliqEfet: 4 casas, como no leiaute.
export const aliquotaEfetiva = (p: number, pRedAliq: number) => Number((p * (1 - pRedAliq / 100)).toFixed(4))

// ── Totais (grupo W) ──
const zerado = () => ({
  vBC: 0, vICMS: 0, vFCPUFDest: 0, vICMSUFDest: 0, vBCST: 0, vST: 0, vProd: 0, vFrete: 0, vSeg: 0, vDesc: 0, vIPI: 0, vPIS: 0, vCOFINS: 0, vOutro: 0,
  vBCIBSCBS: 0, vIBSUF: 0, vIBSMun: 0, vIBS: 0, vCBS: 0, vItens: 0,
})
export type Totais = ReturnType<typeof zerado> & {
  vNF: number
  temIbsCbs: boolean // algum item tem o grupo IBSCBS
  vNFTot?: number // vItem e vNFTot so saem a partir da cobranca (W60-05 e VB01)
}

export function somarTotais(itens: ItemComImpostos[], data: string): Totais {
  const s = zerado()
  for (const i of itens) {
    const g = i.ibsCbs?.gIBSCBS
    const parcelas: Partial<typeof s> = {
      vBC: i.icms.vBC, vICMS: i.icms.vICMS, vBCST: i.icms.vBCST, vST: i.icms.vICMSST,
      vFCPUFDest: i.icmsUfDest?.vFCPUFDest, vICMSUFDest: i.icmsUfDest?.vICMSUFDest,
      vProd: i.valorTotal, vFrete: i.frete, vSeg: i.seguro, vDesc: i.desconto, vOutro: i.outrasDespesas,
      vIPI: i.ipi?.vIPI, vPIS: i.pis?.vPIS, vCOFINS: i.cofins?.vCOFINS,
      vBCIBSCBS: g?.vBC, vIBSUF: g?.vIBSUF, vIBSMun: g?.vIBSMun, vIBS: g?.vIBS, vCBS: g?.vCBS, vItens: i.vItem,
    }
    for (const [campo, v] of Object.entries(parcelas)) s[campo as keyof typeof s] = arred(s[campo as keyof typeof s] + (v ?? 0))
  }
  const temIbsCbs = itens.some((i) => i.ibsCbs)
  return {
    ...s,
    vNF: arred(s.vProd - s.vDesc + s.vST + s.vFrete + s.vSeg + s.vOutro + s.vIPI), // W16-10
    temIbsCbs,
    vNFTot: temIbsCbs && data >= INICIO_COBRANCA_IBSCBS ? s.vItens : undefined,
  }
}

// Total informado x soma dos itens: a rejeicao de cada campo.
const REJEICAO_TOTAL = {
  vBC: '531', vICMS: '532', vBCST: '533', vST: '534', vProd: '564', vFrete: '535', vSeg: '536', vDesc: '537', vIPI: '538', vPIS: '602', vCOFINS: '603', vOutro: '604',
  vFCPUFDest: '798', vICMSUFDest: '799', vIBSUF: '1080', vIBSMun: '1084', vIBS: '1085', vCBS: '1091',
} as const
type CampoTotal = keyof typeof REJEICAO_TOTAL
export const schemaTotais = z.object(
  Object.fromEntries(Object.keys(REJEICAO_TOTAL).map((c) => [c, valor.optional()])) as Record<CampoTotal, z.ZodOptional<typeof valor>>,
)

export function regraTotais(informados: z.infer<typeof schemaTotais> | undefined, totais: Totais): string | null {
  for (const [campo, cstat] of Object.entries(REJEICAO_TOTAL)) {
    const v = informados?.[campo as CampoTotal]
    if (v !== undefined && arred(v) !== totais[campo as CampoTotal]) return cstat
  }
  return null
}

// ── Rejeicoes por item ──
// Tolerancia oficial de 1 centavo (a folga extra cobre so o erro binario).
const difere = (a: number, b: number) => Math.abs(a - b) > 0.0101
// Tabela 8-6 do MOC 7.0, Visao Geral (codigos de enquadramento do IPI).
const FAIXAS_CENQ = [[1, 7], [101, 165], [301, 351], [601, 608], [999, 999]]
const CONSERTO_DEMONSTRACAO = ['5915', '5916', '6915', '6916', '5912', '5913']
const VENDA_A_ORDEM = ['6118', '6119', '6122', '6123']

export function regraImpostosItem(ctx: ContextoFiscal, item: ItemComImpostos): string | null {
  return regraIcms(ctx, item) ?? regraDifal(ctx, item) ?? regraFederais(ctx, item) ?? regraIbsCbs(ctx, item)
}

function regraIcms(ctx: ContextoFiscal, { icms, cfop, cest, origem }: ItemComImpostos): string | null {
  const { cst, csosn } = icms
  const nfce = ctx.modelo === '65'
  const naoContribuinte = !nfce && ctx.indIEDest === '9' && ctx.tpNF === '1'
  const temSt = icms.vBCST !== undefined

  // ponytail: as excecoes estaduais do CFOP 5949/5403/5405 na NFC-e (RS, ES, SP, AM, CE) nao foram simuladas.
  const cfopNfceErrado = nfce && !(['60', '500'].includes(cst ?? csosn!) ? ['5405', '5656', '5667'] : ['5101', '5102', '5103', '5104', '5115']).includes(cfop)
  if (csosn) {
    if (ctx.crt !== '1') return '591'
    if (nfce && !['102', '103', '300', '400', '500', '900'].includes(csosn)) return '383'
    if (nfce && csosn === '900' && temSt) return '385'
    if (cfopNfceErrado) return '386'
    if (naoContribuinte && !['102', '103', '300', '400', '500'].includes(csosn) && !CONSERTO_DEMONSTRACAO.includes(cfop)) return '600'
  } else {
    if (ctx.crt === '1') return '590'
    if (nfce && !['00', '20', '40', '41', '60', '90'].includes(cst!)) return '766'
    if (nfce && cst === '90' && temSt) return '381'
    if (cfopNfceErrado) return '382'
    if (naoContribuinte && !['00', '20', '40', '41', '60'].includes(cst!)) {
      const suspensao = cst === '50' && (CFOPS_RETORNO.has(cfop) || CFOPS_REMESSA.has(cfop) || ['5949', '6949'].includes(cfop))
      const devolucao = ['50', '51'].includes(cst!) && ctx.finNFe === '4'
      const diferimento = cst === '51' && (['5123', '5922', '6123', '6922'].includes(cfop) || (ctx.idDest === '1' && ['5906', '5907'].includes(cfop)))
      if (!suspensao && !devolucao && !diferimento) return '508'
    }
    if (!nfce && ctx.indIEDest === '2') {
      const consertoOuDemonstracao = ['1915', '1916', '2915', '2916', '1912', '1913', ...CONSERTO_DEMONSTRACAO].includes(cfop)
      if (cst === '51' || (cst === '50' && !consertoOuDemonstracao)) return '529'
    }
  }

  if (!nfce) {
    // Aliquota interestadual maxima.
    if (cst && ['00', '10', '20', '70', '90', '51'].includes(cst) && ctx.idDest === '2' && ctx.tpNF === '1' && !CFOPS_RETORNO.has(cfop) && !VENDA_A_ORDEM.includes(cfop)) {
      const maxima = aliquotaInterestadual(ctx, origem)
      if ((icms.pICMS ?? 0) > maxima) {
        if (maxima === 4 && cst !== '51' && ctx.finNFe !== '4') return '663'
        if (maxima !== 4 && ctx.finNFe === '1') return '693'
      }
    }
    if (cst === '51' && icms.vBC !== undefined) {
      if (difere(icms.vICMSOp!, arred((icms.vBC * icms.pICMS!) / 100))) return '351'
      if (difere(icms.vICMSDif!, arred((icms.vICMSOp! * icms.pDif!) / 100))) return '352'
      if (difere(icms.vICMS!, arred(icms.vICMSOp! - icms.vICMSDif!))) return '353'
    }
  }
  if (cst && COM_ICMS_PROPRIO.includes(cst) && ctx.finNFe === '1' && difere(icms.vICMS!, arred((icms.vBC! * icms.pICMS!) / 100))) return '528'
  if (!nfce && temSt) {
    if (icms.modBCST === '4' && icms.pMVAST === undefined) return '932'
    if (icms.modBCST !== '4' && icms.pMVAST !== undefined) return '933'
  }
  const exigeCest = ['60', '500'].includes(cst ?? csosn!) || (temSt && (COM_ST.includes(cst ?? csosn!) || icms.vICMSST! > 0))
  if (!nfce && exigeCest && !cest) return '806'
  return null
}

function regraDifal(ctx: ContextoFiscal, { icmsUfDest: d, icms, cfop, origem }: ItemComImpostos): string | null {
  if (ctx.modelo === '65') return d ? '807' : null
  const operacaoComDifal = ctx.idDest === '2' && ctx.indFinal === '1' && ctx.indIEDest === '9'
  if (!d) {
    const dispensada =
      ctx.crt === '1' || ctx.tpNF === '0' || ['2', '3'].includes(ctx.finNFe) || CFOPS_RETORNO.has(cfop) || CFOPS_REMESSA.has(cfop) ||
      ['6552', '6922', '6929'].includes(cfop) || ['40', '41'].includes(icms.cst ?? '')
    return operacaoComDifal && !dispensada ? '694' : null
  }
  if (!operacaoComDifal) return '695'
  if ((d.pICMSInter === 4) !== IMPORTADO.includes(origem)) return '697'
  if (d.pICMSInter !== 4 && ctx.tpNF === '1' && ctx.finNFe === '1' && !CFOPS_RETORNO.has(cfop) && d.pICMSInter !== aliquotaInterestadual(ctx, origem)) return '698'
  if (difere(d.vFCPUFDest, arred((d.vBCUFDest * (d.pFCPUFDest ?? 0)) / 100))) return '793'
  return null
}

function regraFederais(ctx: ContextoFiscal, { ipi, pis, cofins }: ItemComImpostos): string | null {
  if (ipi) {
    if (ctx.modelo === '65') return '742'
    const cEnq = Number(ipi.cEnq)
    if (!FAIXAS_CENQ.some(([de, ate]) => cEnq >= de && cEnq <= ate)) return '387'
    const faixa = { '02': 3, '52': 3, '04': 0, '54': 0, '05': 1, '55': 1 }[ipi.cst]
    if (faixa !== undefined && Math.floor(cEnq / 100) !== faixa) return '388'
  }
  // De 2027 em diante a NF-e pode sair sem os grupos (Q01-20 e S01-20, excecao 2).
  if (ctx.modelo === '55' && ctx.data < '2027-01-01') {
    if (!pis) return '745'
    if (!cofins) return '748'
  }
  return null
}

function regraIbsCbs(ctx: ContextoFiscal, { ibsCbs }: ItemComImpostos): string | null {
  const complementarOuDevolucao = ['2', '4'].includes(ctx.finNFe)
  if (!ibsCbs) {
    // UB12-10 vale em homologacao (o tpAmb do sandbox) desde 01/07/2026, so para CRT 3; em producao ainda nao rejeita.
    const notaAntiga = complementarOuDevolucao && ctx.chaveReferenciada !== '' && ctx.chaveReferenciada.slice(2, 4) < '27'
    return ctx.crt === '3' && ctx.finNFe !== '3' && !notaAntiga ? '1115' : null
  }
  if (ctx.finNFe === '3') return '1307'
  if (!CST_IBSCBS.has(ibsCbs.cst)) return '1020'
  const classe = CCLASSTRIB[ibsCbs.cClassTrib]
  if (!classe) return '1023'
  if (classe.cst !== ibsCbs.cst) return '1024'
  if (!(ctx.modelo === '55' ? classe.nfe : classe.nfce)) return '1025'

  const g = ibsCbs.gIBSCBS
  if (!g) return null
  const { aceitas } = vigenciaIbsCbs(ctx.data)
  if (!complementarOuDevolucao) {
    if (!aceitas.some((a) => a.pIBSUF === g.pIBSUF)) return '1026'
    if (!aceitas.some((a) => a.pIBSMun === g.pIBSMun)) return '1036'
  }
  // Ate 2026 a regra da CBS (UB56-10) nao dispensa complementar nem devolucao.
  if ((!complementarOuDevolucao || ctx.data < '2027-01-01') && !aceitas.some((a) => a.pCBS === g.pCBS)) return '1037'
  const calculado = (p: number) => arred((g.vBC * aliquotaEfetiva(p, g.pRedAliq)) / 100)
  if (difere(g.vIBSUF, calculado(g.pIBSUF))) return '1041'
  if (difere(g.vIBSMun, calculado(g.pIBSMun))) return '1052'
  if (difere(g.vIBS, arred(g.vIBSUF + g.vIBSMun))) return '1150'
  if (difere(g.vCBS, calculado(g.pCBS))) return '1069'
  return null
}
