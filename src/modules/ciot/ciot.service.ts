// ─────────────────────────────────────────────
// Service do CIOT (Codigo Identificador da Operacao de Transporte - ANTT).
// Regras reais: frete abaixo do piso bloqueia geracao (CIOT-102),
// cancelamento so ate 24h ANTES do inicio do transporte, encerramento em ate
// 5 dias do termino previsto (depois disso, automatico).
// "Documento" = JSON de retorno da integradora + comprovante PDF.
// ─────────────────────────────────────────────

import { CATALOGO_CIOT, CODIGOS_CIOT, FORMAS_PAGAMENTO_OUTROS } from '../../catalogos/ciot'
import { Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { DocumentoDoEvento, processarEvento, RespostaEvento } from '../../shared/motor/evento'
import { umPorVez } from '../../shared/motor/fila'
import { BadRequest } from '../../shared/erros/erros-http'
import { ambiente } from '../../config/ambiente'
import { cpfOuCnpjValido, limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { gerarCiot, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { adicionarDias, passouDaAntecedencia } from '../../shared/utils/datas'
import { dataHoraSefaz, dataIso } from '../../shared/xml/base-xml'
import { montarRetornoCiot, montarRetornoEventoCiot } from '../../shared/xml/ciot-vpo'
import { gerarComprovanteCiot } from '../../shared/pdf/comprovantes-antt.pdf'
import { calcularPisoMinimo } from './ciot.piso'
import { DadosEmitirCiot, DadosCancelarCiot, DadosEncerrarCiot, DadosRetificarCiot } from './ciot.schemas'

// Placa antiga (AAA9999) ou Mercosul (AAA9A99) - regra B4 do DCS.
const PLACA = /^[A-Z]{3}\d[A-Z0-9]\d{2}$/

// Contratado pessoa fisica e sempre TAC: nao aceita TipoPagamento 5 (Outros).
function pagamentoVedadoAoTac(dados: DadosEmitirCiot): boolean {
  if (limparDocumento(dados.contratado.documento).length !== 11) return false
  const forma = dados.frete.formaPagamento.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]+/g, ' ')
  return FORMAS_PAGAMENTO_OUTROS.some((f) => forma.includes(f))
}

// Regra B18 do DCS (campo opcional no sandbox).
function pesoInvalido(peso?: number): boolean {
  return peso !== undefined && (peso <= 0 || peso >= 9_999_999.99)
}

// Piso da operacao: calculado pela tabela da ANTT ou, faltando dados, o que o cliente informou.
function pisoMinimoDe(d: DadosEmitirCiot): number | undefined {
  if (d.tipoOperacao !== 1) return undefined
  const { distanciaKm, altoDesempenho = false, apenasTracao = false, retornoVazioKm } = d
  if (!distanciaKm || !d.veiculo.eixos || !d.carga.tipoCarga) return d.frete.pisoMinimo
  return calcularPisoMinimo({ distanciaKm, eixos: d.veiculo.eixos, tipoCarga: d.carga.tipoCarga, altoDesempenho, apenasTracao, retornoVazioKm }).pisoMinimo
}

function validarCiot(dados: DadosEmitirCiot): Codigo | null {
  if (!cpfOuCnpjValido(dados.contratante.documento)) return CATALOGO_CIOT[CODIGOS_CIOT.CONTRATANTE_INVALIDO]
  if (!cpfOuCnpjValido(dados.contratado.documento)) return CATALOGO_CIOT[CODIGOS_CIOT.CONTRATADO_INVALIDO]
  if (!dados.veiculo.placa) return CATALOGO_CIOT[CODIGOS_CIOT.VEICULO_NAO_INFORMADO]
  if (!PLACA.test(dados.veiculo.placa)) return CATALOGO_CIOT[CODIGOS_CIOT.PLACA_INVALIDA]
  if (!dados.carga.origem || !dados.carga.destino) return CATALOGO_CIOT[CODIGOS_CIOT.ROTA_NAO_INFORMADA]
  if (!dados.frete.formaPagamento) return CATALOGO_CIOT[CODIGOS_CIOT.PAGAMENTO_NAO_INFORMADO]
  if (pagamentoVedadoAoTac(dados)) return CATALOGO_CIOT[CODIGOS_CIOT.PAGAMENTO_NAO_PERMITIDO_TAC]
  if (pesoInvalido(dados.carga.pesoKg)) return CATALOGO_CIOT[CODIGOS_CIOT.PESO_INVALIDO]
  // A ANTT compara DATAS (sem hora), no horario de Brasilia.
  const inicio = dataIso(new Date(dados.inicioViagem))
  const agora = new Date()
  if (inicio < dataIso(agora)) return CATALOGO_CIOT[CODIGOS_CIOT.INICIO_ANTERIOR_HOJE]
  if (inicio > dataIso(adicionarDias(agora, 30))) return CATALOGO_CIOT[CODIGOS_CIOT.INICIO_ALEM_30_DIAS]
  if (dados.fimViagem) {
    const fim = dataIso(new Date(dados.fimViagem))
    if (fim < inicio) return CATALOGO_CIOT[CODIGOS_CIOT.FIM_ANTES_DO_INICIO]
    if (fim > dataIso(adicionarDias(new Date(dados.inicioViagem), 90))) return CATALOGO_CIOT[CODIGOS_CIOT.INTERVALO_ALEM_90_DIAS]
  }
  if (Number(dados.frete.valor.toFixed(2)) <= 0) return CATALOGO_CIOT[CODIGOS_CIOT.FRETE_NAO_INFORMADO]
  // Regra ANTT: na carga lotacao, frete abaixo do piso minimo bloqueia a geracao.
  if (dados.frete.valor < (pisoMinimoDe(dados) ?? 0)) return CATALOGO_CIOT[CODIGOS_CIOT.FRETE_ABAIXO_PISO]
  return null
}

// Codigo numerico de N digitos derivado de forma simples (verificador/senha).
function digitos(n: number): string {
  return String(Math.floor(Math.random() * Math.pow(10, n))).padStart(n, '0')
}

interface Identificacao {
  ciot: string
  verificador: string
  senha: string
  dhEmi: Date
  aviso: string
}

function gerarPdfCiot(dados: DadosEmitirCiot, id: Identificacao): Promise<string> {
  const { ciot, verificador, senha, dhEmi, aviso } = id
  return gerarComprovanteCiot({
    ciot,
    verificador,
    senha,
    dataDeclaracao: dataHoraSefaz(dhEmi).replace('T', ' ').slice(0, 19),
    contratante: { doc: limparDocumento(dados.contratante.documento), nome: dados.contratante.nome },
    contratado: { doc: limparDocumento(dados.contratado.documento), nome: dados.contratado.nome },
    veiculoPlaca: dados.veiculo.placa,
    origem: dados.carga.origem,
    destino: dados.carga.destino,
    inicioViagem: dataIso(new Date(dados.inicioViagem)),
    fimViagem: dados.fimViagem && dataIso(new Date(dados.fimViagem)),
    pesoKg: dados.carga.pesoKg,
    valorFrete: dados.frete.valor,
    formaPagamento: dados.frete.formaPagamento,
    aviso,
  })
}

export async function emitirCiot(dados: DadosEmitirCiot): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_CIOT,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_CIOT.GERADO,
    validar: () => validarCiot(dados),
    persistir: async (cstat, codigo) => {
      const ciot = gerarCiot()
      const verificador = digitos(4)
      const senha = digitos(7)
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()
      const inicioViagem = new Date(dados.inicioViagem)

      const retornoJson = montarRetornoCiot({
        idViagem: Math.floor(Math.random() * 9_000_000) + 1_000_000,
        ciot,
        verificador,
        senha,
        dataDeclaracao: dataHoraSefaz(dhEmi).replace('T', ' ').slice(0, 19),
        numeroDocumento: dados.numero === undefined ? undefined : String(dados.numero),
        distancia: dados.distanciaKm,
        tipoCarga: dados.carga.tipoCarga,
        tipoOperacao: dados.tipoOperacao,
      })

      const pdfBase64 = await gerarPdfCiot(dados, { ciot, verificador, senha, dhEmi, aviso: codigo.mensagem })

      const documento = await documentosRepo.criar({
        tipo: 'CIOT',
        chaveAcesso: ciot,
        numero: dados.numero === undefined ? undefined : String(dados.numero),
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        emitenteCnpj: limparDocumento(dados.contratante.documento),
        destinatarioDoc: limparDocumento(dados.contratado.documento),
        valorTotal: dados.frete.valor,
        inicioViagem,
        xml: retornoJson,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: ciot, protocolo, xml: retornoJson, pdfBase64, dados: { verificador, senha, pisoMinimo: pisoMinimoDe(dados) } }
    },
  })
}

