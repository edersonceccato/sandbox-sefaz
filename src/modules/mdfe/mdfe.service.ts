// ─────────────────────────────────────────────
// Service do MDF-e (modelo 58).
// Exige >= 1 documento vinculado (396), prazo de cancelamento 24h, e
// ENCERRAMENTO (cStat 132) que muda o status para ENCERRADO - passo
// necessario para liberar o cancelamento dos CT-e transportados.
// Gera XML fiel (mdfeProc) + DAMDFE (pdfmake).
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
  montarLinksArquivos,
  AVISO_TREINAMENTO,
} from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlMdfe, montarXmlEventoEncerramentoMdfe, montarXmlEventoCancelamentoMdfe, DadosMdfeXml } from '../../shared/xml/mdfe.xml'
import { gerarDamdfe } from '../../shared/pdf/damdfe.pdf'
import { DadosEmitirMdfe, DadosCancelarMdfe, DadosEncerrarMdfe } from './mdfe.schemas'

function validarMdfe(dados: DadosEmitirMdfe): Codigo | null {
  if (!cnpjValido(dados.emitente.documento)) return CATALOGO_MDFE[CODIGOS_MDFE.CNPJ_EMITENTE_INVALIDO]
  if (!dados.documentos || dados.documentos.length === 0) return CATALOGO_MDFE[CODIGOS_MDFE.SEM_DOCUMENTO_VINCULADO]
  return null
}

// Resolve os vinculos com CIOT/Vale-Pedagio JA EMITIDOS (por referencia).
// Se o documento referenciado nao existir/estiver cancelado, deixa em branco
// (nao inventa dados) - assim o XML sai sem infCIOT/valePed, como no real.
async function resolverVinculosAntt(dados: DadosEmitirMdfe): Promise<DadosEmitirMdfe> {
  const merged: DadosEmitirMdfe = { ...dados }

  if (dados.ciotRef && !dados.ciot) {
    const doc = await documentosRepo.buscarPorChave(dados.ciotRef.replace(/\D/g, ''))
    if (doc && doc.tipo === 'CIOT' && doc.status !== 'CANCELADO') {
      merged.ciot = doc.chaveAcesso ?? undefined
      const p = (doc.payload ?? {}) as { contratante?: { nome?: string; documento?: string } }
      if (!merged.contratante && p.contratante) merged.contratante = { nome: p.contratante.nome, documento: p.contratante.documento }
    }
  }

  if (dados.valePedagioRef && !dados.valePedagio) {
    const doc = await documentosRepo.buscarPorChave(dados.valePedagioRef)
    if (doc && doc.tipo === 'VALEPEDAGIO' && doc.status !== 'CANCELADO') {
      const p = (doc.payload ?? {}) as { cnpjFornecedor?: string }
      merged.valePedagio = {
        cnpjFornecedor: p.cnpjFornecedor,
        cnpjPagador: somenteDigitos(dados.emitente.documento),
        numeroCompra: doc.chaveAcesso ?? undefined,
        valor: doc.valorTotal ? Number(doc.valorTotal) : undefined,
        categoria: '06',
      }
    }
  }

  return merged
}

