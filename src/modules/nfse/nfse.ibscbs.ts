// ─────────────────────────────────────────────
// Grupo IBSCBS da NFS-e: aliquotas por vigencia, preenchimento automatico,
// regras oficiais (Anexo I) e calculo.
// ─────────────────────────────────────────────

import { CLASSIFICACOES_IBSCBS, INDICADORES_OPERACAO, PADRAO_IBSCBS_POR_ITEM } from '../../catalogos/nfse-ibscbs'

// Aliquotas (%) pela data de competencia, da mais nova para a mais antiga.
//   2026: LC 214/2025, arts. 343 e 346.
//   2027: CBS 10,5% (Resolucao do Senado 61/2026) menos 0,1 ponto (LC 214, art. 347) e IBS 0,1%.
//     https://dfe-portal.svrs.rs.gov.br/Cte/Documentos (IT 2026.002 v2.00)
//     https://www.cgibs.gov.br/comite-gestor-do-ibs-e-receita-federal-emitem-comunicado-conjunto-sobre-adiamento-da-reforma-tributaria
// somaNoTotal: regra E1555 do Anexo I (vTotNF = vLiq em 2026; + IBS e CBS a partir de 2027).
export const ALIQUOTAS_IBSCBS = [
  { inicio: '2027-01-01', cbs: 10.4, ibsUf: 0.05, ibsMun: 0.05, somaNoTotal: true },
  { inicio: '2026-01-01', cbs: 0.9, ibsUf: 0.1, ibsMun: 0, somaNoTotal: false },
]
// Competencia a partir da qual o grupo e obrigatorio (E0855).
const INICIO_OBRIGATORIEDADE = '2026-10-01'

// Unicos cIndOp aceitos em aguas maritimas (E0915).
const INDICADORES_AGUAS_MARITIMAS = new Set([
  '100101', '100102', '100201', '100301', '100302', '100401', '100501', '100502', '100601',
])
// Servicos em que o grupo imovel e vedado, pois ja levam o grupo obra (E0931).
const SERVICOS_SEM_IMOVEL = new Set([
  '070201', '070202', '070401', '070501', '070502', '070601', '070602', '070701', '070801', '071701', '071901',
])
const INDICADORES_COM_UNIDADE = new Set(['020101', '020201', '020301']) // E0938

export interface PedidoIbsCbs {
  cIndOp?: string
  cst?: string
  cClassTrib?: string
  consumidorFinal?: boolean
  imovel?: { unidades?: unknown[] }
}

export interface ContextoIbsCbs {
  pedido?: PedidoIbsCbs
  opSimpNac: '1' | '2' | '3'
  competencia: string // AAAA-MM-DD
  cTribNac: string
  aguasMaritimas: boolean
}

export interface GrupoIbsCbs {
  cst: string
  cClassTrib: string
  tributa: boolean
  redIbs: number
  redCbs: number
  cIndOp?: string
}

// Completa o que o cliente nao informou. null = NFS-e sem o grupo: optante do Simples
// (so sai se o cliente mandar, por ter optado pelo regime regular) ou antes da obrigatoriedade.
export function resolverIbsCbs(c: ContextoIbsCbs): GrupoIbsCbs | null {
  if (!c.pedido && (c.opSimpNac !== '1' || c.competencia < INICIO_OBRIGATORIEDADE)) return null
  const padrao = PADRAO_IBSCBS_POR_ITEM[c.cTribNac.slice(0, 4)]
  const cClassTrib = c.pedido?.cClassTrib ?? padrao?.cClassTrib ?? '000001'
  const { tributa, redIbs, redCbs } = CLASSIFICACOES_IBSCBS[cClassTrib] ?? { tributa: true, redIbs: 0, redCbs: 0 }

  // Operacao com imovel (02XXXX) so e o padrao quando o cliente informou o imovel, ou no
  // servico em que ele e vedado; no resto, prefere-se outro cIndOp do mesmo item.
  const comImovel = Boolean(c.pedido?.imovel) || SERVICOS_SEM_IMOVEL.has(c.cTribNac)
  const possiveis = padrao?.indicadores ?? []
  const indicadorPadrao = c.aguasMaritimas
    ? (possiveis.find((i) => INDICADORES_AGUAS_MARITIMAS.has(i)) ?? '100301')
    : (possiveis.find((i) => i.startsWith('02') === comImovel) ?? possiveis[0])

  return {
    cst: c.pedido?.cst ?? cClassTrib.slice(0, 3),
    cClassTrib,
    tributa,
    redIbs,
    redCbs,
    cIndOp: c.pedido?.cIndOp ?? (tributa ? indicadorPadrao : undefined),
  }
}

