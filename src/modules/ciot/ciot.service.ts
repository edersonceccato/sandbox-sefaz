// ─────────────────────────────────────────────
// Service do CIOT (Codigo Identificador da Operacao de Transporte - ANTT).
// Regras reais implementadas:
//   - frete abaixo do piso minimo bloqueia a geracao (CIOT-102)
//   - cancelamento permitido apenas ate 24h ANTES do inicio do transporte
//   - campos obrigatorios: contratante, contratado, veiculo, carga
//     (origem/destino), valor e forma de pagamento do frete
// ─────────────────────────────────────────────

import { CATALOGO_CIOT, CODIGOS_CIOT } from '../../catalogos/ciot'
import { Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cpfOuCnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarCiot, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { passouDaAntecedencia } from '../../shared/utils/datas'
import { montarXmlCiot } from '../../shared/xml/gerador-xml'
import { gerarPdfBase64 } from '../../shared/pdf/gerador-pdf'
import { DadosEmitirCiot, DadosCancelarCiot } from './ciot.schemas'

function validarCiot(dados: DadosEmitirCiot): Codigo | null {
  if (!cpfOuCnpjValido(dados.contratante.documento)) return CATALOGO_CIOT[CODIGOS_CIOT.CONTRATANTE_INVALIDO]
  if (!cpfOuCnpjValido(dados.contratado.documento)) return CATALOGO_CIOT[CODIGOS_CIOT.CONTRATADO_INVALIDO]
  if (!dados.veiculo.placa) return CATALOGO_CIOT[CODIGOS_CIOT.VEICULO_NAO_INFORMADO]
  if (!dados.carga.origem || !dados.carga.destino) return CATALOGO_CIOT[CODIGOS_CIOT.ROTA_NAO_INFORMADA]
  if (!dados.frete.formaPagamento) return CATALOGO_CIOT[CODIGOS_CIOT.PAGAMENTO_NAO_INFORMADO]

  // Regra ANTT: frete abaixo do piso minimo bloqueia a geracao do CIOT.
  if (dados.frete.pisoMinimo !== undefined && dados.frete.valor < dados.frete.pisoMinimo) {
    return CATALOGO_CIOT[CODIGOS_CIOT.FRETE_ABAIXO_PISO]
  }

  return null
}

export async function emitirCiot(dados: DadosEmitirCiot): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_CIOT,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_CIOT.GERADO,
    validar: () => validarCiot(dados),
    persistir: async (cstat, codigo) => {
      const ciot = gerarCiot()
      const protocolo = gerarProtocolo()
      const emitidoEm = new Date()
      const inicioViagem = new Date(dados.inicioViagem)

      const xml = montarXmlCiot({
        chaveAcesso: ciot,
        emitenteCnpj: somenteDigitos(dados.contratante.documento),
        contratanteNome: dados.contratante.nome,
        destinatarioDoc: somenteDigitos(dados.contratado.documento),
        contratadoNome: dados.contratado.nome,
        placaVeiculo: dados.veiculo.placa,
        origem: dados.carga.origem,
        destino: dados.carga.destino,
        pesoKg: dados.carga.pesoKg,
        valorTotal: dados.frete.valor.toFixed(2),
        formaPagamento: dados.frete.formaPagamento,
        emitidoEm: emitidoEm.toISOString(),
        inicioViagem: inicioViagem.toISOString(),
      })

      const pdfBase64 = await gerarPdfBase64({
        titulo: 'CIOT - Codigo Identificador da Operacao de Transporte (ANTT)',
        chaveOuId: ciot,
        rotuloChave: 'CIOT',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        campos: [
          { rotulo: 'Contratante', valor: `${dados.contratante.nome} (${somenteDigitos(dados.contratante.documento)})` },
          { rotulo: 'Contratado (Transportador)', valor: `${dados.contratado.nome} (${somenteDigitos(dados.contratado.documento)})` },
          { rotulo: 'Veiculo (Placa)', valor: dados.veiculo.placa },
          { rotulo: 'Rota', valor: `${dados.carga.origem} -> ${dados.carga.destino}` },
          { rotulo: 'Peso (kg)', valor: dados.carga.pesoKg },
          { rotulo: 'Valor do Frete', valor: `R$ ${dados.frete.valor.toFixed(2)}` },
          { rotulo: 'Piso Minimo Informado', valor: dados.frete.pisoMinimo !== undefined ? `R$ ${dados.frete.pisoMinimo.toFixed(2)}` : undefined },
          { rotulo: 'Forma de Pagamento', valor: dados.frete.formaPagamento },
          { rotulo: 'Inicio da Viagem', valor: inicioViagem.toISOString() },
        ],
      })

      const documento = await documentosRepo.criar({
        tipo: 'CIOT',
        chaveAcesso: ciot,
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: somenteDigitos(dados.contratante.documento),
        destinatarioDoc: somenteDigitos(dados.contratado.documento),
        valorTotal: dados.frete.valor,
        inicioViagem,
        xml,
        payload: dados as object,
        emitidoEm,
      })

      return { documentoId: documento.id, chaveAcesso: ciot, protocolo, xml, pdfBase64 }
    },
  })
}

// Cancela o CIOT: permitido apenas ate 24h ANTES do inicio do transporte.
export async function cancelarCiot(dados: DadosCancelarCiot): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'CIOT',
    catalogo: CATALOGO_CIOT,
    chaveAcesso: dados.ciot,
    justificativa: dados.justificativa,
    simular: dados._simular,
    exigeJustificativa: false,
    codigoSucesso: CODIGOS_CIOT.CANCELAMENTO_EFETUADO,
    codigoNaoEncontrado: CODIGOS_CIOT.NAO_ENCONTRADO,
    codigoJaCancelado: CODIGOS_CIOT.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_CIOT.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_CIOT.PRAZO_CANCELAMENTO_EXCEDIDO,
    // Prazo proprio: passou de (inicioViagem - 24h)?
    verificarPrazo: (ciot) => (ciot.inicioViagem ? passouDaAntecedencia(ciot.inicioViagem, 24) : false),
  })
}