function montarDadosMdfe(dados: DadosEmitirMdfe, chave: string, cUF: string, cDV: string, cCod: string, protocolo: string, dhEmi: Date, cstat: string, xMotivo: string): DadosMdfeXml {
  const emitDoc = somenteDigitos(dados.emitente.documento)
  const propDoc = dados.veiculo?.proprietario?.documento ? somenteDigitos(dados.veiculo.proprietario.documento) : undefined
  return {
    chave,
    cUF,
    cMDF: cCod,
    cDV,
    serie: dados.serie,
    numero: dados.numero,
    modal: dados.modal,
    dhEmi: dataHoraSefaz(dhEmi),
    ufIni: dados.ufInicio,
    ufFim: dados.ufFim,
    cMunCarrega: dados.municipioCarregamento?.codMunicipio,
    xMunCarrega: dados.municipioCarregamento?.municipio,
    percurso: dados.percurso,
    dhIniViagem: dados.inicioViagem ? dataHoraSefaz(new Date(dados.inicioViagem)) : dataHoraSefaz(dhEmi),
    emit: {
      cnpj: emitDoc,
      ie: dados.emitente.ie,
      nome: dados.emitente.nome,
      fantasia: dados.emitente.fantasia,
      email: dados.emitente.endereco?.fone ? undefined : undefined,
      endereco: dados.emitente.endereco,
    },
    rntrc: dados.rntrc,
    ciot: dados.ciot,
    ciotCnpj: emitDoc,
    valePedagio: dados.valePedagio
      ? { cnpjForn: dados.valePedagio.cnpjFornecedor, cnpjPg: dados.valePedagio.cnpjPagador, nCompra: dados.valePedagio.numeroCompra, valor: dados.valePedagio.valor, categoria: dados.valePedagio.categoria }
      : undefined,
    contratante: dados.contratante ? { nome: dados.contratante.nome, cnpj: dados.contratante.documento ? somenteDigitos(dados.contratante.documento) : undefined } : undefined,
    veiculo: dados.veiculo
      ? {
          placa: dados.veiculo.placa,
          renavam: dados.veiculo.renavam,
          tara: dados.veiculo.tara,
          uf: dados.veiculo.uf,
          proprietario: dados.veiculo.proprietario
            ? { cnpj: propDoc && propDoc.length === 14 ? propDoc : undefined, cpf: propDoc && propDoc.length === 11 ? propDoc : undefined, rntrc: dados.veiculo.proprietario.rntrc, nome: dados.veiculo.proprietario.nome, ie: dados.veiculo.proprietario.ie, uf: dados.veiculo.proprietario.uf }
            : undefined,
          condutor: dados.veiculo.condutor ? { nome: dados.veiculo.condutor.nome, cpf: dados.veiculo.condutor.cpf ? somenteDigitos(dados.veiculo.condutor.cpf) : undefined } : undefined,
        }
      : undefined,
    documentos: dados.documentos.map((x) => ({ tipo: x.tipo, chave: somenteDigitos(x.chave), cMunDescarga: x.codMunDescarga, xMunDescarga: x.municipioDescarga })),
    seguros: dados.seguros,
    produtoPredominante: dados.produtoPredominante,
    ncm: dados.ncm,
    vCarga: dados.valorCarga,
    qCarga: dados.pesoKg,
    xObs: dados.observacoes,
    protocolo,
    dhRecbto: dataHoraSefaz(dhEmi),
    cstat,
    xMotivo,
  }
}

export async function emitirMdfe(dados: DadosEmitirMdfe): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_MDFE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_MDFE.AUTORIZADO,
    validar: () => validarMdfe(dados),
    persistir: async (cstat, codigo) => {
      // Resolve CIOT/Vale-Pedagio referenciados (ou deixa em branco).
      const dadosResolvidos = await resolverVinculosAntt(dados)
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf ?? dados.ufInicio)
      const emitCnpj = somenteDigitos(dados.emitente.documento)
      const numero = await resolverNumeroDocumento(`MDFE|${dados.serie}|${emitCnpj}`, dados.numero)
      const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: dados.emitente.documento, modelo: '58', serie: dados.serie, numero })
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()

      const dadosMdfe = montarDadosMdfe({ ...dadosResolvidos, numero }, chave, cUF, cDV, cCod, protocolo, dhEmi, cstat, codigo.mensagem)
      const xml = montarXmlMdfe(dadosMdfe)
      const pdfBase64 = await gerarDamdfe(dadosMdfe)

      const documento = await documentosRepo.criar({
        tipo: 'MDFE',
        chaveAcesso: chave,
        numero,
        serie: String(dados.serie),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: somenteDigitos(dados.emitente.documento),
        inicioViagem: dados.inicioViagem ? new Date(dados.inicioViagem) : null,
        xml,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      await documentosRepo.criarVinculos(
        documento.id,
        dados.documentos.map((d) => ({ tipoDocumento: d.tipo, chaveDocumento: somenteDigitos(d.chave) })),
      )

      return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
    },
  })
}