// No leiaute da ANTT as operacoes levam 16 digitos: CIOT (12) + verificador (4).
// Aqui os 12 digitos sozinhos tambem servem.
function separarCiot(informado: string): { chave: string; verificador: string | null } {
  const digitosCiot = somenteDigitos(informado)
  return digitosCiot.length === 16 ? { chave: digitosCiot.slice(0, 12), verificador: digitosCiot.slice(12) } : { chave: digitosCiot, verificador: null }
}

function dadosDoRetorno(documento: DocumentoDoEvento): { Verificador: string; Senha: string } {
  return JSON.parse(documento.xml ?? '{}').Objeto.CIOT.Dados
}

// CIOT inexistente (verificador nao confere), cancelado ou ja encerrado.
function situacaoImpede(documento: DocumentoDoEvento, verificador: string | null): Codigo | null {
  if (verificador && dadosDoRetorno(documento).Verificador !== verificador) return CATALOGO_CIOT[CODIGOS_CIOT.NAO_ENCONTRADO]
  if (documento.status === 'CANCELADO') return CATALOGO_CIOT[CODIGOS_CIOT.JA_CANCELADO]
  if (documento.status === 'ENCERRADO') return CATALOGO_CIOT[CODIGOS_CIOT.JA_ENCERRADO]
  return null
}

