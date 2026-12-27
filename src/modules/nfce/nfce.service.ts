// ─────────────────────────────────────────────
// Service da NFC-e (modelo 65). O fluxo, os impostos e as regras comuns sao os da
// NF-e (nfe.service.ts); aqui fica so o que e proprio do modelo 65.
// Fontes: MOC 7.0 Anexo I (grupos B, E, W e YA), NT 2025.001 v1.01 (QR Code versao 3)
//         https://dfe-portal.svrs.rs.gov.br/NFE/Documentos
//         Ajuste SINIEF 19/16, clausula 15a (cancelamento em ate 30 minutos)
//         https://www.confaz.fazenda.gov.br/legislacao/ajustes/2016/AJ_019_16
// ─────────────────────────────────────────────

import { RespostaCancelamento, RespostaEmissao } from '../../shared/motor/motor'
import { gerarDanfeNfce } from '../../shared/pdf/danfce.pdf'
import { cnpjValido, limparDocumento } from '../../shared/utils/validadores'
import { arred, Totais } from '../nfe/nfe.impostos'
import { DadosCancelarNfe } from '../nfe/nfe.schemas'
import { cancelarNota, DadosNota, emitirNota } from '../nfe/nfe.service'
import { DadosEmitirNfce } from './nfce.schemas'
import { URLS_NFCE } from './nfce.urls'

const PRAZO_CANCELAMENTO_MINUTOS = 30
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
  return dados.chaveReferenciada ? '708' : null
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
    qrCode: (chave) => {
      const [endereco, urlChave] = URLS_NFCE[(dados.emitente.endereco?.uf ?? 'SP').toUpperCase()] ?? URLS_NFCE.SP
      // Versao 3, emissao on-line: chave|versao|tpAmb. Dispensa o CSC.
      return { url: `${endereco}?p=${chave}|3|2`, urlChave }
    },
  })
}

export function cancelarNfce(dados: DadosCancelarNfe): Promise<RespostaCancelamento> {
  return cancelarNota(dados, 'NFCE', PRAZO_CANCELAMENTO_MINUTOS / 60)
}