// Primeira regra oficial violada pelo grupo (null = ok).
export function regraVioladaIbsCbs(c: ContextoIbsCbs, temEnderecoTomador: boolean): string | null {
  if (c.pedido && c.competencia < '2026-01-01') return 'E0850'
  const grupo = resolverIbsCbs(c)
  if (!grupo) return null
  const { cIndOp } = grupo

  if (!Object.hasOwn(CLASSIFICACOES_IBSCBS, grupo.cClassTrib)) return 'E0958'
  if (grupo.cst !== grupo.cClassTrib.slice(0, 3)) return 'E0959'
  if (!grupo.tributa && cIndOp) return 'E0859'
  if (cIndOp && !Object.hasOwn(INDICADORES_OPERACAO, cIndOp)) return 'E0901'
  if (cIndOp && c.aguasMaritimas && !INDICADORES_AGUAS_MARITIMAS.has(cIndOp)) return 'E0915'

  const imovel = c.pedido?.imovel
  if (SERVICOS_SEM_IMOVEL.has(c.cTribNac)) {
    if (imovel) return 'E0931'
  } else if (cIndOp?.startsWith('02')) {
    if (!imovel) return 'E0932'
    if (INDICADORES_COM_UNIDADE.has(cIndOp) && !imovel.unidades?.length) return 'E0938'
  } else if (imovel) return 'E0928'

  // Incidencia no endereco do tomador (ou do destinatario, que aqui e sempre o tomador).
  if (cIndOp && !temEnderecoTomador) {
    if (INDICADORES_OPERACAO[cIndOp] === 'TOMADOR') return 'E0239'
    if (INDICADORES_OPERACAO[cIndOp] === 'DESTINATARIO') return 'E0243'
  }
  return null
}

// Calculo em inteiros (centavos e centesimos de %), como a calculadora da RFB: o valor sai da
// aliquota efetiva exata, e so a aliquota impressa e arredondada para as 2 casas do leiaute.
export function calcularIbsCbs(
  grupo: GrupoIbsCbs,
  competencia: string,
  v: { valorServico: number; descontoIncondicionado?: number; vISSQN: number; vLiquido: number },
) {
  const centavos = (n = 0) => Math.round(n * 100)
  const vigente = ALIQUOTAS_IBSCBS.find((a) => competencia >= a.inicio)
  // Sem tributacao (ou competencia anterior a 2026, forcada com _simular): so o total.
  if (!vigente || !grupo.tributa || !grupo.cIndOp) return { vTotNF: v.vLiquido }

  // vBC = vServ - vDescIncond - vISSQN (deducoes do ISSQN nao reduzem a base do IBS/CBS).
  const bc = centavos(v.valorServico) - centavos(v.descontoIncondicionado) - centavos(v.vISSQN)
  const tributo = (aliquota: number, reducao: number) => {
    const efetiva = centavos(aliquota) * (100 - reducao) // em centesimos de %, vezes 100
    return { aliquota, reducao, efetiva: Math.round(efetiva / 100) / 100, valor: Math.round((bc * efetiva) / 1e6) / 100 }
  }
  const uf = tributo(vigente.ibsUf, grupo.redIbs)
  const mun = tributo(vigente.ibsMun, grupo.redIbs)
  const fed = tributo(vigente.cbs, grupo.redCbs)
  const vIBSTot = (centavos(uf.valor) + centavos(mun.valor)) / 100
  const total = centavos(v.vLiquido) + (vigente.somaNoTotal ? centavos(vIBSTot) + centavos(fed.valor) : 0)
  return { vTotNF: total / 100, tributos: { vBC: bc / 100, uf, mun, fed, vIBSTot } }
}
