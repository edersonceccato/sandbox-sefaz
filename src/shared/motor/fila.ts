// ─────────────────────────────────────────────
// Executa uma tarefa por vez para cada chave (ex.: emitente ou documento).
// Sem isso, pedidos simultaneos passariam juntos pelas checagens de numero
// repetido (204), placa em aberto (611) e documento ja cancelado.
// ponytail: trava em memoria, vale para um unico processo (ecosystem.config.js usa
// instances: 1); com mais instancias, trocar por advisory lock do Postgres.
// ─────────────────────────────────────────────

const filas = new Map<string, Promise<unknown>>()

export function umPorVez<T>(chave: string, tarefa: () => Promise<T>): Promise<T> {
  const vez = (filas.get(chave) ?? Promise.resolve()).then(tarefa)
  const fim = vez.catch(() => undefined)
  filas.set(chave, fim)
  void fim.then(() => {
    if (filas.get(chave) === fim) filas.delete(chave)
  })
  return vez
}