const payloadDe = (documento: DocumentoDoEvento) => documento.payload as unknown as DadosEmitirCiot

// Ultimo dia (Brasilia) para encerrar. Null se o termino nao foi informado.
function limiteEncerramento(documento: DocumentoDoEvento): string | null {
  const { fimViagem } = payloadDe(documento)
  return fimViagem ? dataIso(adicionarDias(new Date(fimViagem), ambiente.PRAZO_ENCERRAMENTO_CIOT_DIAS)) : null
}

function registrarEncerramento(chaveAcesso: string, dados: object, opcoes: Pick<Parameters<typeof processarEvento>[0], 'validar' | 'simular' | 'descricao'>): Promise<RespostaEvento> {
  return processarEvento({
    ...opcoes,
    tipo: 'CIOT',
    catalogo: CATALOGO_CIOT,
    chaveAcesso,
    codigoSucesso: CODIGOS_CIOT.ENCERRAMENTO_EFETUADO,
    codigoNaoEncontrado: CODIGOS_CIOT.NAO_ENCONTRADO,
    tpEvento: 'EncerramentoOperacaoTransporte',
    dados,
    gerarXml: ({ documento, protocolo, dhEvento }) =>
      montarRetornoEventoCiot({ ciotComVerificador: chaveAcesso + dadosDoRetorno(documento).Verificador, campoData: 'DataEncerramento', dataHora: dataHoraSefaz(dhEvento).slice(0, 19), protocolo }),
    // Sucesso forcado por _simular nao reabre um CIOT cancelado.
    mudanca: ({ documento, dhEvento }) =>
      documento.status === 'AUTORIZADO'
        ? { status: 'ENCERRADO', cstat: CODIGOS_CIOT.ENCERRAMENTO_EFETUADO, motivo: CATALOGO_CIOT[CODIGOS_CIOT.ENCERRAMENTO_EFETUADO].mensagem, encerradoEm: dhEvento }
        : {},
  })
}

// Encerramento automatico (Portaria SUROC 6/2026, arts. 18 I e 20 II): nao ha
// agendador, entao ele e aplicado quando o CIOT vencido volta a ser usado.
export async function encerrarCiotVencido(chaveAcesso: string): Promise<void> {
  const vencido = (documento: DocumentoDoEvento) => {
    const limite = limiteEncerramento(documento)
    return documento.status === 'AUTORIZADO' && limite !== null && dataIso(new Date()) > limite
  }
  const documento = await documentosRepo.buscarPorChave(chaveAcesso)
  if (documento?.tipo !== 'CIOT' || !vencido(documento)) return
  await registrarEncerramento(chaveAcesso, { automatico: true }, {
    descricao: 'Encerramento automatico da operacao de transporte',
    // Confere de novo ja dentro da fila do documento.
    validar: (atual) => (vencido(atual) ? null : CATALOGO_CIOT[CODIGOS_CIOT.JA_ENCERRADO]),
  })
}

export async function encerrarCiot(dados: DadosEncerrarCiot): Promise<RespostaEvento> {
  const { chave, verificador } = separarCiot(dados.ciot)
  await encerrarCiotVencido(chave)
  return registrarEncerramento(chave, dados, {
    descricao: 'Encerramento da operacao de transporte',
    simular: dados._simular,
    validar: (documento) => {
      const impedimento = situacaoImpede(documento, verificador)
      if (impedimento) return impedimento
      const lotacao = (payloadDe(documento).tipoOperacao ?? 1) === 1
      if (lotacao && dados.pesoKg === undefined) return CATALOGO_CIOT[CODIGOS_CIOT.PESO_OBRIGATORIO_LOTACAO]
      if (!lotacao && dados.pesoKg !== undefined) return CATALOGO_CIOT[CODIGOS_CIOT.PESO_VEDADO_FRACIONADA]
      if (pesoInvalido(dados.pesoKg)) return CATALOGO_CIOT[CODIGOS_CIOT.PESO_INVALIDO]
      if (documento.inicioViagem && dataIso(new Date()) < dataIso(documento.inicioViagem)) return CATALOGO_CIOT[CODIGOS_CIOT.ENCERRAMENTO_ANTES_DO_INICIO]
      return null
    },
  })
}

