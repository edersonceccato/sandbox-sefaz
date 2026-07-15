// ─────────────────────────────────────────────
// Service da NFS-e (padrao NACIONAL - SEFIN Nacional).
// Prazo de cancelamento padrao 30 dias (configuravel, varia por municipio).
// Gera XML fiel (NFSe + DPS) + DANFSe v1.0 (pdfmake).
// ─────────────────────────────────────────────

import { CATALOGO_NFSE, CODIGOS_NFSE } from '../../catalogos/nfse'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfOuCnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveNfseNacional, gerarIdDps, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { dataHoraSefaz, dataIso } from '../../shared/xml/base-xml'
import { montarXmlNfse, montarXmlEventoCancelamentoNfse, DadosNfseXml } from '../../shared/xml/nfse.xml'
import { gerarDanfse } from '../../shared/pdf/danfse.pdf'
import { DadosEmitirNfse, DadosCancelarNfse } from './nfse.schemas'

function validarNfse(dados: DadosEmitirNfse): Codigo | null {
  if (!cnpjValido(dados.prestador.documento)) return CATALOGO_NFSE[CODIGOS_NFSE.CNPJ_PRESTADOR_INVALIDO]
  if (!cpfOuCnpjValido(dados.tomador.documento)) return CATALOGO_NFSE[CODIGOS_NFSE.DOC_TOMADOR_INVALIDO]
  if (dados.valores.valorServico <= 0) return CATALOGO_NFSE[CODIGOS_NFSE.VALOR_INVALIDO]
  if (!dados.servico.codTribNacional) return CATALOGO_NFSE[CODIGOS_NFSE.ITEM_SERVICO_NAO_INFORMADO]
  if (!dados.servico.descricao) return CATALOGO_NFSE[CODIGOS_NFSE.DISCRIMINACAO_NAO_INFORMADA]
  return null
}

// Numero sequencial simples baseado no relogio (treinamento).
export async function emitirNfse(dados: DadosEmitirNfse): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_NFSE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_NFSE.GERADA,
    validar: () => validarNfse(dados),
    persistir: async (cstat, codigo) => {
      const prestadorCnpj = somenteDigitos(dados.prestador.documento)
      const serie = dados.serieDps ?? '1'
      // Numeracao auto-incremento: nNFSe (por prestador+municipio) e nDPS (por prestador+serie).
      const nNFSe = await resolverNumeroDocumento(`NFSE|${dados.codMunicipio}|${prestadorCnpj}`)
      const nDPS = await resolverNumeroDocumento(`DPS|${serie}|${prestadorCnpj}`)
      const nDFSe = await resolverNumeroDocumento(`DFSE|${dados.codMunicipio}|${prestadorCnpj}`)
      const chaveNfse = gerarChaveNfseNacional(dados.codMunicipio, prestadorCnpj)
      const idDps = gerarIdDps(dados.codMunicipio, prestadorCnpj, serie, nDPS)
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()
      const competencia = dados.competencia ?? dataIso(dhEmi)

      const valorServico = dados.valores.valorServico
      const vISSQN = Number(((valorServico * dados.valores.aliquota) / 100).toFixed(2))

      const dadosNfse: DadosNfseXml = {
        chaveNfse,
        idDps,
        nNFSe,
        nDFSe,
        serie,
        nDPS,
        localEmissao: dados.municipio,
        localPrestacao: dados.municipio,
        codMunIncidencia: dados.codMunicipio,
        descTribNac: dados.servico.descricaoTributacao,
        dhEmiNfse: dataHoraSefaz(dhEmi),
        dhEmiDps: dataHoraSefaz(dhEmi),
        competencia,
        cstat: cstat === CODIGOS_NFSE.GERADA ? '100' : cstat,
        prestador: {
          cnpj: prestadorCnpj,
          nome: dados.prestador.nome,
          im: dados.prestador.inscricaoMunicipal,
          fone: dados.prestador.fone ?? dados.prestador.endereco?.fone,
          email: undefined,
          endereco: dados.prestador.endereco,
          optanteSimples: dados.prestador.optanteSimples ? '1' : '0',
        },
        tomador: {
          cnpj: somenteDigitos(dados.tomador.documento).length === 14 ? somenteDigitos(dados.tomador.documento) : undefined,
          cpf: somenteDigitos(dados.tomador.documento).length === 11 ? somenteDigitos(dados.tomador.documento) : undefined,
          nome: dados.tomador.nome,
          endereco: dados.tomador.endereco,
        },
        servico: { codTribNacional: dados.servico.codTribNacional, descricao: dados.servico.descricao, codMunPrestacao: dados.servico.codMunPrestacao ?? dados.codMunicipio },
        valores: {
          valorServico,
          aliquota: dados.valores.aliquota,
          vBC: valorServico,
          vISSQN,
          vLiquido: valorServico,
          issRetido: dados.valores.issRetido,
        },
      }

      const xml = montarXmlNfse(dadosNfse)
      const pdfBase64 = await gerarDanfse(dadosNfse)

      const documento = await documentosRepo.criar({
        tipo: 'NFSE',
        chaveAcesso: chaveNfse,
        numero: nNFSe,
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: prestadorCnpj,
        destinatarioDoc: somenteDigitos(dados.tomador.documento),
        valorTotal: valorServico,
        xml,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: chaveNfse, protocolo, xml, pdfBase64, dados: { nNFSe, nDPS } }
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
    gerarEventoXml: (nfse, protocolo, dhEvento) =>
      montarXmlEventoCancelamentoNfse({
        chaveNfse: nfse.chaveAcesso!,
        cnpj: nfse.emitenteCnpj ?? undefined,
        dhEvento: dataHoraSefaz(dhEvento),
        justificativa: dados.justificativa,
        cstat: '100',
        xMotivo: 'Cancelamento de NFS-e homologado',
      }),
  })
}
