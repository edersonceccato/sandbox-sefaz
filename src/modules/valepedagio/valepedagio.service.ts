// ─────────────────────────────────────────────
// Service do Vale-Pedagio Obrigatorio (Lei 10.209/2001 - ANTT).
// Regras reais: fornecer ate o embarque (VP-102), so TAG ou leitura de placa (VP-103).
// "Documento" = JSON de retorno da integradora + comprovante PDF.
// ─────────────────────────────────────────────

import { CATALOGO_VP, CODIGOS_VP, MODELOS_HABILITADOS } from '../../catalogos/valepedagio'
import { Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfOuCnpjValido, limparDocumento } from '../../shared/utils/validadores'
import { gerarProtocolo } from '../../shared/utils/chave-acesso'
import { dataIso } from '../../shared/xml/base-xml'
import { montarRetornoVpo } from '../../shared/xml/ciot-vpo'
import { gerarComprovanteVpo } from '../../shared/pdf/comprovantes-antt.pdf'
import { DadosEmitirVp, DadosCancelarVp } from './valepedagio.schemas'

function validarVp(dados: DadosEmitirVp): Codigo | null {
  if (!cnpjValido(dados.contratante.cnpj)) return CATALOGO_VP[CODIGOS_VP.CONTRATANTE_INVALIDO]
  if (!cpfOuCnpjValido(dados.transportador.documento)) return CATALOGO_VP[CODIGOS_VP.TRANSPORTADOR_INVALIDO]
  if (!dados.veiculo.placa || !dados.veiculo.eixos) return CATALOGO_VP[CODIGOS_VP.VEICULO_NAO_INFORMADO]
  if (!dados.rota.origem || !dados.rota.destino) return CATALOGO_VP[CODIGOS_VP.ROTA_NAO_INFORMADA]
  if (Number(dados.valor.toFixed(2)) <= 0) return CATALOGO_VP[CODIGOS_VP.VALOR_INVALIDO]
  const forma = dados.formaPagamento.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim()
  if (!MODELOS_HABILITADOS.includes(forma)) return CATALOGO_VP[CODIGOS_VP.MODELO_NAO_HABILITADO]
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
      // IDVPO: vai no nCompra do MDF-e, que so aceita de 1 a 20 DIGITOS
      // (mdfeModalRodoviario_v3.00.xsd, NT 2025.001).
      const codigoVp = digitos(14)
      const protocoloVp = digitos(10) + digitos(10)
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
        contratante: { doc: limparDocumento(dados.contratante.cnpj), nome: dados.contratante.nome },
        transportador: { doc: limparDocumento(dados.transportador.documento), nome: dados.transportador.nome },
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
        emitenteCnpj: limparDocumento(dados.contratante.cnpj),
        destinatarioDoc: limparDocumento(dados.transportador.documento),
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
