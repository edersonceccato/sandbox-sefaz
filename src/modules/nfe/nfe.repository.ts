// ─────────────────────────────────────────────
// Consultas ao banco especificas da NF-e.
// ─────────────────────────────────────────────

import { Prisma } from '@prisma/client'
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

  gravarInutilizacao(dados: Prisma.InutilizacaoCreateInput) {
    return prisma.inutilizacao.create({ data: dados })
  },

  // Faixa inutilizada que tem algum numero em comum com a informada (a identica primeiro).
  async buscarInutilizacao(modelo: string, cnpj: string, serie: string, inicial: number, final = inicial) {
    const faixas = await prisma.inutilizacao.findMany({ where: { modelo, cnpj, serie, numeroInicial: { lte: final }, numeroFinal: { gte: inicial } } })
    return faixas.find((f) => f.numeroInicial === inicial && f.numeroFinal === final) ?? faixas[0]
  },

  // Nota (mesmo cancelada) que ja usou algum numero da faixa, de no maximo 10.000 numeros.
  buscarNotaNaFaixa(tipo: string, emitenteCnpj: string, serie: string, inicial: number, final: number) {
    const numeros = Array.from({ length: final - inicial + 1 }, (_, i) => String(inicial + i))
    return prisma.documento.findFirst({ where: { tipo, emitenteCnpj, serie, numero: { in: numeros } }, select: { id: true } })
  },
}
