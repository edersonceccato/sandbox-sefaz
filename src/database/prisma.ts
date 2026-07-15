// ─────────────────────────────────────────────
// Instancia unica do Prisma Client (singleton).
// Todo acesso ao banco passa pelos repositories, que usam este cliente.
// ─────────────────────────────────────────────

import { PrismaClient } from '@prisma/client'

export const prisma = new PrismaClient({
  log: ['warn', 'error'],
})
