// ─────────────────────────────────────────────
// Validacao da Inscricao Estadual (IE) por UF, pelo digito verificador.
// Algoritmos publicados pelo SINTEGRA ("Conferencia de Inscricoes
// Estaduais"), os mesmos que a SEFAZ usa nas regras de IE invalida
// do CT-e (209/210/419/432/440/448). Igual ao MOC, completa com zeros
// a esquerda quando a IE vem mais curta que o formato da UF.
// ─────────────────────────────────────────────

import { somenteDigitos } from './validadores'

// Soma ponderada dos digitos (pesos na mesma ordem dos digitos).
function somaPesos(digitos: string, pesos: number[]): number {
  return pesos.reduce((acc, peso, i) => acc + Number(digitos[i]) * peso, 0)
}

// Modulo 11 "classico": resto < 2 -> 0, senao 11 - resto.
function mod11(digitos: string, pesos: number[]): number {
  const resto = somaPesos(digitos, pesos) % 11
  return resto < 2 ? 0 : 11 - resto
}

// Variante: 11 - resto, e 10/11 viram 0.
function mod11Zera(digitos: string, pesos: number[]): number {
  const dv = 11 - (somaPesos(digitos, pesos) % 11)
  return dv >= 10 ? 0 : dv
}

// Pesos decrescentes de (n+1) ate 2 para n digitos. Ex.: 8 digitos -> 9..2
const pesosDesc = (n: number) => Array.from({ length: n }, (_, i) => n + 1 - i)

// Confere uma IE de tamanho fixo com 1 DV no final.
function dvFinal(ie: string, tamanho: number, calc: (base: string) => number): boolean {
  if (ie.length > tamanho) return false
  const v = ie.padStart(tamanho, '0')
  return calc(v.slice(0, -1)) === Number(v.slice(-1))
}

// Confere uma IE de tamanho fixo com 2 DVs no final (o 2o usa o 1o).
function doisDvs(ie: string, tamanho: number, pesos1: number[], pesos2: number[], calc = mod11Zera): boolean {
  if (ie.length > tamanho) return false
  const v = ie.padStart(tamanho, '0')
  const d1 = calc(v, pesos1)
  const d2 = calc(v.slice(0, -2) + d1, pesos2)
  return v.slice(-2) === `${d1}${d2}`
}

// BA: 8 ou 9 digitos; modulo 10 ou 11 conforme o 1o (8) ou 2o (9) digito.
// O 2o DV (ultimo) e calculado primeiro, sobre a base; o 1o usa base + 2o DV.
function validarBA(ie: string): boolean {
  if (ie.length < 8) ie = ie.padStart(8, '0')
  if (ie.length > 9) return false
  const tamBase = ie.length - 2
  const base = ie.slice(0, tamBase)
  const ref = Number(ie[ie.length === 8 ? 0 : 1])
  const modulo = [6, 7, 9].includes(ref) ? 11 : 10
  const calc = (digitos: string, pesos: number[]) => {
    const resto = somaPesos(digitos, pesos) % modulo
    if (modulo === 10) return resto === 0 ? 0 : 10 - resto
    return resto < 2 ? 0 : 11 - resto
  }
  const d2 = calc(base, pesosDesc(tamBase))
  const d1 = calc(base + d2, pesosDesc(tamBase + 1))
  return ie.slice(-2) === `${d1}${d2}`
}