// Retificacao: so carga fracionada, ate o encerramento (Portaria SUROC 6/2026,
// art. 20 I; DCS servico 05).
export async function retificarCiot(dados: DadosRetificarCiot): Promise<RespostaEvento> {
  if (dados.valorFrete === undefined && dados.pesoKg === undefined) throw new BadRequest('Informe valorFrete e/ou pesoKg para retificar')
  const { chave, verificador } = separarCiot(dados.ciot)
  await encerrarCiotVencido(chave)

  // Uma retificacao por vez: o PDF novo sai do documento lido aqui.
  return umPorVez(`retificar|${chave}`, async () => {
    const atual = await documentosRepo.buscarPorChave(chave)
    const novo = atual?.tipo === 'CIOT' ? await montarRetificado(atual, dados) : null
    return processarEvento({
      tipo: 'CIOT',
      catalogo: CATALOGO_CIOT,
      chaveAcesso: chave,
      simular: dados._simular,
      codigoSucesso: CODIGOS_CIOT.RETIFICACAO_EFETUADA,
      codigoNaoEncontrado: CODIGOS_CIOT.NAO_ENCONTRADO,
      tpEvento: 'RetificacaoOperacaoTransporte',
      descricao: 'Retificacao da operacao de transporte',
      dados,
      validar: (documento) => {
        const impedimento = situacaoImpede(documento, verificador)
        if (impedimento) return impedimento
        if (payloadDe(documento).tipoOperacao !== 2) return CATALOGO_CIOT[CODIGOS_CIOT.RETIFICACAO_VEDADA_LOTACAO]
        if (dados.valorFrete !== undefined && Number(dados.valorFrete.toFixed(2)) <= 0) return CATALOGO_CIOT[CODIGOS_CIOT.FRETE_NAO_INFORMADO]
        if (pesoInvalido(dados.pesoKg)) return CATALOGO_CIOT[CODIGOS_CIOT.PESO_INVALIDO]
        return null
      },
      gerarXml: ({ documento, protocolo, dhEvento }) =>
        montarRetornoEventoCiot({ ciotComVerificador: chave + dadosDoRetorno(documento).Verificador, campoData: 'DataRetificacao', dataHora: dataHoraSefaz(dhEvento).slice(0, 19), protocolo }),
      mudanca: ({ documento }) => (novo && documento.status === 'AUTORIZADO' ? novo : {}),
    })
  })
}

async function montarRetificado(documento: DocumentoDoEvento, dados: DadosRetificarCiot) {
  const original = payloadDe(documento)
  const payload: DadosEmitirCiot = {
    ...original,
    frete: { ...original.frete, valor: dados.valorFrete ?? original.frete.valor },
    carga: { ...original.carga, pesoKg: dados.pesoKg ?? original.carga.pesoKg },
  }
  const { Verificador: verificador, Senha: senha } = dadosDoRetorno(documento)
  const pdfBase64 = await gerarPdfCiot(payload, { ciot: documento.chaveAcesso ?? '', verificador, senha, dhEmi: documento.emitidoEm, aviso: CATALOGO_CIOT[CODIGOS_CIOT.RETIFICACAO_EFETUADA].mensagem })
  return { payload: payload as object, valorTotal: payload.frete.valor, pdfBase64 }
}

export async function cancelarCiot(dados: DadosCancelarCiot): Promise<RespostaCancelamento> {
  const { chave, verificador } = separarCiot(dados.ciot)
  await encerrarCiotVencido(chave)
  return processarCancelamento({
    tipo: 'CIOT',
    catalogo: CATALOGO_CIOT,
    chaveAcesso: chave,
    justificativa: dados.justificativa,
    simular: dados._simular,
    exigeJustificativa: false,
    codigoSucesso: CODIGOS_CIOT.CANCELAMENTO_EFETUADO,
    codigoNaoEncontrado: CODIGOS_CIOT.NAO_ENCONTRADO,
    codigoJaCancelado: CODIGOS_CIOT.JA_CANCELADO,
    codigoPrazoExcedido: CODIGOS_CIOT.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_CIOT.PRAZO_CANCELAMENTO_EXCEDIDO,
    verificacaoExtra: (documento) => {
      const impedimento = situacaoImpede(documento, verificador)
      if (impedimento) return impedimento
      return dados.justificativa?.trim() ? null : CATALOGO_CIOT[CODIGOS_CIOT.MOTIVO_OBRIGATORIO]
    },
    // Prazo proprio: passou de (inicioViagem - 24h)?
    verificarPrazo: (ciot) => (ciot.inicioViagem ? passouDaAntecedencia(ciot.inicioViagem, 24) : false),
  })
}
