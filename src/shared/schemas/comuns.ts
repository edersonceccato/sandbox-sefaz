// ─────────────────────────────────────────────
// Fragmentos de schema (Zod) reutilizados pelos documentos:
// endereco e participante, no formato rico que a SEFAZ/ANTT pedem.
// Tudo alem do minimo e opcional, para o treinamento poder mandar
// payloads simples ou completos.
// ─────────────────────────────────────────────

import { limparDocumento } from '../utils/validadores'
import { z } from 'zod'

export const schemaEndereco = z.object({
  logradouro: z.string().optional(),
  numero: z.string().optional(),
  complemento: z.string().optional(),
  bairro: z.string().optional(),
  codMunicipio: z.string().optional(), // IBGE
  municipio: z.string().optional(),
  cep: z.string().optional(),
  uf: z.string().length(2).optional(),
  fone: z.string().optional(),
})
export type DadosEndereco = z.infer<typeof schemaEndereco>

// Participante identificado por CNPJ ou CPF (documento).
export const schemaParticipante = z.object({
  documento: z.string().min(11), // CPF ou CNPJ (so digitos ou mascarado)
  ie: z.string().optional(),
  nome: z.string().min(1),
  fantasia: z.string().optional(),
  fone: z.string().optional(),
  endereco: schemaEndereco.optional(),
})
export type DadosParticipante = z.infer<typeof schemaParticipante>

// Converte um DadosParticipante (documento unico) em { cnpj?, cpf? } + resto,
// no formato que os geradores de XML/PDF esperam.
export function participanteParaXml(p?: DadosParticipante) {
  if (!p) return undefined
  const doc = limparDocumento(p.documento ?? '')
  return {
    cnpj: doc.length === 14 ? doc : undefined,
    cpf: doc.length === 11 ? doc : undefined,
    ie: p.ie,
    nome: p.nome,
    fantasia: p.fantasia,
    fone: p.fone ?? p.endereco?.fone,
    endereco: p.endereco,
  }
}
