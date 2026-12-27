// ─────────────────────────────────────────────
// Validadores de documentos (CNPJ e CPF) pelo algoritmo
// oficial de digito verificador (modulo 11).
// Mesma regra usada pela Receita/SEFAZ.
// ─────────────────────────────────────────────

// Remove tudo que nao for digito.
export function somenteDigitos(valor: string): string {
  return (valor ?? '').replace(/\D/g, '')
}

// Normaliza CNPJ ou chave de acesso: tira a mascara e MANTEM as letras do CNPJ
// alfanumerico (NT Conjunta 2025.001). Para CPF, IE e IBGE use somenteDigitos.
export function limparDocumento(valor: string): string {
  return (valor ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
}

// Valor de cada caractere no modulo 11: codigo ASCII - 48 (0-9 = 0-9, A = 17...).
export function valorCaractere(caractere: string): number {
  return caractere.charCodeAt(0) - 48
}

// Valida CNPJ (numerico ou alfanumerico, com 2 DVs numericos) pelo modulo 11.
export function cnpjValido(cnpj: string): boolean {
  const numeros = limparDocumento(cnpj)
  if (!/^[0-9A-Z]{12}\d{2}$/.test(numeros)) return false
  // Rejeita sequencias repetidas (00000000000000, 11111111111111, ...)
  if (/^(\d)\1{13}$/.test(numeros)) return false

  const calcularDigito = (base: string, pesos: number[]): number => {
    const soma = base
      .split('')
      .reduce((acc, dig, i) => acc + valorCaractere(dig) * pesos[i], 0)
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }

  const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

  const dig1 = calcularDigito(numeros.slice(0, 12), pesos1)
  const dig2 = calcularDigito(numeros.slice(0, 12) + dig1, pesos2)

  return numeros.endsWith(`${dig1}${dig2}`)
}

// Valida CPF (11 digitos) pelo modulo 11.
export function cpfValido(cpf: string): boolean {
  const numeros = somenteDigitos(cpf)
  if (numeros.length !== 11) return false
  if (/^(\d)\1{10}$/.test(numeros)) return false

  const calcularDigito = (base: string, pesoInicial: number): number => {
    let soma = 0
    let peso = pesoInicial
    for (const dig of base) {
      soma += Number(dig) * peso
      peso--
    }
    const resto = (soma * 10) % 11
    return resto === 10 ? 0 : resto
  }

  const dig1 = calcularDigito(numeros.slice(0, 9), 10)
  const dig2 = calcularDigito(numeros.slice(0, 10), 11)

  return numeros.endsWith(`${dig1}${dig2}`)
}

// Valida CPF OU CNPJ conforme o tamanho.
export function cpfOuCnpjValido(documento: string): boolean {
  const numeros = limparDocumento(documento)
  if (numeros.length === 11) return cpfValido(numeros)
  if (numeros.length === 14) return cnpjValido(numeros)
  return false
}

// Municipios do IBGE cujo DV oficial nao segue o calculo (excecoes conhecidas).
const MUNICIPIOS_DV_EXCECAO = new Set(['2201919', '2202251', '2201988', '2611533', '3117836', '3152131', '4305871', '5203939', '5203962'])

// Codigo de municipio IBGE (7 digitos) com UF existente e DV valido
// (modulo 10, pesos 1-2 sobre os 6 primeiros digitos).
// ponytail: confere DV + UF, nao a tabela completa do IBGE; carregar a tabela se precisar pegar codigo "bem formado" mas inexistente.
export function municipioIbgeValido(codigo: string, codigosUf: string[]): boolean {
  const c = somenteDigitos(codigo)
  if (c.length !== 7 || !codigosUf.includes(c.slice(0, 2))) return false
  if (MUNICIPIOS_DV_EXCECAO.has(c)) return true
  const soma = c
    .slice(0, 6)
    .split('')
    .reduce((acc, d, i) => {
      const p = Number(d) * (i % 2 === 0 ? 1 : 2)
      return acc + (p > 9 ? p - 9 : p)
    }, 0)
  return (10 - (soma % 10)) % 10 === Number(c[6])
}
