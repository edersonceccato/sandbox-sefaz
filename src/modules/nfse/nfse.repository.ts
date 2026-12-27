// ─────────────────────────────────────────────
// Gravacoes e consultas proprias da NFS-e.
// ─────────────────────────────────────────────

import { Prisma } from '@prisma/client'
import { prisma } from '../../database/prisma'

// Ja existe NFS-e gerada (mesmo que cancelada) com este Id de DPS? Sustenta a rejeicao E0014.
// ponytail: o Id da DPS so esta no XML, entao procura no texto das NFS-e do prestador;
// se ficar lento, criar uma coluna indexada para ele.
export async function dpsJaUsada(emitenteCnpj: string, idDps: string) {
  return (
    (await prisma.documento.findFirst({
      where: { tipo: 'NFSE', emitenteCnpj, xml: { contains: `Id="${idDps}"` } },
      select: { id: true },
    })) !== null
  )
}

// Substituicao: grava a nova NFS-e, o evento e a mudanca na substituida, tudo ou nada.
export async function gravarSubstituicao(
  nova: Prisma.DocumentoUncheckedCreateInput,
  evento: Prisma.DocumentoEventoUncheckedCreateInput,
  mudanca: Prisma.DocumentoUncheckedUpdateInput,
) {
  const [documento] = await prisma.$transaction([
    prisma.documento.create({ data: nova }),
    prisma.documentoEvento.create({ data: evento }),
    prisma.documento.update({ where: { id: evento.documentoId }, data: mudanca }),
  ])
  return documento
}
