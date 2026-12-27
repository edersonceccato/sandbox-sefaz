// ─────────────────────────────────────────────
// Service do CIOT (Codigo Identificador da Operacao de Transporte - ANTT).
// Regras reais: frete abaixo do piso bloqueia geracao (CIOT-102),
// cancelamento so ate 24h ANTES do inicio do transporte.
// "Documento" = JSON de retorno da integradora + comprovante PDF.
// ─────────────────────────────────────────────

import { CATALOGO_CIOT, CODIGOS_CIOT, FORMAS_PAGAMENTO_OUTROS } from '../../catalogos/ciot'
import { Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cpfOuCnpjValido, limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { gerarCiot, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { adicionarDias, passouDaAntecedencia } from '../../shared/utils/datas'
import { dataHoraSefaz, dataIso } from '../../shared/xml/base-xml'
import { montarRetornoCiot } from '../../shared/xml/ciot-vpo'
import { gerarComprovanteCiot } from '../../shared/pdf/comprovantes-antt.pdf'
import { DadosEmitirCiot, DadosCancelarCiot } from './ciot.schemas'

// Placa antiga (AAA9999) ou Mercosul (AAA9A99) - regra B4 do DCS.
const PLACA = /^[A-Z]{3}\d[A-Z0-9]\d{2}$/

// Contratado pessoa fisica e sempre TAC: nao aceita TipoPagamento 5 (Outros).
function pagamentoVedadoAoTac(dados: DadosEmitirCiot): boolean {
  if (limparDocumento(dados.contratado.documento).length !== 11) return false
  const forma = dados.frete.formaPagamento.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]+/g, ' ')
  return FORMAS_PAGAMENTO_OUTROS.some((f) => forma.includes(f))
}

function validarCiot(dados: DadosEmitirCiot): Codigo | null {
  if (!cpfOuCnpjValido(dados.contratante.documento)) return CATALOGO_CIOT[CODIGOS_CIOT.CONTRATANTE_INVALIDO]
  if (!cpfOuCnpjValido(dados.contratado.documento)) return CATALOGO_CIOT[CODIGOS_CIOT.CONTRATADO_INVALIDO]
  if (!dados.veiculo.placa) return CATALOGO_CIOT[CODIGOS_CIOT.VEICULO_NAO_INFORMADO]
  if (!PLACA.test(dados.veiculo.placa)) return CATALOGO_CIOT[CODIGOS_CIOT.PLACA_INVALIDA]
  if (!dados.carga.origem || !dados.carga.destino) return CATALOGO_CIOT[CODIGOS_CIOT.ROTA_NAO_INFORMADA]
  if (!dados.frete.formaPagamento) return CATALOGO_CIOT[CODIGOS_CIOT.PAGAMENTO_NAO_INFORMADO]
  if (pagamentoVedadoAoTac(dados)) return CATALOGO_CIOT[CODIGOS_CIOT.PAGAMENTO_NAO_PERMITIDO_TAC]
  const peso = dados.carga.pesoKg
  if (peso !== undefined && (peso <= 0 || peso >= 9_999_999.99)) return CATALOGO_CIOT[CODIGOS_CIOT.PESO_INVALIDO]
  // A ANTT compara DATAS (sem hora), no horario de Brasilia.
  const inicio = dataIso(new Date(dados.inicioViagem))
  const agora = new Date()
  if (inicio < dataIso(agora)) return CATALOGO_CIOT[CODIGOS_CIOT.INICIO_ANTERIOR_HOJE]
  if (inicio > dataIso(adicionarDias(agora, 30))) return CATALOGO_CIOT[CODIGOS_CIOT.INICIO_ALEM_30_DIAS]
  if (Number(dados.frete.valor.toFixed(2)) <= 0) return CATALOGO_CIOT[CODIGOS_CIOT.FRETE_NAO_INFORMADO]
  // Regra ANTT: na carga lotacao, frete abaixo do piso minimo bloqueia a geracao.
  if (dados.tipoOperacao === 1 && dados.frete.pisoMinimo !== undefined && dados.frete.valor < dados.frete.pisoMinimo) {
    return CATALOGO_CIOT[CODIGOS_CIOT.FRETE_ABAIXO_PISO]
  }
  return null
}

