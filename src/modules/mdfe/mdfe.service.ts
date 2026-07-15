// ─────────────────────────────────────────────
// Service do MDF-e (modelo 58).
// Regras: exige ao menos 1 documento vinculado (396), prazo de
// cancelamento 24h, e possui ENCERRAMENTO (cStat 132) que muda o
// status para ENCERRADO - passo necessario para liberar o
// cancelamento dos CT-e transportados.
// ─────────────────────────────────────────────

import { CATALOGO_MDFE, CODIGOS_MDFE } from '../../catalogos/mdfe'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import {
  processarEmissao,
  RespostaEmissao,
  RespostaCancelamento,
  resolverSimulacao,
  rejeicaoCancelamento,
  AVISO_TREINAMENTO,
} from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveAcesso, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { montarXmlMdfe } from '../../shared/xml/gerador-xml'
import { gerarPdfBase64 } from '../../shared/pdf/gerador-pdf'
import { DadosEmitirMdfe, DadosCancelarMdfe, DadosEncerrarMdfe } from './mdfe.schemas'

function validarMdfe(dados: DadosEmitirMdfe): Codigo | null {
  if (!cnpjValido(dados.emitente.cnpj)) return CATALOGO_MDFE[CODIGOS_MDFE.CNPJ_EMITENTE_INVALIDO]
  // Deve conter ao menos um CT-e/NF-e vinculado.
  if (!dados.documentos || dados.documentos.length === 0) {
    return CATALOGO_MDFE[CODIGOS_MDFE.SEM_DOCUMENTO_VINCULADO]
  }
  return null
}

export async function emitirMdfe(dados: DadosEmitirMdfe): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_MDFE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_MDFE.AUTORIZADO,
    validar: () => validarMdfe(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.uf)
      const chaveAcesso = gerarChaveAcesso({
        cUF,
        cnpj: dados.emitente.cnpj,
        modelo: '58',
        serie: dados.serie,
        numero: dados.numero,
      })
      const protocolo = gerarProtocolo()
      const emitidoEm = new Date()

      const xml = montarXmlMdfe({
        chaveAcesso,
        cUF,
        serie: dados.serie,
        numero: dados.numero,
        modal: dados.modal,
        ufInicio: dados.ufInicio,
        ufFim: dados.ufFim,
        emitenteCnpj: somenteDigitos(dados.emitente.cnpj),
        emitenteNome: dados.emitente.nome,
        vinculos: dados.documentos.map((d) => ({ tipoDocumento: d.tipo, chaveDocumento: d.chave })),
        protocolo,
        cstat,
        motivo: codigo.mensagem,
        emitidoEm: emitidoEm.toISOString(),
      })

      const pdfBase64 = await gerarPdfBase64({
        titulo: 'MDF-e - Manifesto Eletronico de Documentos Fiscais (modelo 58)',
        chaveOuId: chaveAcesso,
        rotuloChave: 'Chave de Acesso',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        campos: [
          { rotulo: 'Emitente', valor: `${dados.emitente.nome} (${somenteDigitos(dados.emitente.cnpj)})` },
          { rotulo: 'Percurso', valor: `${dados.ufInicio} -> ${dados.ufFim}` },
          { rotulo: 'Modal', valor: dados.modal },
          { rotulo: 'Qtd. Documentos Vinculados', valor: dados.documentos.length },
          { rotulo: 'Documentos', valor: dados.documentos.map((d) => `${d.tipo}:${d.chave}`).join(' | ') },
        ],
      })

      const documento = await documentosRepo.criar({
        tipo: 'MDFE',
        chaveAcesso,
        numero: String(dados.numero),
        serie: String(dados.serie),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: somenteDigitos(dados.emitente.cnpj),
        inicioViagem: dados.inicioViagem ? new Date(dados.inicioViagem) : null,
        xml,
        payload: dados as object,
        emitidoEm,
      })

      // Grava os vinculos com os CT-e/NF-e transportados.
      if (dados.documentos.length > 0) {
        await documentosRepo.criarVinculos(
          documento.id,
          dados.documentos.map((d) => ({ tipoDocumento: d.tipo, chaveDocumento: d.chave })),
        )
      }

      return { documentoId: documento.id, chaveAcesso, protocolo, xml, pdfBase64 }
    },
  })
}

// Cancela o MDF-e (prazo 24h). Se ja estiver ENCERRADO, nao pode cancelar (421).
export async function cancelarMdfe(dados: DadosCancelarMdfe): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'MDFE',
    catalogo: CATALOGO_MDFE,
    chaveAcesso: dados.chaveAcesso,
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_MDFE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_MDFE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_MDFE.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_MDFE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_MDFE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_MDFE_HORAS,
    verificacaoExtra: (mdfe) => {
      if (mdfe.status === 'ENCERRADO') return CATALOGO_MDFE[CODIGOS_MDFE.JA_ENCERRADO]
      return null
    },
  })
}

// Encerra o MDF-e (evento de Encerramento, cStat 132).
// Passo obrigatorio antes de poder cancelar os CT-e transportados.
export async function encerrarMdfe(dados: DadosEncerrarMdfe): Promise<RespostaCancelamento> {
  // _simular forcando rejeicao.
  const simulado = resolverSimulacao(CATALOGO_MDFE, dados._simular)
  if (simulado && !simulado.sucesso) return rejeicaoCancelamento(simulado)

  const mdfe = await documentosRepo.buscarPorChave(dados.chaveAcesso)
  if (!mdfe || mdfe.tipo !== 'MDFE') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.NAO_CONSTA])

  if (!simulado) {
    if (mdfe.status === 'CANCELADO') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.JA_CANCELADO])
    if (mdfe.status === 'ENCERRADO') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.JA_POSSUI_ENCERRAMENTO])
  }

  const cstat = simulado?.cstat ?? CODIGOS_MDFE.ENCERRAMENTO_HOMOLOGADO
  const codigo = CATALOGO_MDFE[cstat]
  const protocolo = gerarProtocolo()

  await documentosRepo.atualizar(mdfe.id, {
    status: 'ENCERRADO',
    cstat,
    motivo: codigo.mensagem,
    encerradoEm: new Date(),
    protocolo,
  })

  return { sucesso: true, cstat, mensagem: codigo.mensagem, protocolo, aviso: AVISO_TREINAMENTO }
}
