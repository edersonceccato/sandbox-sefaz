// ─────────────────────────────────────────────
// Eventos da NF-e e consulta de status do servico.
//   110110 Carta de Correcao (MOC 7.0 - Visao Geral, item 5.10)
//   110130 Comprovante de Entrega e 110131, o cancelamento dele (NT 2021.001 v1.01)
//   210200, 210210, 210220 e 210240 Manifestacao do Destinatario (NT 2020.001; prazos do Ajuste SINIEF 14/26)
// Fontes: https://www.confaz.fazenda.gov.br/legislacao/arquivo-manuais/moc7-visao-geral.pdf
//         https://dfe-portal.svrs.rs.gov.br/NFE/Documentos
// O MOC 7.0 e o Ajuste SINIEF 07/05 (clausula 14a-A) nao fixam prazo para a carta de correcao.
// O cancelamento (110111) fica em nfe.service.ts.
// ─────────────────────────────────────────────

import { createHash } from 'node:crypto'
import { DocumentoEvento } from '@prisma/client'
import { CATALOGO_NFE, CODIGOS_NFE } from '../../catalogos/nfe'
import { Codigo } from '../../catalogos/tipos'
import { DocumentoDoEvento, processarEvento, RespostaEvento } from '../../shared/motor/evento'
import { AVISO_TREINAMENTO, conferirSucessoSimulado, rejeicaoCancelamento, resolverSimulacao } from '../../shared/motor/motor'
import { prazoExpirado } from '../../shared/utils/datas'
import { cnpjValido, cpfValido, limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { detalheCancelamentoEntrega, detalheCartaCorrecao, detalheComprovanteEntrega, detalheManifestacao, montarXmlEventoNfe, montarXmlStatusNfe } from '../../shared/xml/nfe.xml'
import { CANC_ENTREGA, codigoChaveNaoEncontrada, comprovantesAtivos, CONFIRMACAO, ENTREGA, MANIFESTACOES_CONCLUSIVAS } from './nfe.service'
import { DadosCancelarEntregaNfe, DadosCartaCorrecaoNfe, DadosComprovanteEntregaNfe, DadosManifestacaoNfe } from './nfe.schemas'

const CARTA_CORRECAO = '110110'
const LIMITE_CARTAS = 20
const AMBIENTE_NACIONAL = '91'

interface OpcoesEventoNfe {
  dados: { chaveAcesso: string; _simular?: string | number }
  gravar?: object // o que vai para o banco, quando difere do payload
  tpEvento: string
  descEvento: string
  codigoModelo: string // rejeicao quando a chave e de NFC-e
  nacional?: boolean // evento recebido pelo Ambiente Nacional (cOrgao 91)
  schemaInvalido?: boolean
  xEvento?: string
  autor?: string // CNPJ ou CPF; sem ele, o emitente
  aceitaCancelada?: boolean
  validar?: (documento: DocumentoDoEvento, anteriores: DocumentoEvento[]) => string | Codigo | null
  detalhe: (chave: string) => string
}

// Regras comuns aos eventos; as especificas vem em "validar" (cStat ou null).
async function registrarEvento(o: OpcoesEventoNfe): Promise<RespostaEvento> {
  const chave = limparDocumento(o.dados.chaveAcesso)
  if (!o.dados._simular) {
    if (o.schemaInvalido) return rejeicaoCancelamento(CATALOGO_NFE[CODIGOS_NFE.EVENTO_FORA_DO_SCHEMA])
    if (chave.slice(20, 22) === '65') return rejeicaoCancelamento(CATALOGO_NFE[o.codigoModelo])
  }
  return processarEvento({
    tipo: 'NFE',
    catalogo: CATALOGO_NFE,
    chaveAcesso: chave,
    simular: o.dados._simular,
    codigoSucesso: CODIGOS_NFE.EVENTO_REGISTRADO,
    codigoNaoEncontrado: codigoChaveNaoEncontrada(chave),
    tpEvento: o.tpEvento,
    descricao: o.descEvento,
    dados: o.gravar ?? o.dados,
    validar: (documento, anteriores) => {
      const reprovado = documento.status !== 'AUTORIZADO' && !o.aceitaCancelada ? '580' : o.validar?.(documento, anteriores)
      return typeof reprovado === 'string' ? CATALOGO_NFE[reprovado] : (reprovado ?? null)
    },
    gerarXml: ({ documento, protocolo, dhEvento, nSeqEvento }) =>
      montarXmlEventoNfe({
        tpEvento: o.tpEvento,
        nSeqEvento,
        descEvento: o.descEvento,
        xEvento: o.xEvento ?? o.descEvento,
        detalhe: o.detalhe(chave),
        chave,
        cOrgao: o.nacional ? AMBIENTE_NACIONAL : chave.slice(0, 2),
        autor: o.autor ?? documento.emitenteCnpj ?? '',
        dhEvento: dataHoraSefaz(dhEvento),
        protocolo,
        cstat: CODIGOS_NFE.EVENTO_REGISTRADO,
        xMotivo: CATALOGO_NFE[CODIGOS_NFE.EVENTO_REGISTRADO].mensagem,
      }),
  })
}

// Tamanho e caracteres (ate U+00FF) dos textos no schema do evento.
const foraDoTamanho = (texto: string, min: number, max: number) => {
  const limpo = texto.trim().replace(/\s+/g, ' ')
  return limpo.length < min || limpo.length > max || /[^\u0000-\u00ff]/u.test(limpo)
}

export function registrarCartaCorrecaoNfe(dados: DadosCartaCorrecaoNfe): Promise<RespostaEvento> {
  return registrarEvento({
    dados,
    tpEvento: CARTA_CORRECAO,
    descEvento: 'Carta de Correcao',
    xEvento: 'Carta de Correção registrada',
    codigoModelo: '784',
    schemaInvalido: foraDoTamanho(dados.correcao, 15, 1000),
    validar: (_documento, anteriores) => (anteriores.filter((e) => e.tpEvento === CARTA_CORRECAO).length >= LIMITE_CARTAS ? '594' : null),
    detalhe: () => detalheCartaCorrecao(dados.correcao),
  })
}

export function registrarComprovanteEntregaNfe(dados: DadosComprovanteEntregaNfe): Promise<RespostaEvento> {
  const agora = new Date()
  const entrega = dados.dataHoraEntrega ? new Date(dados.dataHoraEntrega) : agora
  const dhHash = dados.dataHoraHash ? new Date(dados.dataHoraHash) : agora
  // hashComprovante = Base64 do SHA-1 de (chave da NF-e + Base64 da imagem), campo P35 da NT.
  const hash = dados.hashComprovante ?? createHash('sha1').update(limparDocumento(dados.chaveAcesso) + dados.imagemBase64).digest('base64')
  const { imagemBase64, ...semImagem } = dados
  return registrarEvento({
    dados,
    gravar: { ...semImagem, hashComprovante: hash },
    tpEvento: ENTREGA,
    descEvento: 'Comprovante de Entrega da NF-e',
    codigoModelo: '450',
    nacional: true,
    schemaInvalido: foraDoTamanho(dados.recebedor.documento, 2, 20) || foraDoTamanho(dados.recebedor.nome, 2, 60) || !/^[A-Za-z0-9+/]{27}=$/.test(hash),
    validar: (documento, anteriores) => {
      if (entrega > new Date()) return '821'
      if (dhHash > new Date()) return '822'
      // Compara em segundos, como no XML (dhEmi nao leva milissegundos).
      const emissao = Math.floor(documento.emitidoEm.getTime() / 1000) * 1000
      if (entrega.getTime() < emissao) return '823'
      if (dhHash.getTime() < emissao) return '824'
      return comprovantesAtivos(anteriores).length ? '825' : null
    },
    detalhe: (chave) =>
      detalheComprovanteEntrega({
        cUF: chave.slice(0, 2),
        dhEntrega: dataHoraSefaz(entrega),
        documento: dados.recebedor.documento,
        nome: dados.recebedor.nome,
        latitude: dados.latitude,
        longitude: dados.longitude,
        hash,
        dhHash: dataHoraSefaz(dhHash),
      }),
  })
}

export function cancelarComprovanteEntregaNfe(dados: DadosCancelarEntregaNfe): Promise<RespostaEvento> {
  const protocolo = somenteDigitos(dados.protocoloEvento)
  return registrarEvento({
    dados,
    tpEvento: CANC_ENTREGA,
    descEvento: 'Cancelamento Comprovante de Entrega da NF-e',
    codigoModelo: '450',
    nacional: true,
    schemaInvalido: protocolo.length !== 15,
    validar: (_documento, anteriores) => {
      const entregas = anteriores.filter((e) => e.tpEvento === ENTREGA)
      if (!entregas.length) return '459'
      if (!entregas.some((e) => e.protocolo === protocolo)) return '460'
      return comprovantesAtivos(anteriores).some((e) => e.protocolo === protocolo) ? null : '573'
    },
    detalhe: (chave) => detalheCancelamentoEntrega(chave.slice(0, 2), protocolo),
  })
}

const MANIFESTACOES = {
  confirmacao: [CONFIRMACAO, 'Confirmacao da Operacao'],
  ciencia: ['210210', 'Ciencia da Operacao'],
  desconhecimento: ['210220', 'Desconhecimento da Operacao'],
  naoRealizada: ['210240', 'Operacao nao Realizada'],
} as const

// Manifestacao do destinatario: ate 2 de cada tipo conclusivo (vale a ultima) e 1 ciencia.
export function manifestarNfe(dados: DadosManifestacaoNfe): Promise<RespostaEvento> {
  const { tipo, justificativa } = dados
  const [tpEvento, descEvento] = MANIFESTACOES[tipo]
  const autor = limparDocumento(dados.documentoDestinatario)
  const ciencia = tipo === 'ciencia'
  const prazoDias = ciencia ? 10 : 90
  // xJust so existe no schema do desconhecimento (opcional) e da operacao nao realizada.
  const aceitaJustificativa = tipo === 'desconhecimento' || tipo === 'naoRealizada'
  // A SEFAZ confere o CNPJ base (8 posicoes) ou o CPF inteiro.
  const base = (doc: string) => (doc.length === 14 ? doc.slice(0, 8) : doc)
  return registrarEvento({
    dados,
    tpEvento,
    descEvento,
    xEvento: `${descEvento} registrada`,
    codigoModelo: '450',
    nacional: true,
    autor,
    aceitaCancelada: true,
    schemaInvalido: justificativa !== undefined && (!aceitaJustificativa || foraDoTamanho(justificativa, 15, 255)),
    validar: (documento, anteriores) => {
      if (autor.length === 11 ? !cpfValido(autor) : !cnpjValido(autor)) return autor.length === 11 ? '490' : '489'
      if (base(autor) !== base(documento.destinatarioDoc ?? '')) return '575'
      if (tipo === 'naoRealizada' && !justificativa) return '595'
      const repetidos = anteriores.filter((e) => e.tpEvento === tpEvento).length
      if (ciencia && repetidos) return '573'
      if (repetidos >= 2) return '594'
      if (prazoExpirado(documento.emitidoEm, prazoDias * 24)) return { ...CATALOGO_NFE['596'], mensagem: `${CATALOGO_NFE['596'].mensagem} ${prazoDias} dias` }
      if (documento.status === 'CANCELADO' && ciencia) return '650'
      if (documento.status === 'CANCELADO' && tipo === 'desconhecimento') return '651'
      return ciencia && anteriores.some((e) => MANIFESTACOES_CONCLUSIVAS.includes(e.tpEvento)) ? '655' : null
    },
    // So falta justificativa na nao realizada quando o sucesso foi forcado via _simular.
    detalhe: () => detalheManifestacao(justificativa ?? (tipo === 'naoRealizada' ? 'Manifestacao simulada em ambiente de treinamento' : undefined)),
  })
}

// Status do servico (NFeStatusServico4, item 5.5 da Visao Geral). O sandbox esta sempre em operacao
// (107); 108 e 109 saem via _simular. O mesmo web service atende a NF-e e a NFC-e.
export function consultarStatusNfe({ uf, _simular }: { uf: string; _simular?: string }) {
  const simulado = resolverSimulacao(CATALOGO_NFE, _simular)
  conferirSucessoSimulado(simulado, CODIGOS_NFE.SERVICO_EM_OPERACAO)
  const codigo = simulado ?? CATALOGO_NFE[CODIGOS_NFE.SERVICO_EM_OPERACAO]
  const cUF = codigoUfPorSigla(uf)
  const dhRecbto = dataHoraSefaz(new Date())
  return {
    sucesso: codigo.sucesso,
    cstat: codigo.cstat,
    mensagem: codigo.mensagem,
    cUF,
    dhRecbto,
    xml: montarXmlStatusNfe({ cstat: codigo.cstat, xMotivo: codigo.mensagem, cUF, dhRecbto }),
    aviso: AVISO_TREINAMENTO,
  }
}
