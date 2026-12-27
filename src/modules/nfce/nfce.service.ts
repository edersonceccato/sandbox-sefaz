// ─────────────────────────────────────────────
// Service da NFC-e (modelo 65). O fluxo, os impostos e as regras comuns sao os da
// NF-e (nfe.service.ts); aqui fica so o que e proprio do modelo 65.
// Fontes: MOC 7.0 Anexo I (grupos B, E, W e YA), NT 2025.001 v1.01 (QR Code versao 3)
//         https://dfe-portal.svrs.rs.gov.br/NFE/Documentos
//         Ajuste SINIEF 19/16, clausula 15a (cancelamento em ate 30 minutos)
//         https://www.confaz.fazenda.gov.br/legislacao/ajustes/2016/AJ_019_16
//         Cancelamento por substituicao: clausula 15a-A do mesmo ajuste e regras P12-48 a 5P31-44
//         https://moc.sped.fazenda.pr.gov.br/RecepcaoEventoCancelamento.html
// ─────────────────────────────────────────────

import { createHash } from 'node:crypto'
import { CATALOGO_NFE } from '../../catalogos/nfe'
import { Codigo } from '../../catalogos/tipos'
import { DocumentoDoEvento } from '../../shared/motor/evento'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { chaveAcessoValida } from '../../shared/utils/chave-acesso'
import { CODIGO_UF } from '../../shared/utils/uf'
import { RespostaCancelamento, RespostaEmissao } from '../../shared/motor/motor'
import { gerarDanfeNfce } from '../../shared/pdf/danfce.pdf'
import { cnpjValido, limparDocumento } from '../../shared/utils/validadores'
import { arred, Totais } from '../nfe/nfe.impostos'
import { DadosCancelarNfe } from '../nfe/nfe.schemas'
import { cancelarNota, DadosNota, emitirNota } from '../nfe/nfe.service'
import { DadosCancelarSubstituicaoNfce, DadosEmitirNfce } from './nfce.schemas'
import { URLS_NFCE } from './nfce.urls'

const PRAZO_CANCELAMENTO_MINUTOS = 30
const PRAZO_SUBSTITUICAO_HORAS = 168 // 7 dias
const HORA = 60 * 60 * 1000
const LIMITE_SEM_CONSUMIDOR = 10000
const LIMITE_VALOR = 200000 // padrao nacional; cada UF pode mudar
const EXIGEM_CARTAO = ['03', '04', '17'] // credito, debito e PIX (NT 2025.001, YA04-10)

// Grupo B: a NFC-e so existe para venda presencial, interna e a consumidor final.
function regraOperacao(dados: DadosEmitirNfce): string | null {
  if (dados.tpNF === '0') return '706'
  if (dados.idDest === '2') return '707'
  if (dados.finNFe !== '1') return '715'
  if (dados.indFinal === '0') return '716'
  // ponytail: a entrega a domicilio e parametro da UF; o sandbox imita uma que nao permite
  // (permitir pede os dados do transportador no payload).
  if (dados.indPres === '4') return '785'
  if (dados.indPres !== '1') return '717'
  if (dados.chaveReferenciada) return '708'
  if (dados.contingencia) {
    const atraso = Date.now() - new Date(dados.contingencia.dataHoraEntrada).getTime()
    if (atraso < -HORA / 12) return '558' // tolerancia de 5 minutos
    if (atraso > 30 * 24 * HORA) return '569'
  }
  return null
}

// Limites do total e formas de pagamento (grupos W, X e YA).
function regraPagamento(dados: DadosEmitirNfce, totais: Totais): string | null {
  const { pagamentos, troco, destinatario } = dados
  if (totais.vNF > LIMITE_VALOR) return '780'
  if (totais.vNF > LIMITE_SEM_CONSUMIDOR) {
    if (!destinatario) return '750'
    if (!destinatario.nome) return '751'
    if (!destinatario.endereco) return '752'
  }
  if (totais.vFrete > 0 || (dados.modalidadeFrete ?? '9') !== '9') return '753'

  for (const { meio, cartao } of pagamentos) {
    if (meio === '14') return '857'
    if (meio === '90') return '899'
    if (meio === '99') return '436'
    if (EXIGEM_CARTAO.includes(meio) && !cartao) return '391'
    if (cartao?.integracao === '1' && (!cartao.cnpj || !cartao.autorizacao)) return '392'
    if (cartao?.cnpj && !cnpjValido(limparDocumento(cartao.cnpj))) return '437'
  }
  // Com o IBS/CBS cobrado por fora, o total a pagar e o vNFTot.
  const total = totais.vNFTot ?? arred(dados.valorTotal)
  const pago = arred(pagamentos.reduce((soma, p) => soma + p.valor, 0))
  if (pago < total) return '865'
  if (pago > total && !troco) return '866'
  if (troco && arred(troco) !== arred(pago - total)) return '869'
  return null
}

