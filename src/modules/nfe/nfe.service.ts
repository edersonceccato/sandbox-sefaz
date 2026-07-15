// ─────────────────────────────────────────────
// Service da NF-e (modelo 55).
// Validacao real (CNPJ/CPF modulo 11, complementar), geracao de chave,
// XML fiel (nfeProc) + DANFE (pdfmake), gravacao e cancelamento (24h).
// ─────────────────────────────────────────────

import { CATALOGO_NFE, CODIGOS_NFE } from '../../catalogos/nfe'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfOuCnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlNfe, montarXmlEventoCancelamentoNfe, DadosNfeXml } from '../../shared/xml/nfe.xml'
import { gerarDanfe } from '../../shared/pdf/danfe.pdf'
import { participanteParaXml } from '../../shared/schemas/comuns'
import { DadosEmitirNfe, DadosCancelarNfe } from './nfe.schemas'

function validarNfe(dados: DadosEmitirNfe): Codigo | null {
  if (!cnpjValido(dados.emitente.documento)) return CATALOGO_NFE[CODIGOS_NFE.CNPJ_EMITENTE_INVALIDO]
  const doc = somenteDigitos(dados.destinatario.documento)
  if (!cpfOuCnpjValido(doc)) {
    return doc.length === 11 ? CATALOGO_NFE[CODIGOS_NFE.CPF_DESTINATARIO_INVALIDO] : CATALOGO_NFE[CODIGOS_NFE.CNPJ_DESTINATARIO_INVALIDO]
  }
  if (dados.finNFe === '2' && !dados.chaveReferenciada) return CATALOGO_NFE[CODIGOS_NFE.COMPLEMENTAR_SEM_REFERENCIA]
  return null
}

function montarDadosNfe(dados: DadosEmitirNfe, chave: string, cUF: string, cDV: string, cCod: string, protocolo: string, dhEmi: Date, cstat: string, xMotivo: string): DadosNfeXml {
  return {
    chave,
    cUF,
    cNF: cCod,
    cDV,
    natOp: dados.naturezaOperacao,
    serie: dados.serie,
    numero: dados.numero,
    finNFe: dados.finNFe,
    dhEmi: dataHoraSefaz(dhEmi),
    emit: { ...participanteParaXml(dados.emitente)!, crt: '3' },
    dest: participanteParaXml(dados.destinatario)!,
    itens: dados.itens,
    valorTotal: dados.valorTotal,
    chaveReferenciada: dados.chaveReferenciada ? somenteDigitos(dados.chaveReferenciada) : undefined,
    infAdic: dados.informacoesComplementares,
    protocolo,
    dhRecbto: dataHoraSefaz(dhEmi),
    cstat,
    xMotivo,
  }
}

export async function emitirNfe(dados: DadosEmitirNfe): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_NFE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_NFE.AUTORIZADO,
    validar: () => validarNfe(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf)
      const emitCnpj = somenteDigitos(dados.emitente.documento)
      const numero = await resolverNumeroDocumento(`NFE|${dados.serie}|${emitCnpj}`, dados.numero)
      const dadosNum = { ...dados, numero }
      const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: dados.emitente.documento, modelo: '55', serie: dados.serie, numero })
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()

      const dadosNfe = montarDadosNfe(dadosNum, chave, cUF, cDV, cCod, protocolo, dhEmi, cstat, codigo.mensagem)
      const xml = montarXmlNfe(dadosNfe)
      const pdfBase64 = await gerarDanfe(dadosNfe)

      const documento = await documentosRepo.criar({
        tipo: 'NFE',
        chaveAcesso: chave,
        numero,
        serie: String(dados.serie),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        finNFe: dados.finNFe,
        emitenteCnpj: somenteDigitos(dados.emitente.documento),
        destinatarioDoc: somenteDigitos(dados.destinatario.documento),
        valorTotal: dados.valorTotal,
        xml,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
    },
  })
}

export async function cancelarNfe(dados: DadosCancelarNfe): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'NFE',
    catalogo: CATALOGO_NFE,
    chaveAcesso: somenteDigitos(dados.chaveAcesso),
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_NFE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_NFE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_NFE.JA_CANCELADA,
    codigoPrazoExcedido: CODIGOS_NFE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_NFE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_NFE_HORAS,
    gerarEventoXml: (nfe, protocolo, dhEvento) =>
      montarXmlEventoCancelamentoNfe({
        chave: nfe.chaveAcesso!,
        cOrgao: nfe.chaveAcesso!.slice(0, 2),
        cnpj: nfe.emitenteCnpj ?? undefined,
        dhEvento: dataHoraSefaz(dhEvento),
        nProtCancelado: nfe.protocolo ?? '',
        justificativa: dados.justificativa ?? 'Cancelamento',
        nProtEvento: protocolo,
        cstat: '135',
        xMotivo: 'Evento registrado e vinculado a NF-e',
      }),
  })
}
