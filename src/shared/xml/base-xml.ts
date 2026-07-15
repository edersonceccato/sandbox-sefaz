// ─────────────────────────────────────────────
// Helpers base para montagem de XML fiel aos layouts oficiais.
// Todos os documentos usam tpAmb=2 (homologacao/treinamento).
// ─────────────────────────────────────────────

// Escapa caracteres reservados de XML.
export function esc(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// Tag simples <nome>conteudo</nome>. Retorna '' se conteudo vazio (a menos
// que obrigatoria=true, quando emite a tag vazia mesmo).
export function t(nome: string, conteudo: unknown, obrigatoria = false): string {
  const vazio = conteudo === undefined || conteudo === null || conteudo === ''
  if (vazio && !obrigatoria) return ''
  return `<${nome}>${esc(conteudo)}</${nome}>`
}

// Bloco <nome>...filhos...</nome>. Retorna '' se todos os filhos vazios.
export function bloco(nome: string, filhos: string, atributos = ''): string {
  if (!filhos || filhos.trim() === '') return ''
  const attr = atributos ? ` ${atributos}` : ''
  return `<${nome}${attr}>${filhos}</${nome}>`
}

// Formata numero com 2 casas (padrao dos valores fiscais).
export function n2(valor: unknown): string {
  const num = Number(valor ?? 0)
  return Number.isFinite(num) ? num.toFixed(2) : '0.00'
}

// Formata numero com 4 casas (quantidades de carga).
export function n4(valor: unknown): string {
  const num = Number(valor ?? 0)
  return Number.isFinite(num) ? num.toFixed(4) : '0.0000'
}

// Data/hora no formato UTC-03:00 usado nos XML da SEFAZ (dhEmi etc.).
export function dataHoraSefaz(data: Date): string {
  // Mantem o horario local do servidor e anexa o offset -03:00 (Brasil).
  const p = (n: number) => String(n).padStart(2, '0')
  const ano = data.getFullYear()
  const mes = p(data.getMonth() + 1)
  const dia = p(data.getDate())
  const hh = p(data.getHours())
  const mm = p(data.getMinutes())
  const ss = p(data.getSeconds())
  return `${ano}-${mes}-${dia}T${hh}:${mm}:${ss}-03:00`
}

// Data simples AAAA-MM-DD.
export function dataIso(data: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}`
}

// Cabecalho padrao de todo XML de treinamento.
export const CABECALHO_XML = '<?xml version="1.0" encoding="UTF-8"?>'
export const AVISO_XML =
  '<!-- AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL - NAO TRANSMITIDO A SEFAZ/ANTT/PREFEITURA -->'