export async function emitirNfce(dados: DadosEmitirNfce): Promise<RespostaEmissao> {
  const nota: DadosNota = {
    ...dados,
    idDest: dados.idDest ?? '1',
    pagamentos: dados.pagamentos.map((p) => ({ ...p, cartao: p.cartao && { ...p.cartao, cnpj: p.cartao.cnpj && limparDocumento(p.cartao.cnpj) } })),
  }
  return emitirNota(nota, {
    modelo: '65',
    tipo: 'NFCE',
    regraOperacao: () => regraOperacao(dados),
    regraPagamento: (totais) => regraPagamento(dados, totais),
    gerarPdf: gerarDanfeNfce,
    qrCode: ({ chave, dhEmi, valorTotal, dest, contingencia }) => {
      const [endereco, urlChave] = URLS_NFCE[(dados.emitente.endereco?.uf ?? 'SP').toUpperCase()] ?? URLS_NFCE.SP
      // Versao 3, emissao on-line: chave|versao|tpAmb. Dispensa o CSC.
      let parametros = `${chave}|3|2`
      if (contingencia) {
        // Off-line: + dia|vNF|tipo do destinatario|destinatario|assinatura.
        const doc = dest?.cnpj ?? dest?.cpf ?? ''
        parametros += `|${dhEmi.slice(8, 10)}|${valorTotal.toFixed(2)}|${doc && (dest?.cnpj ? 1 : 2)}|${doc}`
        // ponytail: a assinatura real e RSA SHA-1 com o certificado da empresa; sem certificado no
        // sandbox, vai so o SHA-1 em Base64, no mesmo formato.
        parametros += `|${createHash('sha1').update(parametros).digest('base64')}`
      }
      return { url: `${endereco}?p=${parametros}`, urlChave }
    },
  })
}

export function cancelarNfce(dados: DadosCancelarNfe): Promise<RespostaCancelamento> {
  return cancelarNota(dados, 'NFCE', PRAZO_CANCELAMENTO_MINUTOS / 60)
}

// "910 ... (<nome do campo>)": a mensagem oficial traz o campo da chave que reprovou.
const comCampo = (cstat: string, campo: string): Codigo => ({ ...CATALOGO_NFE[cstat], mensagem: CATALOGO_NFE[cstat].mensagem.replace('<nome do campo>', campo) })
const meses = (chave: string) => Number(chave.slice(2, 4)) * 12 + Number(chave.slice(4, 6))

// Chave da substituta, sozinha (910) e contra a da nota a cancelar (911).
function regraChaveSubstituta(chave: string, substituta: string): Codigo | null {
  const mes = Number(substituta.slice(4, 6))
  if (!chaveAcessoValida(substituta)) return comCampo('910', 'Dígito')
  if (!Object.values(CODIGO_UF).includes(substituta.slice(0, 2))) return comCampo('910', 'Código UF')
  if (mes < 1 || mes > 12) return comCampo('910', 'Mês')
  if (!cnpjValido(substituta.slice(6, 20))) return comCampo('910', 'CNPJ/CPF')
  if (!['55', '65'].includes(substituta.slice(20, 22))) return comCampo('910', 'Modelo')
  if (/^0+$/.test(substituta.slice(25, 34))) return comCampo('910', 'Número')

  if (substituta === chave) return comCampo('911', 'mesma Chave de Acesso')
  if (substituta.slice(0, 2) !== chave.slice(0, 2)) return comCampo('911', 'Código da UF')
  if (substituta.slice(6, 20) !== chave.slice(6, 20)) return comCampo('911', 'CNPJ/CPF')
  if (meses(substituta) > meses(chave) || meses(substituta) < meses(chave) - 1) return comCampo('911', 'Ano-Mes')
  if (substituta.slice(20, 22) !== chave.slice(20, 22)) return comCampo('911', 'Modelo')
  return null
}

// O que a SEFAZ compara entre as duas notas, lido do XML autorizado.
const CAMPOS_ITEM = ['cProd', 'cEAN', 'xProd', 'NCM', 'CFOP', 'uCom', 'qCom', 'vUnCom', 'vProd', 'indTot']
function resumoNota({ xml, valorTotal }: DocumentoDoEvento) {
  const tag = (texto: string, nome: string) => texto.match(new RegExp(`<${nome}>([^<]*)<`))?.[1] ?? ''
  const grupo = (nome: string) => xml?.match(new RegExp(`<${nome}>.*?</${nome}>`, 's'))?.[0] ?? ''
  return {
    total: Number(valorTotal),
    icms: tag(grupo('ICMSTot'), 'vICMS'),
    destinatario: ['CNPJ', 'CPF', 'IE'].map((nome) => tag(grupo('dest'), nome)).join('|'),
    itens: [...(xml ?? '').matchAll(/<prod>.*?<\/prod>/gs)].map(([prod]) => CAMPOS_ITEM.map((nome) => tag(prod, nome)).join('|')),
  }
}

async function regraSubstituta(nota: DocumentoDoEvento, chaveSubstituta: string): Promise<Codigo | null> {
  const chave = nota.chaveAcesso!
  if (chave[34] !== '1') return CATALOGO_NFE['920']
  const formato = regraChaveSubstituta(chave, chaveSubstituta)
  if (formato) return formato

  const substituta = await documentosRepo.buscarPorChave(chaveSubstituta)
  if (!substituta) return CATALOGO_NFE['912']
  if (substituta.status !== 'AUTORIZADO') return CATALOGO_NFE['913']
  if (substituta.emitidoEm.getTime() - nota.emitidoEm.getTime() > 2 * HORA) return CATALOGO_NFE['914']
  const [a, b] = [resumoNota(nota), resumoNota(substituta)]
  if (a.total !== b.total) return CATALOGO_NFE['915']
  if (a.icms !== b.icms) return CATALOGO_NFE['916']
  if (a.destinatario !== b.destinatario) return CATALOGO_NFE['917']
  if (a.itens.length !== b.itens.length) return CATALOGO_NFE['918']
  if (a.itens.some((item, i) => item !== b.itens[i])) return CATALOGO_NFE['919']
  return chaveSubstituta[34] === '1' ? CATALOGO_NFE['921'] : null
}

export function cancelarNfcePorSubstituicao(dados: DadosCancelarSubstituicaoNfce): Promise<RespostaCancelamento> {
  const chaveSubstituta = limparDocumento(dados.chaveSubstituta)
  return cancelarNota(dados, 'NFCE', PRAZO_SUBSTITUICAO_HORAS, { chaveSubstituta, validar: (nota) => regraSubstituta(nota, chaveSubstituta) })
}
