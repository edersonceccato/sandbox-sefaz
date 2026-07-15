// ─────────────────────────────────────────────
// Helper de validacao estrutural com Zod.
// Converte erros de schema em BadRequest (400) com a lista de campos.
// Retorna o tipo de SAIDA do schema (com defaults ja aplicados).
// ─────────────────────────────────────────────

import { z, ZodTypeAny } from 'zod'
import { BadRequest } from '../erros/erros-http'

export function validar<S extends ZodTypeAny>(schema: S, body: unknown): z.output<S> {
  const resultado = schema.safeParse(body)
  if (!resultado.success) {
    const erros = resultado.error.errors.map((e) => ({
      campo: e.path.join('.') || '(raiz)',
      mensagem: e.message,
    }))
    const erro = new BadRequest('Dados invalidos')
    ;(erro as unknown as { errors: unknown }).errors = erros
    throw erro
  }
  return resultado.data
}
