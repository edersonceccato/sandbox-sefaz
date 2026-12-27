// ─────────────────────────────────────────────
// Helpers de formatacao para exibicao nos PDFs (mascaras BR).
// ─────────────────────────────────────────────

import { limparDocumento } from '../utils/validadores'

function digitos(v?: string): string {
  return (v ?? '').replace(/\D/g, '')
}

// Formata CNPJ (00.000.000/0000-00) ou CPF (000.000.000-00).
export function fmtDoc(v?: string): string {
  const d = limparDocumento(v ?? '')
  if (d.length === 14) return d.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, '$1.$2.$3/$4-$5')
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  return v ?? '-'
}

// Formata CEP (00000-000).
export function fmtCep(v?: string): string {
  const d = digitos(v)
  if (d.length === 8) return d.replace(/(\d{5})(\d{3})/, '$1-$2')
  return v ?? '-'
}

// Formata a chave de 44 digitos em blocos de 4 (para exibir sob o codigo de barras).
export function fmtChave(v?: string): string {
  return (v ?? '').replace(/(\w{4})(?=\w)/g, '$1 ').trim()
}

// Valor em Real: 1234.5 -> "1.234,50".
export function fmtReal(v?: number): string {
  const num = Number(v ?? 0)
  return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// Monta uma linha de endereco a partir das partes.
export function enderecoLinha(e?: {
  logradouro?: string
  numero?: string
  complemento?: string
  bairro?: string
}): string {
  if (!e) return '-'
  return [e.logradouro, e.numero, e.complemento, e.bairro].filter(Boolean).join(', ')
}

// "MUNICIPIO - UF".
export function municipioUf(municipio?: string, uf?: string): string {
  return [municipio, uf].filter(Boolean).join(' - ') || '-'
}
