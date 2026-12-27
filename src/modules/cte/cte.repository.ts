// ─────────────────────────────────────────────
// Consultas ao banco especificas do CT-e.
// ─────────────────────────────────────────────

import { prisma } from '../../database/prisma'

export const cteRepo = {
  // Quantos CT-e AUTORIZADOS do tipo informado (1=Complemento, 3=Substituto)
  // referenciam a chave. O CT-e referenciado e sempre do mesmo emitente (269/510).
  contarReferencias(chave: string, tpCTe: '1' | '3', emitenteCnpj: string | null) {
    return prisma.documento.count({
      where: { tipo: 'CTE', status: 'AUTORIZADO', tpCTe, emitenteCnpj, payload: { path: ['chaveReferenciada'], equals: chave } },
    })
  },

  // Primeiro documento cancelado dentre as chaves informadas (uma consulta so, mesmo com 2000 NF-e).
  buscarCancelado(chaves: string[]) {
    return prisma.documento.findFirst({ where: { chaveAcesso: { in: chaves }, status: 'CANCELADO' }, select: { tipo: true } })
  },
}
