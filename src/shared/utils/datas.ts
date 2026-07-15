// ─────────────────────────────────────────────
// Utilitarios de data usados nas regras de prazo de
// cancelamento/encerramento dos documentos.
// ─────────────────────────────────────────────

const MS_POR_HORA = 60 * 60 * 1000
const MS_POR_DIA = 24 * MS_POR_HORA

// Horas decorridas entre "de" e "ate" (ate padrao = agora).
export function horasDecorridas(de: Date, ate: Date = new Date()): number {
  return (ate.getTime() - de.getTime()) / MS_POR_HORA
}

// True se ja passaram mais horas que o limite (prazo estourado).
export function prazoExpirado(emitidoEm: Date, limiteHoras: number, agora: Date = new Date()): boolean {
  return horasDecorridas(emitidoEm, agora) > limiteHoras
}

// Adiciona dias a uma data.
export function adicionarDias(data: Date, dias: number): Date {
  return new Date(data.getTime() + dias * MS_POR_DIA)
}

// True se "agora" ja passou de (inicioViagem - antecedenciaHoras).
// Usado no CIOT: cancelamento so ate 24h ANTES do inicio do transporte.
export function passouDaAntecedencia(inicioViagem: Date, antecedenciaHoras: number, agora: Date = new Date()): boolean {
  const limite = new Date(inicioViagem.getTime() - antecedenciaHoras * MS_POR_HORA)
  return agora.getTime() > limite.getTime()
}
