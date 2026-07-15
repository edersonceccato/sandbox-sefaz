// ─────────────────────────────────────────────
// Geracao da chave de acesso de 44 digitos (NF-e/CT-e/MDF-e) e
// geracao dos identificadores proprios de CIOT e Vale-Pedagio.
//
// Estrutura da chave de 44 digitos (padrao SEFAZ):
//   cUF(2) + AAMM(4) + CNPJ(14) + mod(2) + serie(3) + nNF(9) +
//   tpEmis(1) + cNF(8) + cDV(1) = 44
// O ultimo digito (cDV) e o verificador calculado por modulo 11.
// ─────────────────────────────────────────────

import { somenteDigitos } from './validadores'

// Preenche a esquerda com zeros ate o tamanho desejado.
function zeros(valor: string | number, tamanho: number): string {
  return String(valor).replace(/\D/g, '').slice(0, tamanho).padStart(tamanho, '0')
}

// Calcula o digito verificador (modulo 11) de uma sequencia de 43 digitos.
// Pesos ciclicos de 2 a 9, da direita para a esquerda.
export function calcularDvModulo11(chave43: string): number {
  let peso = 2
  let soma = 0
  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += Number(chave43[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  const resto = soma % 11
  return resto === 0 || resto === 1 ? 0 : 11 - resto
}

interface DadosChave {
  cUF: string // codigo IBGE da UF (2 digitos)
  cnpj: string // CNPJ do emitente (14 digitos)
  modelo: string // 55=NF-e, 57=CT-e, 58=MDF-e
  serie: string | number
  numero: string | number
  tpEmis?: string | number // 1 = normal (padrao)
}

// Monta a chave de acesso completa de 44 digitos com DV real.
export function gerarChaveAcesso(dados: DadosChave): string {
  const agora = new Date()
  const ano = String(agora.getFullYear()).slice(2) // AA
  const mes = zeros(agora.getMonth() + 1, 2) // MM
  const aamm = `${ano}${mes}`

  // codigo numerico aleatorio de 8 digitos (cNF)
  const cNF = zeros(Math.floor(Math.random() * 1e8), 8)
  const tpEmis = zeros(dados.tpEmis ?? 1, 1)

  const chave43 =
    zeros(dados.cUF, 2) +
    aamm +
    zeros(dados.cnpj, 14) +
    zeros(dados.modelo, 2) +
    zeros(dados.serie, 3) +
    zeros(dados.numero, 9) +
    tpEmis +
    cNF

  const dv = calcularDvModulo11(chave43)
  return chave43 + String(dv)
}

// Gera a chave e ja devolve as partes uteis para o XML:
// cDV (digito verificador) e cCod (codigo numerico de 8 digitos - cCT/cMDF/cNF).
export function gerarChaveComPartes(dados: DadosChave): { chave: string; cDV: string; cCod: string } {
  const chave = gerarChaveAcesso(dados)
  return { chave, cDV: chave[43], cCod: chave.slice(35, 43) }
}

// Valida uma chave de 44 digitos conferindo o DV (modulo 11).
export function chaveAcessoValida(chave: string): boolean {
  const numeros = somenteDigitos(chave)
  if (numeros.length !== 44) return false
  const dvInformado = Number(numeros[43])
  const dvCalculado = calcularDvModulo11(numeros.slice(0, 43))
  return dvInformado === dvCalculado
}

// ── Identificadores proprios (nao seguem o padrao de 44 digitos) ──

// CIOT: identificador numerico de 12 digitos (formato aproximado da ANTT).
export function gerarCiot(): string {
  return zeros(Math.floor(Math.random() * 1e12), 12)
}

// Vale-Pedagio: codigo alfanumerico simulando o numero do cartao/comprovante
// emitido por uma integradora habilitada (formato aproximado).
export function gerarCodigoValePedagio(): string {
  const parte = () => zeros(Math.floor(Math.random() * 1e4), 4)
  return `VP${parte()}${parte()}${parte()}`
}

// NFS-e NACIONAL: chave de acesso de 50 digitos (aproximacao do padrao
// nacional: cMun(7) + ambiente(1) + tipoInsc(1) + inscricao(14) + resto).
export function gerarChaveNfseNacional(codMunicipio: string, cnpj: string): string {
  const cMun = zeros(codMunicipio || '0', 7)
  const amb = '2' // homologacao/treinamento
  const tpInsc = '2' // CNPJ
  const insc = zeros(cnpj, 14)
  const restante = zeros(Math.floor(Math.random() * 1e15), 15) + zeros(Math.floor(Math.random() * 1e11), 11)
  return (cMun + amb + tpInsc + insc + restante).slice(0, 50).padEnd(50, '0')
}

// Id da DPS (Declaracao de Prestacao de Servicos) - prefixo "DPS".
export function gerarIdDps(codMunicipio: string, cnpj: string, serie: string, nDPS: string): string {
  return `DPS${zeros(codMunicipio, 7)}2${zeros(cnpj, 14)}${zeros(serie, 5)}${zeros(nDPS, 15)}`
}

// NFS-e: numero da nota + codigo de verificacao (padrao municipal ABRASF).
export function gerarNumeroNfse(): { numero: string; codigoVerificacao: string } {
  const numero = zeros(Math.floor(Math.random() * 1e9), 9)
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let codigo = ''
  for (let i = 0; i < 8; i++) {
    codigo += alfabeto[Math.floor(Math.random() * alfabeto.length)]
  }
  return { numero, codigoVerificacao: codigo }
}

// Protocolo de autorizacao simulado (15 digitos, como o nProt da SEFAZ).
export function gerarProtocolo(): string {
  const prefixo = ambienteTreinamento
  return prefixo + zeros(Math.floor(Math.random() * 1e12), 12)
}

// Prefixo "1" + "35" (SP homologacao) so como aparencia; e simulado.
const ambienteTreinamento = '135'
