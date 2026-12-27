// ─────────────────────────────────────────────
// Service do MDF-e (modelo 58): emissao, cancelamento (ate 24h) e
// ENCERRAMENTO (cStat 132), que muda o status para ENCERRADO - passo
// necessario para liberar o cancelamento dos CT-e transportados.
// As regras fiscais ficam em ./mdfe.regras.ts.
// Gera XML fiel (mdfeProc) + DAMDFE (pdfmake).
// ─────────────────────────────────────────────

import { umPorVez } from '../../shared/motor/fila'
import { CATALOGO_MDFE, CODIGOS_MDFE } from '../../catalogos/mdfe'
import { ambiente } from '../../config/ambiente'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import {
  processarEmissao,
  RespostaEmissao,
  RespostaCancelamento,
  conferirSucessoSimulado,
  resolverSimulacao,
  rejeicaoCancelamento,
  montarLinksArquivos,
  AVISO_TREINAMENTO,
} from '../../shared/motor/motor'
import { BadRequest } from '../../shared/erros/erros-http'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { CODIGO_UF, codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlMdfe, montarXmlEventoEncerramentoMdfe, montarXmlEventoCancelamentoMdfe, DadosMdfeXml } from '../../shared/xml/mdfe.xml'
import { gerarDamdfe } from '../../shared/pdf/damdfe.pdf'
import {
  CATEGORIA_POR_EIXOS,
  Violacao,
  codigoDaViolacao,
  condutoresDe,
  motivoChaveInvalida,
  normalizar,
  numeroParcela,
  proprietarioTerceiro,
  regraVioladaMdfe,
  tipoEmitenteDe,
  tipoTransportadorDe,
  validarMunicipio,
} from './mdfe.regras'
import { DadosEmitirMdfe, DadosCancelarMdfe, DadosEncerrarMdfe } from './mdfe.schemas'

// ciotResponsavel: CNPJ/CPF de quem gerou o CIOT referenciado.
type DadosResolvidos = DadosEmitirMdfe & { ciotResponsavel?: string }

// Busca o CIOT/VPO referenciado. Referencia errada nao tem cStat oficial: e erro da
// requisicao (400). Com _simular a resposta e forcada, entao a referencia so e ignorada.
async function buscarReferencia(campo: string, tipo: string, identificador: string, simular: unknown) {
  const doc = await documentosRepo.buscarPorChave(identificador)
  if (doc?.tipo === tipo && doc.status !== 'CANCELADO') return doc
  if (simular !== undefined && simular !== '') return null
  throw new BadRequest(`${campo} '${identificador}' ${doc?.tipo === tipo ? 'esta cancelado' : 'nao foi emitido neste sandbox'}`)
}

// Preenche infCIOT/valePed a partir do CIOT/Vale-Pedagio JA EMITIDOS neste sandbox.
// A referencia vence o preenchimento manual.
async function resolverVinculosAntt(dados: DadosEmitirMdfe): Promise<DadosResolvidos> {
  const merged: DadosResolvidos = { ...dados }

  if (dados.ciotRef) {
    // Aceita tambem os 16 digitos do comprovante: CIOT (12) + verificador (4).
    const doc = await buscarReferencia('ciotRef', 'CIOT', somenteDigitos(dados.ciotRef).slice(0, 12), dados._simular)
    if (doc) {
      const { contratante } = doc.payload as { contratante?: { nome?: string; documento?: string } }
      merged.ciot = doc.chaveAcesso ?? undefined
      merged.ciotResponsavel = contratante?.documento
      merged.contratante ??= contratante && { nome: contratante.nome, documento: contratante.documento }
    }
  }

  if (dados.valePedagioRef) {
    const doc = await buscarReferencia('valePedagioRef', 'VALEPEDAGIO', dados.valePedagioRef.trim(), dados._simular)
    if (doc) {
      const p = doc.payload as { cnpjFornecedor?: string; formaPagamento?: string; contratante?: { cnpj?: string }; veiculo?: { eixos?: number } }
      merged.valePedagio = {
        cnpjFornecedor: p.cnpjFornecedor,
        cnpjPagador: p.contratante?.cnpj,
        numeroCompra: doc.chaveAcesso ?? undefined,
        valor: doc.valorTotal ? Number(doc.valorTotal) : undefined,
        tipo: p.formaPagamento?.toUpperCase() === 'TAG' ? '01' : undefined,
        categoria: CATEGORIA_POR_EIXOS[p.veiculo?.eixos ?? 2] ?? '14',
      }
    }
  }

  return merged
}

