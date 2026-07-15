// ─────────────────────────────────────────────
// Service da NFS-e (padrao ABRASF - aproximacao).
// Prazo de cancelamento padrao 30 dias (configuravel, varia por municipio).
// ─────────────────────────────────────────────

import { CATALOGO_NFSE, CODIGOS_NFSE } from '../../catalogos/nfse'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfOuCnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarNumeroNfse, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { montarXmlNfse } from '../../shared/xml/gerador-xml'
import { gerarPdfBase64 } from '../../shared/pdf/gerador-pdf'
import { DadosEmitirNfse, DadosCancelarNfse } from './nfse.schemas'

function validarNfse(dados: DadosEmitirNfse): Codigo | null {
  if (!cnpjValido(dados.prestador.cnpj)) return CATALOGO_NFSE[CODIGOS_NFSE.CNPJ_PRESTADOR_INVALIDO]
  if (!cpfOuCnpjValido(dados.tomador.documento)) return CATALOGO_NFSE[CODIGOS_NFSE.DOC_TOMADOR_INVALIDO]
  if (dados.valorTotal <= 0) return CATALOGO_NFSE[CODIGOS_NFSE.VALOR_INVALIDO]
  if (!dados.itemListaServico) return CATALOGO_NFSE[CODIGOS_NFSE.ITEM_SERVICO_NAO_INFORMADO]
  if (!dados.discriminacao) return CATALOGO_NFSE[CODIGOS_NFSE.DISCRIMINACAO_NAO_INFORMADA]
  return null
}

export async function emitirNfse(dados: DadosEmitirNfse): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_NFSE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_NFSE.GERADA,
    validar: () => validarNfse(dados),
    persistir: async (cstat, codigo) => {
      const { numero, codigoVerificacao } = gerarNumeroNfse()
      const identificador = `${numero}-${codigoVerificacao}`
      const protocolo = gerarProtocolo()
      const emitidoEm = new Date()

      const xml = montarXmlNfse({
        numero,
        codigoVerificacao,
        emitenteCnpj: somenteDigitos(dados.prestador.cnpj),
        emitenteNome: dados.prestador.nome,
        inscricaoMunicipal: dados.prestador.inscricaoMunicipal,
        destinatarioDoc: somenteDigitos(dados.tomador.documento),
        destinatarioNome: dados.tomador.nome,
        itemListaServico: dados.itemListaServico,
        discriminacao: dados.discriminacao,
        aliquota: dados.aliquota,
        valorTotal: dados.valorTotal.toFixed(2),
        codigoMunicipio: dados.codigoMunicipio,
        cstat,
        motivo: codigo.mensagem,
        emitidoEm: emitidoEm.toISOString(),
      })

      const pdfBase64 = await gerarPdfBase64({
        titulo: 'NFS-e - Nota Fiscal de Servico Eletronica (ABRASF)',
        chaveOuId: identificador,
        rotuloChave: 'Numero / Codigo de Verificacao',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        campos: [
          { rotulo: 'Prestador', valor: `${dados.prestador.nome} (${somenteDigitos(dados.prestador.cnpj)})` },
          { rotulo: 'Tomador', valor: `${dados.tomador.nome} (${somenteDigitos(dados.tomador.documento)})` },
          { rotulo: 'Item Lista Servico (LC116)', valor: dados.itemListaServico },
          { rotulo: 'Discriminacao', valor: dados.discriminacao },
          { rotulo: 'Aliquota ISS', valor: `${dados.aliquota}%` },
          { rotulo: 'Valor dos Servicos', valor: `R$ ${dados.valorTotal.toFixed(2)}` },
          { rotulo: 'Municipio (IBGE)', valor: dados.codigoMunicipio },
        ],
      })

      const documento = await documentosRepo.criar({
        tipo: 'NFSE',
        chaveAcesso: identificador,
        numero,
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: somenteDigitos(dados.prestador.cnpj),
        destinatarioDoc: somenteDigitos(dados.tomador.documento),
        valorTotal: dados.valorTotal,
        xml,
        payload: dados as object,
        emitidoEm,
      })

      return {
        documentoId: documento.id,
        chaveAcesso: identificador,
        protocolo,
        xml,
        pdfBase64,
        dados: { numero, codigoVerificacao },
      }
    },
  })
}

export async function cancelarNfse(dados: DadosCancelarNfse): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'NFSE',
    catalogo: CATALOGO_NFSE,
    chaveAcesso: dados.chaveAcesso,
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_NFSE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_NFSE.NAO_ENCONTRADA,
    codigoJaCancelado: CODIGOS_NFSE.JA_CANCELADA,
    codigoPrazoExcedido: CODIGOS_NFSE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_NFSE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_NFSE_HORAS,
    minJustificativa: 5,
  })
}
