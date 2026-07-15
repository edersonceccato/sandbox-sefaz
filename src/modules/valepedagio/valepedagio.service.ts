// ─────────────────────────────────────────────
// Service do Vale-Pedagio Obrigatorio (Lei 10.209/2001 - ANTT).
// Regras reais implementadas:
//   - deve ser fornecido ate o momento do embarque (VP-102)
//   - antecipacao em especie/dinheiro NAO permitida (VP-103)
//   - responsabilidade do contratante/embarcador
// ─────────────────────────────────────────────

import { CATALOGO_VP, CODIGOS_VP, FORMAS_PAGAMENTO_PROIBIDAS } from '../../catalogos/valepedagio'
import { Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfOuCnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarCodigoValePedagio, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { montarXmlValePedagio } from '../../shared/xml/gerador-xml'
import { gerarPdfBase64 } from '../../shared/pdf/gerador-pdf'
import { DadosEmitirVp, DadosCancelarVp } from './valepedagio.schemas'

function validarVp(dados: DadosEmitirVp): Codigo | null {
  if (!cnpjValido(dados.contratante.cnpj)) return CATALOGO_VP[CODIGOS_VP.CONTRATANTE_INVALIDO]
  if (!cpfOuCnpjValido(dados.transportador.documento)) return CATALOGO_VP[CODIGOS_VP.TRANSPORTADOR_INVALIDO]
  if (!dados.veiculo.placa || !dados.veiculo.eixos) return CATALOGO_VP[CODIGOS_VP.VEICULO_NAO_INFORMADO]
  if (!dados.rota.origem || !dados.rota.destino) return CATALOGO_VP[CODIGOS_VP.ROTA_NAO_INFORMADA]
  if (dados.valor <= 0) return CATALOGO_VP[CODIGOS_VP.VALOR_INVALIDO]

  // Nao pode antecipar em especie/dinheiro.
  if (FORMAS_PAGAMENTO_PROIBIDAS.includes(dados.formaPagamento.toUpperCase())) {
    return CATALOGO_VP[CODIGOS_VP.ESPECIE_NAO_PERMITIDA]
  }

  // Deve ser fornecido ate o embarque: se a data ja passou, rejeita.
  if (dados.dataEmbarque && new Date(dados.dataEmbarque).getTime() < Date.now()) {
    return CATALOGO_VP[CODIGOS_VP.APOS_EMBARQUE]
  }

  return null
}

export async function emitirValePedagio(dados: DadosEmitirVp): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_VP,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_VP.EMITIDO,
    validar: () => validarVp(dados),
    persistir: async (cstat, codigo) => {
      const codigoVp = gerarCodigoValePedagio()
      const protocolo = gerarProtocolo()
      const emitidoEm = new Date()

      const xml = montarXmlValePedagio({
        chaveAcesso: codigoVp,
        emitenteCnpj: somenteDigitos(dados.contratante.cnpj),
        contratanteNome: dados.contratante.nome,
        destinatarioDoc: somenteDigitos(dados.transportador.documento),
        transportadorNome: dados.transportador.nome,
        placaVeiculo: dados.veiculo.placa,
        eixos: dados.veiculo.eixos,
        origem: dados.rota.origem,
        destino: dados.rota.destino,
        valorTotal: dados.valor.toFixed(2),
        formaPagamento: dados.formaPagamento,
        emitidoEm: emitidoEm.toISOString(),
      })

      const pdfBase64 = await gerarPdfBase64({
        titulo: 'Vale-Pedagio Obrigatorio (Lei 10.209/2001 - ANTT)',
        chaveOuId: codigoVp,
        rotuloChave: 'Codigo do Vale-Pedagio',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        campos: [
          { rotulo: 'Contratante/Embarcador', valor: `${dados.contratante.nome} (${somenteDigitos(dados.contratante.cnpj)})` },
          { rotulo: 'Transportador', valor: `${dados.transportador.nome} (${somenteDigitos(dados.transportador.documento)})` },
          { rotulo: 'Veiculo', valor: `${dados.veiculo.placa} - ${dados.veiculo.eixos} eixos` },
          { rotulo: 'Rota', valor: `${dados.rota.origem} -> ${dados.rota.destino}` },
          { rotulo: 'Valor', valor: `R$ ${dados.valor.toFixed(2)}` },
          { rotulo: 'Forma de Pagamento', valor: dados.formaPagamento },
        ],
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
        xml,
        payload: dados as object,
        emitidoEm,
      })

      return { documentoId: documento.id, chaveAcesso: codigoVp, protocolo, xml, pdfBase64 }
    },
  })
}

// Cancela o Vale-Pedagio (sem prazo legal especifico de cancelamento).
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
    codigoPrazoExcedido: CODIGOS_VP.NAO_ENCONTRADO, // sem prazo: nunca e atingido
    codigoJustificativaObrigatoria: CODIGOS_VP.NAO_ENCONTRADO,
    verificarPrazo: () => false, // Vale-Pedagio nao tem prazo legal de cancelamento
  })
}
