// ─────────────────────────────────────────────
// Service da NF-e (modelo 55).
// Regras de negocio: validacao real (CNPJ/CPF modulo 11, complementar),
// geracao de chave/XML/PDF, gravacao e cancelamento (prazo 24h).
// ─────────────────────────────────────────────

import { CATALOGO_NFE, CODIGOS_NFE } from '../../catalogos/nfe'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfOuCnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveAcesso, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { montarXmlNfe } from '../../shared/xml/gerador-xml'
import { gerarPdfBase64 } from '../../shared/pdf/gerador-pdf'
import { DadosEmitirNfe, DadosCancelarNfe } from './nfe.schemas'

// Roda as validacoes fiscais reais. Retorna o Codigo de rejeicao ou null.
function validarNfe(dados: DadosEmitirNfe): Codigo | null {
  if (!cnpjValido(dados.emitente.cnpj)) return CATALOGO_NFE[CODIGOS_NFE.CNPJ_EMITENTE_INVALIDO]

  const doc = somenteDigitos(dados.destinatario.documento)
  if (!cpfOuCnpjValido(doc)) {
    return doc.length === 11
      ? CATALOGO_NFE[CODIGOS_NFE.CPF_DESTINATARIO_INVALIDO]
      : CATALOGO_NFE[CODIGOS_NFE.CNPJ_DESTINATARIO_INVALIDO]
  }

  // NF-e Complementar sem NF referenciada valida na base -> 254 (aqui apenas
  // conferimos que a chave referenciada tem formato; a existencia real e opcional).
  if (dados.finNFe === '2' && !dados.chaveReferenciada) {
    return CATALOGO_NFE[CODIGOS_NFE.COMPLEMENTAR_SEM_REFERENCIA]
  }

  return null
}

// Emite a NF-e.
export async function emitirNfe(dados: DadosEmitirNfe): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_NFE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_NFE.AUTORIZADO,
    validar: () => validarNfe(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.uf)
      const chaveAcesso = gerarChaveAcesso({
        cUF,
        cnpj: dados.emitente.cnpj,
        modelo: '55',
        serie: dados.serie,
        numero: dados.numero,
      })
      const protocolo = gerarProtocolo()
      const emitidoEm = new Date()

      const dadosXml = {
        chaveAcesso,
        cUF,
        naturezaOperacao: dados.naturezaOperacao,
        serie: dados.serie,
        numero: dados.numero,
        finNFe: dados.finNFe,
        emitenteCnpj: somenteDigitos(dados.emitente.cnpj),
        emitenteNome: dados.emitente.nome,
        destinatarioDoc: somenteDigitos(dados.destinatario.documento),
        destinatarioNome: dados.destinatario.nome,
        valorTotal: dados.valorTotal.toFixed(2),
        protocolo,
        cstat,
        motivo: codigo.mensagem,
        emitidoEm: emitidoEm.toISOString(),
      }
      const xml = montarXmlNfe(dadosXml)

      const pdfBase64 = await gerarPdfBase64({
        titulo: 'NF-e - Nota Fiscal Eletronica (modelo 55)',
        chaveOuId: chaveAcesso,
        rotuloChave: 'Chave de Acesso',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        campos: [
          { rotulo: 'Natureza da Operacao', valor: dados.naturezaOperacao },
          { rotulo: 'Finalidade (finNFe)', valor: dados.finNFe },
          { rotulo: 'Emitente', valor: `${dados.emitente.nome} (${somenteDigitos(dados.emitente.cnpj)})` },
          { rotulo: 'Destinatario', valor: `${dados.destinatario.nome} (${somenteDigitos(dados.destinatario.documento)})` },
          { rotulo: 'Valor Total', valor: `R$ ${dados.valorTotal.toFixed(2)}` },
          { rotulo: 'Chave Referenciada', valor: dados.chaveReferenciada },
        ],
      })

      const documento = await documentosRepo.criar({
        tipo: 'NFE',
        chaveAcesso,
        numero: String(dados.numero),
        serie: String(dados.serie),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        finNFe: dados.finNFe,
        emitenteCnpj: somenteDigitos(dados.emitente.cnpj),
        destinatarioDoc: somenteDigitos(dados.destinatario.documento),
        valorTotal: dados.valorTotal,
        xml,
        payload: dados as object,
        emitidoEm,
      })

      return { documentoId: documento.id, chaveAcesso, protocolo, xml, pdfBase64 }
    },
  })
}

// Cancela a NF-e (prazo padrao 24h).
export async function cancelarNfe(dados: DadosCancelarNfe): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'NFE',
    catalogo: CATALOGO_NFE,
    chaveAcesso: dados.chaveAcesso,
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_NFE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_NFE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_NFE.JA_CANCELADA,
    codigoPrazoExcedido: CODIGOS_NFE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_NFE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_NFE_HORAS,
  })
}
