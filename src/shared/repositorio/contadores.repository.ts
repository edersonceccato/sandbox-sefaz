// ─────────────────────────────────────────────
// Repository das sequencias de numeracao (auto-incremento).
// Usa UPSERT atomico (INSERT ... ON CONFLICT) para evitar corrida entre
// emissoes concorrentes - cada chamada recebe um numero unico e crescente.
// ─────────────────────────────────────────────

import { prisma } from '../../database/prisma'

export const contadoresRepo = {
  // Incrementa e devolve o proximo numero da sequencia informada.
  async proximo(chave: string): Promise<number> {
    const linhas = await prisma.$queryRaw<Array<{ valor: number }>>`
      INSERT INTO contadores (id, chave, valor, "atualizadoEm")
      VALUES (gen_random_uuid()::text, ${chave}, 1, now())
      ON CONFLICT (chave)
      DO UPDATE SET valor = contadores.valor + 1, "atualizadoEm" = now()
      RETURNING valor
    `
    return Number(linhas[0].valor)
  },

  // Garante que a sequencia esteja em pelo menos "valor" (quando o cliente
  // informa um numero manual) para as proximas emissoes nao colidirem.
  async garantirMinimo(chave: string, valor: number): Promise<void> {
    await prisma.$executeRaw`
      INSERT INTO contadores (id, chave, valor, "atualizadoEm")
      VALUES (gen_random_uuid()::text, ${chave}, ${valor}, now())
      ON CONFLICT (chave)
      DO UPDATE SET valor = GREATEST(contadores.valor, ${valor}), "atualizadoEm" = now()
    `
  },
}

// Resolve o numero do documento:
//  - se o cliente informou um numero, usa ele (e ajusta a sequencia);
//  - se nao informou, pega o proximo da sequencia (auto-incremento).
export async function resolverNumeroDocumento(
  chaveSequencia: string,
  numeroInformado?: string | number,
): Promise<string> {
  if (numeroInformado !== undefined && numeroInformado !== null && String(numeroInformado).trim() !== '') {
    const n = Number(numeroInformado)
    if (Number.isFinite(n) && n > 0) {
      await contadoresRepo.garantirMinimo(chaveSequencia, n)
      return String(n)
    }
  }
  const proximo = await contadoresRepo.proximo(chaveSequencia)
  return String(proximo)
}
