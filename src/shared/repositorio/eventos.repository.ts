// ─────────────────────────────────────────────
// Eventos registrados em um documento.
// ─────────────────────────────────────────────

import { Prisma } from '@prisma/client'
import { prisma } from '../../database/prisma'

export const eventosRepo = {
  // Eventos do documento, do mais antigo ao mais novo.
  listar(documentoId: string) {
    return prisma.documentoEvento.findMany({ where: { documentoId }, orderBy: { criadoEm: 'asc' } })
  },

  // Grava o evento e, se houver, a mudanca no documento (tudo ou nada).
  async registrar(evento: Prisma.DocumentoEventoUncheckedCreateInput, mudanca?: Prisma.DocumentoUncheckedUpdateInput) {
    await prisma.$transaction([
      prisma.documentoEvento.create({ data: evento }),
      ...(mudanca ? [prisma.documento.update({ where: { id: evento.documentoId }, data: mudanca })] : []),
    ])
  },
}
