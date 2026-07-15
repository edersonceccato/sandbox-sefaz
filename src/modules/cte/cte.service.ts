// ─────────────────────────────────────────────
// Service do CT-e (modelo 57).
// Destaques das regras reais:
//   - prazo de cancelamento: 7 dias (168h)
//   - so cancela se o MDF-e vinculado ja estiver ENCERRADO;
//     se houver MDF-e AUTORIZADO (ativo) -> bloqueia com cStat 528
//   - Complemento/Anulacao/Substituto exigem CT-e referenciado existente
// ─────────────────────────────────────────────

import { CATALOGO_CTE, CODIGOS_CTE, TIPOS_CTE, TIPOS_SERVICO_CTE } from '../../catalogos/cte'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveAcesso, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { montarXmlCte } from '../../shared/xml/gerador-xml'
import { gerarPdfBase64 } from '../../shared/pdf/gerador-pdf'
import { DadosEmitirCte, DadosCancelarCte } from './cte.schemas'

// Validacao fiscal do CT-e. Retorna Codigo de rejeicao ou null.
async function validarCte(dados: DadosEmitirCte): Promise<Codigo | null> {
  if (!cnpjValido(dados.emitente.cnpj)) return CATALOGO_CTE[CODIGOS_CTE.CNPJ_EMITENTE_INVALIDO]

  // Tipos que dependem de um CT-e referenciado: confere se ele existe na base.
  if (dados.tpCTe !== '0') {
    const referenciado = dados.chaveReferenciada
      ? await documentosRepo.buscarPorChave(dados.chaveReferenciada)
      : null

    if (!referenciado || referenciado.tipo !== 'CTE') {
      if (dados.tpCTe === '1') return CATALOGO_CTE[CODIGOS_CTE.COMPLEMENTO_SEM_REFERENCIA]
      if (dados.tpCTe === '2') return CATALOGO_CTE[CODIGOS_CTE.ANULACAO_SEM_REFERENCIA]
      if (dados.tpCTe === '3') return CATALOGO_CTE[CODIGOS_CTE.SUBSTITUTO_SEM_REFERENCIA]
      return CATALOGO_CTE[CODIGOS_CTE.REFERENCIA_INEXISTENTE]
    }
  }

  return null
}

export async function emitirCte(dados: DadosEmitirCte): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_CTE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_CTE.AUTORIZADO,
    validar: () => validarCte(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.uf)
      const chaveAcesso = gerarChaveAcesso({
        cUF,
        cnpj: dados.emitente.cnpj,
        modelo: '57',
        serie: dados.serie,
        numero: dados.numero,
      })
      const protocolo = gerarProtocolo()
      const emitidoEm = new Date()

      const xml = montarXmlCte({
        chaveAcesso,
        cUF,
        serie: dados.serie,
        numero: dados.numero,
        tpCTe: dados.tpCTe,
        tpServico: dados.tpServico,
        emitenteCnpj: somenteDigitos(dados.emitente.cnpj),
        emitenteNome: dados.emitente.nome,
        remetenteDoc: somenteDigitos(dados.remetente.documento),
        remetenteNome: dados.remetente.nome,
        destinatarioDoc: somenteDigitos(dados.destinatario.documento),
        destinatarioNome: dados.destinatario.nome,
        valorTotal: dados.valorTotal.toFixed(2),
        chaveReferenciada: dados.chaveReferenciada,
        protocolo,
        cstat,
        motivo: codigo.mensagem,
        emitidoEm: emitidoEm.toISOString(),
      })

      const pdfBase64 = await gerarPdfBase64({
        titulo: 'CT-e - Conhecimento de Transporte Eletronico (modelo 57)',
        chaveOuId: chaveAcesso,
        rotuloChave: 'Chave de Acesso',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        campos: [
          { rotulo: 'Tipo do CT-e', valor: `${dados.tpCTe} - ${TIPOS_CTE[dados.tpCTe]}` },
          { rotulo: 'Tipo de Servico', valor: `${dados.tpServico} - ${TIPOS_SERVICO_CTE[dados.tpServico]}` },
          { rotulo: 'Emitente', valor: `${dados.emitente.nome} (${somenteDigitos(dados.emitente.cnpj)})` },
          { rotulo: 'Remetente', valor: `${dados.remetente.nome} (${somenteDigitos(dados.remetente.documento)})` },
          { rotulo: 'Destinatario', valor: `${dados.destinatario.nome} (${somenteDigitos(dados.destinatario.documento)})` },
          { rotulo: 'Tomador', valor: dados.tomador },
          { rotulo: 'Valor da Prestacao', valor: `R$ ${dados.valorTotal.toFixed(2)}` },
          { rotulo: 'CT-e Referenciado', valor: dados.chaveReferenciada },
        ],
      })

      const documento = await documentosRepo.criar({
        tipo: 'CTE',
        chaveAcesso,
        numero: String(dados.numero),
        serie: String(dados.serie),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        tpCTe: dados.tpCTe,
        tpServico: dados.tpServico,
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

// Cancela o CT-e: prazo 7 dias E bloqueio por MDF-e ativo (cStat 528).
export async function cancelarCte(dados: DadosCancelarCte): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'CTE',
    catalogo: CATALOGO_CTE,
    chaveAcesso: dados.chaveAcesso,
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_CTE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_CTE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_CTE.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_CTE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_CTE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_CTE_HORAS,
    // Regra-chave: se houver MDF-e AUTORIZADO (ainda nao encerrado) que
    // transporta este CT-e, o cancelamento e vedado (cStat 528).
    verificacaoExtra: async (cte) => {
      const mdfesAtivos = await documentosRepo.mdfesAtivosQueTransportam(cte.chaveAcesso!)
      if (mdfesAtivos.length > 0) return CATALOGO_CTE[CODIGOS_CTE.BLOQUEADO_MDFE_ATIVO]
      return null
    },
  })
}
