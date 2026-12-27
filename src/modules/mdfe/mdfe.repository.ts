// ─────────────────────────────────────────────
// Consultas proprias da validacao do MDF-e.
// ─────────────────────────────────────────────

import { prisma } from '../../database/prisma'

// MDF-e AUTORIZADOS (ainda nao encerrados) do mesmo CNPJ base ou CPF, do mais
// antigo ao mais novo. Sustenta as rejeicoes 462, 611, 662, 686 e 712,
// e a consulta de nao encerrados.
export function mdfesNaoEncerrados(emitente: string) {
  return prisma.documento.findMany({
    where: { tipo: 'MDFE', status: 'AUTORIZADO', emitenteCnpj: emitente.length === 14 ? { startsWith: emitente.slice(0, 8) } : emitente },
    select: { chaveAcesso: true, protocolo: true, emitenteCnpj: true, emitidoEm: true, payload: true, vinculos: { select: { id: true } } },
    orderBy: { emitidoEm: 'asc' },
  })
}

// Tipo e status dos documentos transportados que existem no sandbox, por chave.
export async function situacaoDasChaves(chaves: string[]) {
  const docs = await prisma.documento.findMany({ where: { chaveAcesso: { in: chaves } }, select: { chaveAcesso: true, status: true } })
  return new Map(docs.map((d) => [d.chaveAcesso, d.status]))
}
