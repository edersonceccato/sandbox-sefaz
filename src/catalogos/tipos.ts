// ─────────────────────────────────────────────
// Tipos comuns dos catalogos de codigos.
// Cada codigo tem: cstat (o proprio codigo), a mensagem
// oficial e um flag "sucesso" (false quando e rejeicao/denegacao).
// ─────────────────────────────────────────────

export interface Codigo {
  cstat: string
  mensagem: string
  sucesso: boolean
}

export type Catalogo = Record<string, Codigo>

// Monta um Catalogo a partir de um mapa { codigo: mensagem }.
// Marca sucesso=false quando a mensagem comeca com "Rejeicao"/"Uso Denegado"/"Servico Paralisado".
export function montarCatalogo(mapa: Record<string, string>): Catalogo {
  const catalogo: Catalogo = {}
  for (const [codigo, mensagem] of Object.entries(mapa)) {
    const ehRejeicao = /^(Rejei|Uso Denegado|Denegad|Servi[cç]o Paralisado)/i.test(mensagem)
    catalogo[codigo] = { cstat: codigo, mensagem, sucesso: !ehRejeicao }
  }
  return catalogo
}

// Busca um codigo no catalogo (undefined se nao existir).
export function buscarCodigo(catalogo: Catalogo, codigo: string): Codigo | undefined {
  return catalogo[codigo]
}