// Codigo numerico de N digitos derivado de forma simples (verificador/senha).
function digitos(n: number): string {
  return String(Math.floor(Math.random() * Math.pow(10, n))).padStart(n, '0')
}

export async function emitirCiot(dados: DadosEmitirCiot): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_CIOT,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_CIOT.GERADO,
    validar: () => validarCiot(dados),
    persistir: async (cstat, codigo) => {
      const ciot = gerarCiot()
      const verificador = digitos(4)
      const senha = digitos(7)
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()
      const inicioViagem = new Date(dados.inicioViagem)

      const retornoJson = montarRetornoCiot({
        idViagem: Math.floor(Math.random() * 9_000_000) + 1_000_000,
        ciot,
        verificador,
        senha,
        dataDeclaracao: dataHoraSefaz(dhEmi).replace('T', ' ').slice(0, 19),
        numeroDocumento: dados.numero === undefined ? undefined : String(dados.numero),
        distancia: dados.distanciaKm,
        tipoOperacao: dados.tipoOperacao,
      })

      const pdfBase64 = await gerarComprovanteCiot({
        ciot,
        verificador,
        senha,
        dataDeclaracao: dataHoraSefaz(dhEmi).replace('T', ' ').slice(0, 19),
        contratante: { doc: limparDocumento(dados.contratante.documento), nome: dados.contratante.nome },
        contratado: { doc: limparDocumento(dados.contratado.documento), nome: dados.contratado.nome },
        veiculoPlaca: dados.veiculo.placa,
        origem: dados.carga.origem,
        destino: dados.carga.destino,
        pesoKg: dados.carga.pesoKg,
        valorFrete: dados.frete.valor,
        formaPagamento: dados.frete.formaPagamento,
        aviso: codigo.mensagem,
      })

      const documento = await documentosRepo.criar({
        tipo: 'CIOT',
        chaveAcesso: ciot,
        numero: dados.numero === undefined ? undefined : String(dados.numero),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: limparDocumento(dados.contratante.documento),
        destinatarioDoc: limparDocumento(dados.contratado.documento),
        valorTotal: dados.frete.valor,
        inicioViagem,
        xml: retornoJson,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: ciot, protocolo, xml: retornoJson, pdfBase64, dados: { verificador, senha } }
    },
  })
}

export async function cancelarCiot(dados: DadosCancelarCiot): Promise<RespostaCancelamento> {
  // No leiaute da ANTT o cancelamento leva 16 digitos: CIOT (12) + verificador (4).
  // Aqui os 12 digitos sozinhos tambem servem.
  const digitosCiot = somenteDigitos(dados.ciot)
  const verificador = digitosCiot.length === 16 ? digitosCiot.slice(12) : null
  return processarCancelamento({
    tipo: 'CIOT',
    catalogo: CATALOGO_CIOT,
    chaveAcesso: verificador ? digitosCiot.slice(0, 12) : digitosCiot,
    justificativa: dados.justificativa,
    simular: dados._simular,
    exigeJustificativa: false,
    codigoSucesso: CODIGOS_CIOT.CANCELAMENTO_EFETUADO,
    codigoNaoEncontrado: CODIGOS_CIOT.NAO_ENCONTRADO,
    codigoJaCancelado: CODIGOS_CIOT.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_CIOT.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_CIOT.PRAZO_CANCELAMENTO_EXCEDIDO,
    verificacaoExtra: (documento) => {
      if (verificador && JSON.parse(documento.xml ?? '{}').Objeto?.CIOT?.Dados?.Verificador !== verificador) {
        return CATALOGO_CIOT[CODIGOS_CIOT.NAO_ENCONTRADO]
      }
      return dados.justificativa?.trim() ? null : CATALOGO_CIOT[CODIGOS_CIOT.MOTIVO_OBRIGATORIO]
    },
    // Prazo proprio: passou de (inicioViagem - 24h)?
    verificarPrazo: (ciot) => (ciot.inicioViagem ? passouDaAntecedencia(ciot.inicioViagem, 24) : false),
  })
}