// MG: 13 digitos. DV1 pelo "modulo 10 com soma de algarismos" (insere 0
// apos o codigo do municipio); DV2 por modulo 11.
function validarMG(ie: string): boolean {
  if (ie.length > 13) return false
  const v = ie.padStart(13, '0')
  const base = v.slice(0, 3) + '0' + v.slice(3, 11)
  const algarismos = base
    .split('')
    .map((d, i) => Number(d) * (i % 2 === 0 ? 1 : 2))
    .join('')
  const soma = algarismos.split('').reduce((a, d) => a + Number(d), 0)
  const d1 = (10 - (soma % 10)) % 10
  const d2 = mod11(v.slice(0, 11) + d1, [3, 2, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
  return v.slice(-2) === `${d1}${d2}`
}

// SP: 12 digitos; DV na 9a e na 12a posicao. Vale o algarismo das unidades do resto.
function validarSP(ie: string): boolean {
  if (ie.length > 12) return false
  const v = ie.padStart(12, '0')
  const d1 = (somaPesos(v, [1, 3, 4, 5, 6, 7, 8, 10]) % 11) % 10
  const d2 = (somaPesos(v, [3, 2, 10, 9, 8, 7, 6, 5, 4, 3, 2]) % 11) % 10
  return Number(v[8]) === d1 && Number(v[11]) === d2
}

// AP: 9 digitos, "03"; p e d dependem da faixa da inscricao.
function validarAP(ie: string): boolean {
  if (ie.length !== 9 || !ie.startsWith('03')) return false
  const base = Number(ie.slice(0, 8))
  let p = 0
  let d = 0
  if (base <= 3017000) [p, d] = [5, 0]
  else if (base <= 3019022) [p, d] = [9, 1]
  let dv = 11 - ((p + somaPesos(ie, pesosDesc(8))) % 11)
  if (dv === 10) dv = 0
  else if (dv === 11) dv = d
  return dv === Number(ie[8])
}

// AM: 9 digitos; soma < 11 -> 11 - soma.
function validarAM(ie: string): boolean {
  return dvFinal(ie, 9, (b) => {
    const soma = somaPesos(b, pesosDesc(8))
    if (soma < 11) return 11 - soma
    const resto = soma % 11
    return resto <= 1 ? 0 : 11 - resto
  })
}

// GO: 9 digitos; resto 1 -> DV 1 apenas na faixa 10103105..10119997.
function validarGO(ie: string): boolean {
  if (ie.length !== 9 || !/^(1[015]|2\d)/.test(ie)) return false
  const base = ie.slice(0, 8)
  if (base === '11094402') return ['0', '1'].includes(ie[8])
  const resto = somaPesos(base, pesosDesc(8)) % 11
  let dv = 11 - resto
  if (resto === 0) dv = 0
  else if (resto === 1) {
    const n = Number(base)
    dv = n >= 10103105 && n <= 10119997 ? 1 : 0
  }
  return dv === Number(ie[8])
}

// MS: 9 digitos; 11 - resto, e resultado > 9 vira 0.
function validarMS(ie: string): boolean {
  return dvFinal(ie, 9, (b) => {
    const resto = somaPesos(b, pesosDesc(8)) % 11
    if (resto === 0) return 0
    const dv = 11 - resto
    return dv > 9 ? 0 : dv
  })
}

// AL e RN (9 digitos): (soma * 10) % 11, 10 -> 0.
const multX10 = (pesos: number[]) => (b: string) => {
  const r = (somaPesos(b, pesos) * 10) % 11
  return r === 10 ? 0 : r
}

// PE: 9 digitos (e-Fisco, 2 DVs) ou 14 digitos (formato antigo).
function validarPE(ie: string): boolean {
  if (ie.length === 14) {
    let dv = 11 - (somaPesos(ie, [5, 4, 3, 2, 1, 9, 8, 7, 6, 5, 4, 3, 2]) % 11)
    if (dv > 9) dv -= 10
    return dv === Number(ie[13])
  }
  return doisDvs(ie, 9, pesosDesc(7), pesosDesc(8), mod11)
}

// RO: 14 digitos (atual) ou 9 digitos (antigo, ignora os 3 do municipio).
function validarRO(ie: string): boolean {
  const calc = (b: string, pesos: number[]) => {
    const dv = 11 - (somaPesos(b, pesos) % 11)
    return dv >= 10 ? dv - 10 : dv
  }
  if (ie.length === 9) return calc(ie.slice(3, 8), [6, 5, 4, 3, 2]) === Number(ie[8])
  return dvFinal(ie, 14, (b) => calc(b, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
}

// TO: 9 digitos (atual) ou 11 (antigo, com o tipo de empresa nas posicoes 3-4).
function validarTO(ie: string): boolean {
  if (ie.length === 11) {
    if (!['01', '02', '03', '99'].includes(ie.slice(2, 4))) return false
    ie = ie.slice(0, 2) + ie.slice(4)
  }
  return dvFinal(ie, 9, (b) => mod11(b, pesosDesc(8)))
}

// Um validador por UF. Recebe a IE so com digitos.
const VALIDADORES: Record<string, (ie: string) => boolean> = {
  AC: (ie) => ie.padStart(13, '0').startsWith('01') && doisDvs(ie, 13, [4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]),
  AL: (ie) => /^24[03578]/.test(ie) && dvFinal(ie, 9, multX10(pesosDesc(8))),
  AP: validarAP,
  AM: validarAM,
  BA: validarBA,
  CE: (ie) => dvFinal(ie, 9, (b) => mod11Zera(b, pesosDesc(8))),
  DF: (ie) => ie.padStart(13, '0').startsWith('07') && doisDvs(ie, 13, [4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]),
  ES: (ie) => dvFinal(ie, 9, (b) => mod11(b, pesosDesc(8))),
  GO: validarGO,
  MA: (ie) => ie.startsWith('12') && dvFinal(ie, 9, (b) => mod11(b, pesosDesc(8))),
  MG: validarMG,
  MS: validarMS,
  MT: (ie) => dvFinal(ie, 11, (b) => mod11(b, [3, 2, 9, 8, 7, 6, 5, 4, 3, 2])),
  PA: (ie) => ie.startsWith('15') && dvFinal(ie, 9, (b) => mod11(b, pesosDesc(8))),
  PB: (ie) => dvFinal(ie, 9, (b) => mod11Zera(b, pesosDesc(8))),
  PE: validarPE,
  PI: (ie) => dvFinal(ie, 9, (b) => mod11Zera(b, pesosDesc(8))),
  PR: (ie) => doisDvs(ie, 10, [3, 2, 7, 6, 5, 4, 3, 2], [4, 3, 2, 7, 6, 5, 4, 3, 2], mod11),
  RJ: (ie) => dvFinal(ie, 8, (b) => mod11(b, [2, 7, 6, 5, 4, 3, 2])),
  RN: (ie) => ie.startsWith('20') && (ie.length === 10 ? dvFinal(ie, 10, multX10(pesosDesc(9))) : dvFinal(ie, 9, multX10(pesosDesc(8)))),
  RO: validarRO,
  RR: (ie) => ie.startsWith('24') && dvFinal(ie, 9, (b) => somaPesos(b, [1, 2, 3, 4, 5, 6, 7, 8]) % 9),
  RS: (ie) => dvFinal(ie, 10, (b) => mod11Zera(b, [2, 9, 8, 7, 6, 5, 4, 3, 2])),
  SC: (ie) => dvFinal(ie, 9, (b) => mod11(b, pesosDesc(8))),
  SE: (ie) => dvFinal(ie, 9, (b) => mod11Zera(b, pesosDesc(8))),
  SP: validarSP,
  TO: validarTO,
}

// IE valida para a UF? "ISENTO" so e aceito quando permitirIsento=true
// (o emitente nunca pode ser ISENTO). UF desconhecida -> so confere que e numerica.
export function ieValida(ie: string, uf?: string, permitirIsento = true): boolean {
  const bruto = (ie ?? '').trim().toUpperCase()
  if (bruto === 'ISENTO') return permitirIsento
  if (/[^\d.\-/ ]/.test(bruto)) return false
  const digitos = somenteDigitos(bruto)
  if (!digitos || /^0+$/.test(digitos)) return false
  const validar = uf ? VALIDADORES[uf.toUpperCase()] : undefined
  return validar ? validar(digitos) : digitos.length <= 14
}