function montarDadosMdfe(dados: DadosResolvidos, chave: string, cUF: string, cDV: string, cCod: string, protocolo: string, dhEmi: Date, cstat: string, xMotivo: string): DadosMdfeXml {
  const emitDoc = limparDocumento(dados.emitente.documento)
  // tpProp padrao: 0=TAC Agregado para pessoa fisica, 2=Outros para juridica.
  const proprietario = (p?: NonNullable<DadosEmitirMdfe['veiculo']>['proprietario']) => {
    const terceiro = proprietarioTerceiro(dados, p)
    const documento = limparDocumento(terceiro?.documento ?? '')
    return terceiro && { documento, rntrc: terceiro.rntrc, nome: terceiro.nome, ie: terceiro.ie, uf: terceiro.uf, tpProp: terceiro.tipo ?? (documento.length === 11 ? '0' : '2') }
  }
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
    tpEmit: tipoEmitenteDe(dados),
    tpTransp: tipoTransportadorDe(dados),
    emit: {
      cnpj: emitDoc.length === 11 ? undefined : emitDoc,
      cpf: emitDoc.length === 11 ? emitDoc : undefined,
      ie: dados.emitente.ie,
      nome: dados.emitente.nome,
      fantasia: dados.emitente.fantasia,
      fone: dados.emitente.fone,
      endereco: dados.emitente.endereco,
    },
    rntrc: dados.rntrc,
    ciot: dados.ciot,
    ciotResponsavel: dados.ciotResponsavel ?? emitDoc,
    valePedagio: dados.valePedagio && {
      cnpjForn: dados.valePedagio.cnpjFornecedor,
      // No leiaute, o pagador so e informado quando nao for o emitente do MDF-e.
      docPagador: limparDocumento(dados.valePedagio.cnpjPagador ?? '') === emitDoc ? undefined : dados.valePedagio.cnpjPagador,
      nCompra: dados.valePedagio.numeroCompra,
      valor: dados.valePedagio.valor,
      tipo: dados.valePedagio.tipo,
      categoria: dados.valePedagio.categoria,
    },
    contratante: dados.contratante,
    pagamento: dados.pagamento && { ...dados.pagamento, parcelas: dados.pagamento.parcelas?.map((x, i) => ({ ...x, numero: numeroParcela(x, i) })) },
    veiculo: dados.veiculo && {
      placa: dados.veiculo.placa,
      renavam: dados.veiculo.renavam,
      tara: dados.veiculo.tara,
      uf: dados.veiculo.uf,
      tpRod: dados.veiculo.tipoRodado ?? '06',
      tpCar: dados.veiculo.tipoCarroceria ?? '00',
      proprietario: proprietario(dados.veiculo.proprietario),
      condutores: condutoresDe(dados),
    },
    reboques: dados.reboques?.map((r) => ({ placa: r.placa, renavam: r.renavam, tara: r.tara, capKG: r.capacidadeKg, uf: r.uf, tpCar: r.tipoCarroceria ?? '00', proprietario: proprietario(r.proprietario) })),
    documentos: dados.documentos.map((x) => ({ tipo: x.tipo, chave: limparDocumento(x.chave), cMunDescarga: x.codMunDescarga && somenteDigitos(x.codMunDescarga), xMunDescarga: x.municipioDescarga })),
    seguros: dados.seguros,
    produtoPredominante: dados.produtoPredominante,
    ncm: dados.ncm,
    lotacao: dados.lotacao,
    vCarga: dados.valorCarga,
    qCarga: dados.pesoKg,
    xObs: dados.observacoes,
    protocolo,
    dhRecbto: dataHoraSefaz(dhEmi),
    cstat,
    xMotivo,
  }
}

