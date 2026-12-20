// ─────────────────────────────────────────────
// Repository generico de documentos.
// Todo acesso ao banco (todos os tipos) passa por aqui.
// ─────────────────────────────────────────────

import { Prisma } from '@prisma/client'
import { prisma } from '../../database/prisma'

export const documentosRepo = {
  // Cria um documento (qualquer tipo).
  criar(dados: Prisma.DocumentoUncheckedCreateInput) {
    return prisma.documento.create({ data: dados })
  },

  // Busca por id, ja trazendo os vinculos (usado pelo MDF-e).
  buscarPorId(id: string) {
    return prisma.documento.findUnique({ where: { id }, include: { vinculos: true } })
  },

  // Busca por chave de acesso / identificador proprio.
  buscarPorChave(chaveAcesso: string) {
    return prisma.documento.findUnique({ where: { chaveAcesso }, include: { vinculos: true } })
  },

  // Busca documento pela chave natural (tipo, CNPJ emitente, serie, numero).
  // Sustenta a rejeicao de duplicidade (204).
  buscarPorNumero(tipo: string, emitenteCnpj: string, serie: string, numero: string) {
    return prisma.documento.findFirst({ where: { tipo, emitenteCnpj, serie, numero } })
  },

  // Atualiza campos do documento (status, datas, motivo, etc.).
  atualizar(id: string, dados: Prisma.DocumentoUncheckedUpdateInput) {
    return prisma.documento.update({ where: { id }, data: dados })
  },

  // Cria os vinculos de um MDF-e com os CT-e/NF-e transportados.
  criarVinculos(mdfeId: string, vinculos: Array<{ tipoDocumento: string; chaveDocumento: string }>) {
    return prisma.documentoVinculado.createMany({
      data: vinculos.map((v) => ({ mdfeId, tipoDocumento: v.tipoDocumento, chaveDocumento: v.chaveDocumento })),
    })
  },

  // Lista documentos por tipo (ou todos), mais recentes primeiro.
  listar(tipo?: string) {
    return prisma.documento.findMany({
      where: tipo ? { tipo } : undefined,
      orderBy: { criadoEm: 'desc' },
      take: 200,
      include: { vinculos: true },
    })
  },

  // Retorna os MDF-e AUTORIZADOS (ativos, ainda nao encerrados nem cancelados)
  // que transportam a chave informada. Usado na regra que BLOQUEIA o
  // cancelamento do CT-e enquanto houver MDF-e vinculado ainda ativo.
  mdfesAtivosQueTransportam(chaveDocumento: string) {
    return prisma.documento.findMany({
      where: {
        tipo: 'MDFE',
        status: 'AUTORIZADO',
        vinculos: { some: { chaveDocumento } },
      },
      include: { vinculos: true },
    })
  },
}