export async function cancelarMdfe(dados: DadosCancelarMdfe): Promise<RespostaCancelamento> {
  return processarCancelamento({
    tipo: 'MDFE',
    catalogo: CATALOGO_MDFE,
    chaveAcesso: somenteDigitos(dados.chaveAcesso),
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_MDFE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_MDFE.NAO_CONSTA,
    codigoJaCancelado: CODIGOS_MDFE.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_MDFE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_MDFE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_MDFE_HORAS,
    verificacaoExtra: (mdfe) => (mdfe.status === 'ENCERRADO' ? CATALOGO_MDFE[CODIGOS_MDFE.JA_ENCERRADO] : null),
    gerarEventoXml: (mdfe, protocolo, dhEvento) =>
      montarXmlEventoCancelamentoMdfe({
        chave: mdfe.chaveAcesso!,
        cOrgao: mdfe.chaveAcesso!.slice(0, 2),
        cnpj: mdfe.emitenteCnpj ?? undefined,
        dhEvento: dataHoraSefaz(dhEvento),
        nProtCancelado: mdfe.protocolo ?? '',
        justificativa: dados.justificativa ?? 'Cancelamento',
        nProtEvento: protocolo,
        cstat: '135',
        xMotivo: 'Evento registrado e vinculado ao MDF-e',
      }),
  })
}

// Encerra o MDF-e (evento 132). Passo obrigatorio antes de cancelar os CT-e.
export async function encerrarMdfe(dados: DadosEncerrarMdfe): Promise<RespostaCancelamento> {
  const simulado = resolverSimulacao(CATALOGO_MDFE, dados._simular)
  if (simulado && !simulado.sucesso) return rejeicaoCancelamento(simulado)

  const mdfe = await documentosRepo.buscarPorChave(somenteDigitos(dados.chaveAcesso))
  if (!mdfe || mdfe.tipo !== 'MDFE') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.NAO_CONSTA])

  if (!simulado) {
    if (mdfe.status === 'CANCELADO') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.JA_CANCELADO])
    if (mdfe.status === 'ENCERRADO') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.JA_POSSUI_ENCERRAMENTO])
  }

  const cstat = simulado?.cstat ?? CODIGOS_MDFE.ENCERRAMENTO_HOMOLOGADO
  const codigo = CATALOGO_MDFE[cstat]
  const protocolo = gerarProtocolo()
  const dhEvento = new Date()

  const xmlEvento = montarXmlEventoEncerramentoMdfe({
    chave: mdfe.chaveAcesso!,
    cOrgao: mdfe.chaveAcesso!.slice(0, 2),
    cnpj: mdfe.emitenteCnpj ?? undefined,
    dhEvento: dataHoraSefaz(dhEvento),
    nProtEncerrado: mdfe.protocolo ?? '',
    cMunEncerramento: dados.municipioEncerramento,
    ufEncerramento: dados.ufEncerramento,
    nProtEvento: protocolo,
    cstat: '135',
    xMotivo: 'Evento registrado e vinculado ao MDF-e',
  })

  await documentosRepo.atualizar(mdfe.id, {
    status: 'ENCERRADO',
    cstat,
    motivo: codigo.mensagem,
    encerradoEm: dhEvento,
    protocoloCancelamento: protocolo,
    xmlEvento,
  })

  return {
    sucesso: true,
    cstat,
    mensagem: codigo.mensagem,
    protocolo,
    arquivos: montarLinksArquivos(mdfe.chaveAcesso, true),
    aviso: AVISO_TREINAMENTO,
  }
}