// Uma emissao por vez para cada emitente: sem isso, pedidos simultaneos passariam
// juntos pela checagem de numero repetido (204) e de placa em aberto (611).
export async function emitirMdfe(dados: DadosEmitirMdfe): Promise<RespostaEmissao> {
  return umPorVez(`MDFE|${limparDocumento(dados.emitente.documento)}`, () => processarMdfe(dados))
}

async function processarMdfe(recebido: DadosEmitirMdfe): Promise<RespostaEmissao> {
  // CIOT/Vale-Pedagio referenciados entram antes da validacao: as regras valem para eles tambem.
  const dados = await resolverVinculosAntt(normalizar(recebido))
  return processarEmissao({
    catalogo: CATALOGO_MDFE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_MDFE.AUTORIZADO,
    validar: async () => {
      const violacao = await regraVioladaMdfe(dados)
      return violacao && codigoDaViolacao(violacao)
    },
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf ?? dados.ufInicio)
      const emitDoc = limparDocumento(dados.emitente.documento)
      const numero = await resolverNumeroDocumento(`MDFE|${dados.serie}|${emitDoc}`, dados.numero)
      const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: emitDoc, modelo: '58', serie: dados.serie, numero })
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()

      const dadosMdfe = montarDadosMdfe({ ...dados, numero }, chave, cUF, cDV, cCod, protocolo, dhEmi, cstat, codigo.mensagem)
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
        emitenteCnpj: emitDoc,
        inicioViagem: dados.inicioViagem ? new Date(dados.inicioViagem) : null,
        xml,
        pdfBase64,
        payload: recebido as object,
        emitidoEm: dhEmi,
        // Junto com o documento: se um falhar, nenhum dos dois fica gravado.
        vinculos: { createMany: { data: dados.documentos.map((d) => ({ tipoDocumento: d.tipo, chaveDocumento: limparDocumento(d.chave) })) } },
      })

      return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
    },
  })
}

// Chave do evento invalida (regra J07). Com _simular a resposta e forcada, entao nao confere.
function chaveEventoInvalida(chave: string, simular: unknown): RespostaCancelamento | null {
  if (simular !== undefined && simular !== '') return null
  const motivo = motivoChaveInvalida(chave, '58', 2012)
  return motivo === null ? null : rejeicaoCancelamento(codigoDaViolacao({ cstat: CODIGOS_MDFE.CHAVE_INVALIDA, complemento: `[Motivo: ${motivo}]` }))
}

export async function cancelarMdfe(dados: DadosCancelarMdfe): Promise<RespostaCancelamento> {
  const chaveAcesso = limparDocumento(dados.chaveAcesso)
  const chaveInvalida = chaveEventoInvalida(chaveAcesso, dados._simular)
  if (chaveInvalida) return chaveInvalida

  return processarCancelamento({
    tipo: 'MDFE',
    catalogo: CATALOGO_MDFE,
    chaveAcesso,
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_MDFE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: CODIGOS_MDFE.NAO_CONSTA,
    // Repetir o evento (mesmo nSeqEvento) cai na J08, que vem antes da K03 (218).
    codigoJaCancelado: CODIGOS_MDFE.DUPLICIDADE_EVENTO,
    codigoPrazoExcedido: CODIGOS_MDFE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_MDFE.FALHA_SCHEMA_EVENTO,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_MDFE_HORAS,
    verificacaoExtra: (mdfe) => (mdfe.status === 'ENCERRADO' ? CATALOGO_MDFE[CODIGOS_MDFE.JA_ENCERRADO] : null),
    gerarEventoXml: (mdfe, protocolo, dhEvento) =>
      montarXmlEventoCancelamentoMdfe({
        chave: chaveAcesso,
        autor: mdfe.emitenteCnpj ?? undefined,
        dhEvento: dataHoraSefaz(dhEvento),
        nProtMdfe: mdfe.protocolo ?? '',
        justificativa: dados.justificativa ?? 'Cancelamento simulado em treinamento',
        nProtEvento: protocolo,
      }),
  })
}

