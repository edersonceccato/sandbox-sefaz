// ─────────────────────────────────────────────
// Service do CT-e (modelo 57).
// Regras reais:
//   - prazo de cancelamento: 7 dias (168h)
//   - so cancela se o MDF-e vinculado ja estiver ENCERRADO;
//     se houver MDF-e AUTORIZADO (ativo) -> bloqueia com cStat 528
//   - Complemento/Anulacao/Substituto exigem CT-e referenciado existente
// Gera XML fiel (cteProc) + DACTE (pdfmake).
// ─────────────────────────────────────────────

import { CATALOGO_CTE, CODIGOS_CTE } from '../../catalogos/cte'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlCte, montarXmlEventoCancelamentoCte, DadosCteXml } from '../../shared/xml/cte.xml'
import { gerarDacte } from '../../shared/pdf/dacte.pdf'
import { participanteParaXml } from '../../shared/schemas/comuns'
import { DadosEmitirCte, DadosCancelarCte } from './cte.schemas'

// Validacao fiscal do CT-e. Retorna Codigo de rejeicao ou null.
async function validarCte(dados: DadosEmitirCte): Promise<Codigo | null> {
  if (!cnpjValido(dados.emitente.documento)) return CATALOGO_CTE[CODIGOS_CTE.CNPJ_EMITENTE_INVALIDO]

  if (dados.tpCTe !== '0') {
    const referenciado = dados.chaveReferenciada
      ? await documentosRepo.buscarPorChave(somenteDigitos(dados.chaveReferenciada))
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

// Monta o objeto rico consumido pelo XML e pelo DACTE.
function montarDadosCte(dados: DadosEmitirCte, chave: string, cUF: string, cDV: string, cCod: string, protocolo: string, dhEmi: Date, cstat: string, xMotivo: string): DadosCteXml {
  const emit = participanteParaXml(dados.emitente)!
  return {
    chave,
    cUF,
    cCT: cCod,
    cDV,
    cfop: dados.cfop,
    natOp: dados.naturezaOperacao,
    serie: dados.serie,
    numero: dados.numero,
    dhEmi: dataHoraSefaz(dhEmi),
    tpCTe: dados.tpCTe,
    tpServico: dados.tpServico,
    xMunIni: dados.inicioPrestacao?.municipio,
    cMunIni: dados.inicioPrestacao?.codMunicipio,
    ufIni: dados.inicioPrestacao?.uf ?? emit.endereco?.uf,
    xMunFim: dados.terminoPrestacao?.municipio,
    cMunFim: dados.terminoPrestacao?.codMunicipio,
    ufFim: dados.terminoPrestacao?.uf,
    xObs: dados.observacoes,
    emit,
    rem: participanteParaXml(dados.remetente),
    exped: participanteParaXml(dados.expedidor),
    receb: participanteParaXml(dados.recebedor),
    dest: participanteParaXml(dados.destinatario),
    vTPrest: dados.valorTotal,
    vRec: dados.valorTotal,
    componentes: dados.componentes,
    cstIcms: dados.icms?.cst,
    vBC: dados.icms?.vBC,
    pICMS: dados.icms?.pICMS,
    vICMS: dados.icms?.vICMS,
    vCarga: dados.carga?.valorCarga,
    produtoPredominante: dados.carga?.produtoPredominante,
    qCarga: dados.carga?.pesoKg,
    documentos: dados.documentos?.map((x) => ({ tipo: x.tipo, chave: x.chave ? somenteDigitos(x.chave) : undefined, numero: x.numero, containers: x.containers, unidadeTransporte: x.unidadeTransporte })),
    rntrc: dados.rntrc,
    chaveReferenciada: dados.chaveReferenciada ? somenteDigitos(dados.chaveReferenciada) : undefined,
    protocolo,
    dhRecbto: dataHoraSefaz(dhEmi),
    cstat,
    xMotivo,
  }
}

export async function emitirCte(dados: DadosEmitirCte): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_CTE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_CTE.AUTORIZADO,
    validar: () => validarCte(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf ?? dados.inicioPrestacao?.uf)
      const emitCnpj = somenteDigitos(dados.emitente.documento)
      // Numero auto-incremento por (tipo | serie | CNPJ emitente).
      const numero = await resolverNumeroDocumento(`CTE|${dados.serie}|${emitCnpj}`, dados.numero)
      const dadosNum = { ...dados, numero }
      const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: dados.emitente.documento, modelo: '57', serie: dados.serie, numero })
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()

      const dadosCte = montarDadosCte(dadosNum, chave, cUF, cDV, cCod, protocolo, dhEmi, cstat, codigo.mensagem)
      const xml = montarXmlCte(dadosCte)
      const pdfBase64 = await gerarDacte(dadosCte)

      const documento = await documentosRepo.criar({
        tipo: 'CTE',
        chaveAcesso: chave,
        numero,
        serie: String(dados.serie),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        tpCTe: dados.tpCTe,
        tpServico: dados.tpServico,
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

export async function cancelarCte(dados: DadosCancelarCte): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'CTE',
    catalogo: CATALOGO_CTE,
    chaveAcesso: somenteDigitos(dados.chaveAcesso),
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_CTE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_CTE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_CTE.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_CTE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_CTE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_CTE_HORAS,
    // Regra-chave: MDF-e AUTORIZADO (ativo) que transporta este CT-e -> 528.
    verificacaoExtra: async (cte) => {
      const mdfesAtivos = await documentosRepo.mdfesAtivosQueTransportam(cte.chaveAcesso!)
      if (mdfesAtivos.length > 0) return CATALOGO_CTE[CODIGOS_CTE.BLOQUEADO_MDFE_ATIVO]
      return null
    },
    // Evento de cancelamento (procEventoCTe, tpEvento 110111).
    gerarEventoXml: (cte, protocolo, dhEvento) =>
      montarXmlEventoCancelamentoCte({
        chave: cte.chaveAcesso!,
        cOrgao: cte.chaveAcesso!.slice(0, 2),
        cnpj: cte.emitenteCnpj ?? undefined,
        dhEvento: dataHoraSefaz(dhEvento),
        nProtCancelado: cte.protocolo ?? '',
        justificativa: dados.justificativa ?? 'Cancelamento',
        nProtEvento: protocolo,
        cstat: '135',
        xMotivo: 'Evento registrado e vinculado a CT-e',
      }),
  })
}
