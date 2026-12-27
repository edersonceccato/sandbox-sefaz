// ─────────────────────────────────────────────
// Consultas ao banco especificas do CT-e.
// ─────────────────────────────────────────────

import { prisma } from '../../database/prisma'
import { eventosRepo } from '../../shared/repositorio/eventos.repository'

export const cteRepo = {
  // Quantos CT-e/CT-e OS AUTORIZADOS dos tipos informados (1=Complemento, 3 e 6=Substituto)
  // referenciam a chave. O CT-e referenciado e sempre do mesmo emitente (269/510).
  contarReferencias(chave: string, tpCTe: string[], emitenteCnpj: string | null) {
    return prisma.documento.count({
      where: { tipo: { in: ['CTE', 'CTEOS'] }, status: 'AUTORIZADO', tpCTe: { in: tpCTe }, emitenteCnpj, payload: { path: ['chaveReferenciada'], equals: chave } },
    })
  },

  // Eventos do tipo ainda validos: os que tem evento de cancelamento associado saem da lista.
  async eventosAtivos(documentoId: string, tpEvento: string, tpCancelamento: string) {
    const eventos = await eventosRepo.listar(documentoId)
    const cancelados = eventos.filter((e) => e.tpEvento === tpCancelamento).map((e) => (e.dados as { protocoloEvento?: string }).protocoloEvento)
    return eventos.filter((e) => e.tpEvento === tpEvento && !cancelados.includes(e.protocolo))
  },

  // Primeiro documento cancelado dentre as chaves informadas (uma consulta so, mesmo com 2000 NF-e).
  buscarCancelado(chaves: string[]) {
    return prisma.documento.findFirst({ where: { chaveAcesso: { in: chaves }, status: 'CANCELADO' }, select: { tipo: true } })
  },
}