// Local do encerramento: o informado ou, se omitido, o primeiro municipio de descarga do MDF-e.
// cUF 99 e municipio 9999999 = exterior (regra 689).
function localEncerramento(dados: DadosEncerrarMdfe, payload: DadosEmitirMdfe): { cUF: string; cMun: string } | Violacao {
  const padrao = !dados.municipioEncerramento && !dados.ufEncerramento
  const uf = padrao ? payload.ufFim.toUpperCase() : dados.ufEncerramento?.toUpperCase()
  if (uf === 'EX') {
    const ok = !dados.municipioEncerramento || somenteDigitos(dados.municipioEncerramento) === '9999999'
    return ok ? { cUF: '99', cMun: '9999999' } : { cstat: '689' }
  }
  const cMun = somenteDigitos((padrao ? payload.documentos[0]?.codMunDescarga : dados.municipioEncerramento) ?? '')
  if (!cMun || (uf && !Object.hasOwn(CODIGO_UF, uf))) return { cstat: CODIGOS_MDFE.FALHA_SCHEMA_EVENTO }
  return validarMunicipio(cMun, uf, '714', '614') ?? { cUF: cMun.slice(0, 2), cMun }
}

// Encerra o MDF-e (evento 132). Passo obrigatorio antes de cancelar os CT-e.
export async function encerrarMdfe(dados: DadosEncerrarMdfe): Promise<RespostaCancelamento> {
  const simulado = resolverSimulacao(CATALOGO_MDFE, dados._simular)
  conferirSucessoSimulado(simulado, CODIGOS_MDFE.ENCERRAMENTO_HOMOLOGADO)
  if (simulado && !simulado.sucesso) return rejeicaoCancelamento(simulado)

  const chaveAcesso = limparDocumento(dados.chaveAcesso)
  const chaveInvalida = chaveEventoInvalida(chaveAcesso, dados._simular)
  if (chaveInvalida) return chaveInvalida
  const mdfe = await documentosRepo.buscarPorChave(chaveAcesso)
  if (!mdfe || mdfe.tipo !== 'MDFE') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.NAO_CONSTA])

  const local = localEncerramento(dados, mdfe.payload as unknown as DadosEmitirMdfe)
  if (!simulado) {
    // Mesma ordem do MOC: duplicidade do evento (J08), municipio (K02 a K04), cancelado (K06).
    if (mdfe.status === 'ENCERRADO') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.DUPLICIDADE_EVENTO])
    if ('cstat' in local) return rejeicaoCancelamento(codigoDaViolacao(local))
    if (mdfe.status === 'CANCELADO') return rejeicaoCancelamento(CATALOGO_MDFE[CODIGOS_MDFE.JA_CANCELADO])
  }

  const cstat = simulado?.cstat ?? CODIGOS_MDFE.ENCERRAMENTO_HOMOLOGADO
  const codigo = CATALOGO_MDFE[cstat]
  const protocolo = gerarProtocolo()
  const dhEvento = new Date()

  const xmlEvento = montarXmlEventoEncerramentoMdfe({
    chave: chaveAcesso,
    autor: mdfe.emitenteCnpj ?? undefined,
    dhEvento: dataHoraSefaz(dhEvento),
    nProtMdfe: mdfe.protocolo ?? '',
    ...('cstat' in local ? { cUF: chaveAcesso.slice(0, 2) } : local),
    nProtEvento: protocolo,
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
