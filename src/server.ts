// ─────────────────────────────────────────────
// Ponto de entrada: sobe o servidor HTTP.
// ─────────────────────────────────────────────

import { ambiente } from './config/ambiente'
import { montarApp } from './app'
import { prisma } from './database/prisma'

async function iniciar() {
  const app = await montarApp()

  try {
    await app.listen({ port: ambiente.PORT, host: ambiente.HOST })
    app.log.info(`Sandbox SEFAZ/ANTT (TREINAMENTO) rodando em http://${ambiente.HOST}:${ambiente.PORT}`)
  } catch (erro) {
    app.log.error(erro)
    process.exit(1)
  }

  // Encerramento gracioso: fecha a conexao com o banco.
  const encerrar = async () => {
    await app.close()
    await prisma.$disconnect()
    process.exit(0)
  }
  process.on('SIGINT', encerrar)
  process.on('SIGTERM', encerrar)
}

iniciar()
