// ─────────────────────────────────────────────
// Validadores de documentos (CNPJ e CPF) pelo algoritmo
// oficial de digito verificador (modulo 11).
// Mesma regra usada pela Receita/SEFAZ.
// ─────────────────────────────────────────────

// Remove tudo que nao for digito.
export function somenteDigitos(valor: string): string {
  return (valor ?? '').replace(/\D/g, '')
}

// Valida CNPJ (14 digitos) pelo modulo 11.
export function cnpjValido(cnpj: string): boolean {
  const numeros = somenteDigitos(cnpj)
  if (numeros.length !== 14) return false
  // Rejeita sequencias repetidas (00000000000000, 11111111111111, ...)
  if (/^(\d)\1{13}$/.test(numeros)) return false

  const calcularDigito = (base: string, pesos: number[]): number => {
    const soma = base
      .split('')
      .reduce((acc, dig, i) => acc + Number(dig) * pesos[i], 0)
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
  const numeros = somenteDigitos(documento)
  if (numeros.length === 11) return cpfValido(numeros)
  if (numeros.length === 14) return cnpjValido(numeros)
  return false
}
