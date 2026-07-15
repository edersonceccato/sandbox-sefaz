// ─────────────────────────────────────────────
// Service do Vale-Pedagio Obrigatorio (Lei 10.209/2001 - ANTT).
// Regras reais: fornecer ate o embarque (VP-102), veda especie (VP-103).
// "Documento" = JSON de retorno da integradora + comprovante PDF.
// ─────────────────────────────────────────────

import { CATALOGO_VP, CODIGOS_VP, FORMAS_PAGAMENTO_PROIBIDAS } from '../../catalogos/valepedagio'
import { Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfOuCnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarCodigoValePedagio, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { dataIso } from '../../shared/xml/base-xml'
import { montarRetornoVpo } from '../../shared/xml/ciot-vpo'
import { gerarComprovanteVpo } from '../../shared/pdf/comprovantes-antt.pdf'
import { DadosEmitirVp, DadosCancelarVp } from './valepedagio.schemas'

function validarVp(dados: DadosEmitirVp): Codigo | null {
  if (!cnpjValido(dados.contratante.cnpj)) return CATALOGO_VP[CODIGOS_VP.CONTRATANTE_INVALIDO]
  if (!cpfOuCnpjValido(dados.transportador.documento)) return CATALOGO_VP[CODIGOS_VP.TRANSPORTADOR_INVALIDO]
  if (!dados.veiculo.placa || !dados.veiculo.eixos) return CATALOGO_VP[CODIGOS_VP.VEICULO_NAO_INFORMADO]
  if (!dados.rota.origem || !dados.rota.destino) return CATALOGO_VP[CODIGOS_VP.ROTA_NAO_INFORMADA]
  if (dados.valor <= 0) return CATALOGO_VP[CODIGOS_VP.VALOR_INVALIDO]
  if (FORMAS_PAGAMENTO_PROIBIDAS.includes(dados.formaPagamento.toUpperCase())) return CATALOGO_VP[CODIGOS_VP.ESPECIE_NAO_PERMITIDA]
  if (dados.dataEmbarque && new Date(dados.dataEmbarque).getTime() < Date.now()) return CATALOGO_VP[CODIGOS_VP.APOS_EMBARQUE]
  return null
}

function digitos(n: number): string {
  return String(Math.floor(Math.random() * Math.pow(10, n))).padStart(n, '0')
}

export async function emitirValePedagio(dados: DadosEmitirVp): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_VP,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_VP.EMITIDO,
    validar: () => validarVp(dados),
    persistir: async (cstat, codigo) => {
      const codigoVp = gerarCodigoValePedagio()
      const protocoloVp = digitos(20)
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()

      const retornoJson = montarRetornoVpo({
        idViagem: Math.floor(Math.random() * 9_000_000) + 1_000_000,
        valor: dados.valor,
        protocoloValePedagio: protocoloVp,
        protocoloRequisicao: Math.floor(Math.random() * 9_000_000),
        protocoloProcessamento: Math.floor(Math.random() * 900_000),
        cnpjFornecedor: dados.cnpjFornecedor,
        numeroDocumento: codigoVp,
      })

      const pdfBase64 = await gerarComprovanteVpo({
        codigo: codigoVp,
        protocoloValePedagio: protocoloVp,
        dataEmissao: dataIso(dhEmi),
        contratante: { doc: somenteDigitos(dados.contratante.cnpj), nome: dados.contratante.nome },
        transportador: { doc: somenteDigitos(dados.transportador.documento), nome: dados.transportador.nome },
        veiculoPlaca: dados.veiculo.placa,
        eixos: dados.veiculo.eixos,
        origem: dados.rota.origem,
        destino: dados.rota.destino,
        valor: dados.valor,
        formaPagamento: dados.formaPagamento,
        cnpjFornecedor: dados.cnpjFornecedor,
      })

      const documento = await documentosRepo.criar({
        tipo: 'VALEPEDAGIO',
        chaveAcesso: codigoVp,
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: somenteDigitos(dados.contratante.cnpj),
        destinatarioDoc: somenteDigitos(dados.transportador.documento),
        valorTotal: dados.valor,
        xml: retornoJson,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: codigoVp, protocolo, xml: retornoJson, pdfBase64, dados: { protocoloValePedagio: protocoloVp } }
    },
  })
}

export async function cancelarValePedagio(dados: DadosCancelarVp): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'VALEPEDAGIO',
    catalogo: CATALOGO_VP,
    chaveAcesso: dados.codigo,
    justificativa: dados.justificativa,
    simular: dados._simular,
    exigeJustificativa: false,
    codigoSucesso: CODIGOS_VP.CANCELAMENTO_EFETUADO,
    codigoNaoEncontrado: CODIGOS_VP.NAO_ENCONTRADO,
    codigoJaCancelado: CODIGOS_VP.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_VP.NAO_ENCONTRADO,
    codigoJustificativaObrigatoria: CODIGOS_VP.NAO_ENCONTRADO,
    verificarPrazo: () => false,
  })
}
