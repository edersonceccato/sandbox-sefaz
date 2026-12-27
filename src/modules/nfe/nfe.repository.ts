// ─────────────────────────────────────────────
// Consultas ao banco especificas da NF-e.
// ─────────────────────────────────────────────

import { prisma } from '../../database/prisma'

export const nfeRepo = {
  // CT-e ou MDF-e nao cancelado que leva a NF-e (rejeicao 690). MDF-e ENCERRADO
  // tambem conta: so o cancelamento dele libera a nota (MOC 7.0, regra 4P15-18).
  buscarTransporte(chave: string) {
    return prisma.documento.findFirst({
      where: {
        status: { in: ['AUTORIZADO', 'ENCERRADO'] },
        OR: [
          { tipo: 'MDFE', vinculos: { some: { chaveDocumento: chave } } },
          { tipo: 'CTE', payload: { path: ['documentos'], array_contains: [{ chave }] } },
          { tipo: 'CTE', payload: { path: ['entregas'], array_contains: [{ nfes: [chave] }] } }, // CT-e Simplificado
        ],
      },
      select: { id: true },
    })
  },
}
