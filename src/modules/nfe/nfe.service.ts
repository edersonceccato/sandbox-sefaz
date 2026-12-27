// ─────────────────────────────────────────────
// Service da NF-e (modelo 55).
// Rejeicoes reais (MOC 7.0 Anexo I + NT 2025.002), geracao de chave,
// XML fiel (nfeProc) + DANFE (pdfmake), gravacao e cancelamento (24h).
// ─────────────────────────────────────────────

import { umPorVez } from '../../shared/motor/fila'
import { CATALOGO_NFE, CODIGOS_NFE } from '../../catalogos/nfe'
import { CFOPS_DEVOLUCAO, CFOPS_NFE } from '../../catalogos/nfe-cfop'
import { Codigo } from '../../catalogos/tipos'
import { ambiente } from '../../config/ambiente'
import { BadRequest } from '../../shared/erros/erros-http'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { processarEmissao, RespostaEmissao, RespostaCancelamento } from '../../shared/motor/motor'
import { processarCancelamento } from '../../shared/motor/cancelamento'
import { cnpjValido, cpfValido, municipioIbgeValido, limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { ieValida } from '../../shared/utils/inscricao-estadual'
import { chaveAcessoValida, gerarChaveComPartes, gerarProtocolo } from '../../shared/utils/chave-acesso'
import { resolverNumeroDocumento } from '../../shared/repositorio/contadores.repository'
import { CODIGO_UF, codigoUfPorSigla } from '../../shared/utils/uf'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlNfe, montarXmlEventoCancelamentoNfe, DadosNfeXml, ItemNfe } from '../../shared/xml/nfe.xml'
import { gerarDanfe } from '../../shared/pdf/danfe.pdf'
import { DadosParticipante, participanteParaXml } from '../../shared/schemas/comuns'
import { DadosEmitirNfe, DadosCancelarNfe } from './nfe.schemas'
import { nfeRepo } from './nfe.repository'

const UFS_IBGE = Object.values(CODIGO_UF)
// UFs que nao aceitam destinatario "contribuinte ISENTO de IE" (regra E16a-30).
const UFS_SEM_ISENTO = ['AM', 'BA', 'CE', 'GO', 'MG', 'MS', 'MT', 'PA', 'PE', 'RN', 'SE', 'SP']
// CFOP que dispensam a referencia na devolucao (excecao da regra 321).
const DEVOLUCAO_SEM_REFERENCIA = ['1201', '1202', '1410', '1411', '5921', '6921']

// Arredonda para 2 casas sem o erro binario do JS (1.005 -> 1.01).
function arred(v: number): number {
  return Math.round(Number((v * 100).toPrecision(15))) / 100
}

const uf = (p: DadosParticipante) => (p.endereco?.uf ?? '').toUpperCase()
const isento = (ie?: string) => (ie ?? '').trim().toUpperCase() === 'ISENTO'

// idDest: 1=interna 2=interestadual (informado ou pela UF das partes).
function destinoOperacao(dados: DadosEmitirNfe): '1' | '2' {
  return dados.idDest ?? (uf(dados.destinatario) && uf(dados.destinatario) !== uf(dados.emitente) ? '2' : '1')
}

// Completa os itens (codigo, CFOP, unidade, valores). E a UNICA fonte dos
// valores usados na validacao, no XML e no DANFE.
export function completarItens(dados: DadosEmitirNfe): ItemNfe[] {
  const itens = dados.itens?.length ? dados.itens : [{ descricao: 'ITEM DE TREINAMENTO', valorTotal: dados.valorTotal }]
  const grupo = (dados.tpNF === '0' ? 1 : 5) + (destinoOperacao(dados) === '2' ? 1 : 0)
  return itens.map((item: NonNullable<DadosEmitirNfe['itens']>[number], i) => {
    const quantidade = Number((item.quantidade ?? 1).toFixed(4))
    const valorTotal = arred(item.valorTotal ?? (item.valorUnitario ?? 0) * quantidade)
    return {
      codigo: item.codigo ?? String(i + 1),
      descricao: item.descricao,
      // 00000000 = item sem classificacao possivel na tabela (regra 777, observacao 3).
      ncm: item.ncm === undefined ? '00000000' : somenteDigitos(item.ncm),
      cfop: item.cfop ? somenteDigitos(item.cfop) : `${grupo}${dados.finNFe === '4' ? '202' : '102'}`,
      unidade: item.unidade ?? 'UN',
      quantidade,
      valorUnitario: item.valorUnitario ?? (quantidade ? valorTotal / quantidade : 0),
      valorTotal,
    }
  })
}

// Campos que o schema XML exige e nao tem cStat proprio: erro 400 dizendo qual e.
function exigirLeiaute(dados: DadosEmitirNfe): void {
  const falha = (campo: string, regra: string) => {
    throw new BadRequest(`${campo}: ${regra} (schema XML da NF-e 4.00)`)
  }
  for (const papel of ['emitente', 'destinatario'] as const) {
    const p = dados[papel]
    const e = p.endereco ?? {}
    const obrigatorios: Array<[string, string | undefined, number]> = [
      ['endereco.logradouro', e.logradouro, 2],
      ['endereco.numero', e.numero, 1],
      ['endereco.bairro', e.bairro, 2],
      ['endereco.municipio', e.municipio, 2],
    ]
    for (const [campo, v, min] of [['nome', p.nome, 2] as [string, string, number], ...obrigatorios]) {
      const tamanho = (v ?? '').trim().length
      if (tamanho < min || tamanho > 60) falha(`${papel}.${campo}`, `obrigatorio, de ${min} a 60 caracteres`)
    }
    if (!e.codMunicipio) falha(`${papel}.endereco.codMunicipio`, 'obrigatorio (codigo IBGE)')
    if ((p.fantasia ?? '').length > 60) falha(`${papel}.fantasia`, 'ate 60 caracteres')
    if ((e.complemento ?? '').length > 60) falha(`${papel}.endereco.complemento`, 'ate 60 caracteres')
    if ((papel === 'emitente' || e.cep) && somenteDigitos(e.cep ?? '').length !== 8) falha(`${papel}.endereco.cep`, 'deve ter 8 digitos')
    const fone = p.fone ?? e.fone
    if (fone && !/^\d{6,14}$/.test(somenteDigitos(fone))) falha(`${papel}.fone`, 'deve ter de 6 a 14 digitos')
  }
  // O XML da NF-e so aceita caracteres ate o U+00FF (sem travessao longo, aspas curvas, emoji...).
  const invalido = JSON.stringify([dados.emitente, dados.destinatario, dados.itens, dados.naturezaOperacao, dados.informacoesComplementares]).match(/[^\u0000-\u00ff]/u)
  if (invalido) falha(`caractere "${invalido[0]}"`, 'nao permitido no XML')
}

// CNPJ/CPF, serie, municipio e IE do emitente (grupos B26 e C).
function regraEmitente(dados: DadosEmitirNfe): string | null {
  const { emitente } = dados
  const doc = limparDocumento(emitente.documento)
  const serie = Number(dados.serie)
  const ehCpf = doc.length === 11
  if (ehCpf ? !cpfValido(doc) : !cnpjValido(doc)) return ehCpf ? '401' : '207'
  if (serie > 889 && (serie < 920 || serie > 969)) return '244'
  if (ehCpf && serie < 920) return '495'
  if (!ehCpf && serie > 909) return '503'
  if (emitente.endereco?.codMunicipio) {
    if (!municipioIbgeValido(emitente.endereco.codMunicipio, UFS_IBGE)) return '272'
    if (somenteDigitos(emitente.endereco.codMunicipio).slice(0, 2) !== CODIGO_UF[uf(emitente)]) return '273'
  }
  if (isento(emitente.ie)) return '554'
  if (!emitente.ie || /^0*$/.test(somenteDigitos(emitente.ie))) return '229'
  if (!ieValida(emitente.ie, uf(emitente), false)) return '209'
  return null
}

// CNPJ/CPF, nome, endereco, municipio e IE do destinatario (grupo E).
function regraDestinatario(dados: DadosEmitirNfe): string | null {
  const { emitente, destinatario } = dados
  const doc = limparDocumento(destinatario.documento)
  if (doc.length === 11 ? !cpfValido(doc) : !cnpjValido(doc)) return doc.length === 11 ? '237' : '208'
  if (!destinatario.nome.trim()) return '724'
  if (!destinatario.endereco || !uf(destinatario)) return '726'
  if (uf(destinatario) === 'EX') return '720' // o sandbox nao tem idEstrangeiro
  if (destinatario.endereco.codMunicipio) {
    if (!municipioIbgeValido(destinatario.endereco.codMunicipio, UFS_IBGE)) return '274'
    if (somenteDigitos(destinatario.endereco.codMunicipio).slice(0, 2) !== CODIGO_UF[uf(destinatario)]) return '275'
  }
  const interestadual = destinoOperacao(dados) === '2'
  if (interestadual && uf(destinatario) === uf(emitente) && doc !== limparDocumento(emitente.documento)) return '772'
  if (interestadual && isento(destinatario.ie) && UFS_SEM_ISENTO.includes(uf(destinatario))) return '805'
  if (destinatario.ie && !ieValida(destinatario.ie, uf(destinatario))) return '210'
  return null
}

// Itens (grupo I). Devolve o codigo e o item, que vai no [nItem: n] da mensagem oficial.
function regraItens(dados: DadosEmitirNfe, itens: ItemNfe[]): { cstat: string; nItem: number } | null {
  const idDest = destinoOperacao(dados)
  for (const [i, item] of itens.entries()) {
    const erro = (cstat: string) => ({ cstat, nItem: i + 1 })
    const { ncm, cfop } = item
    if (ncm === '00') {
      if (dados.finNFe !== '3') return erro('471')
    } else if (ncm.length !== 8) return erro('777')

    if (!CFOPS_NFE.has(cfop)) return erro('770')
    const entrada = '123'.includes(cfop[0])
    if (entrada && dados.tpNF === '1') return erro('518')
    if (!entrada && dados.tpNF === '0') return erro('519')
    if ('37'.includes(cfop[0])) return erro('731')
    if ('26'.includes(cfop[0]) && idDest !== '2') return erro('732')
    if ('15'.includes(cfop[0]) && idDest !== '1') return erro('733')

    const devolucao = CFOPS_DEVOLUCAO.has(cfop)
    const excecao = ['1949', '2949'].includes(cfop) || (['5949', '6949'].includes(cfop) && ncm === '27112100')
    if (dados.finNFe === '4' && !devolucao && !excecao) return erro('327')
    // Complementar pode repetir o CFOP de devolucao da nota original.
    if (!['2', '4'].includes(dados.finNFe) && devolucao) return erro('328')

    // Tolerancia de 1 centavo; a folga extra cobre so o erro binario da subtracao.
    if (dados.finNFe === '1' && Math.abs(arred(item.valorUnitario * item.quantidade) - item.valorTotal) > 0.0101) return erro('629')
  }
  return null
}

// Documento referenciado (grupos B25 e BA) - formato da chave e situacao na base.
async function regraReferencia(dados: DadosEmitirNfe, itens: ItemNfe[]): Promise<string | null> {
  const chave = limparDocumento(dados.chaveReferenciada ?? '')
  if (!chave) {
    if (dados.finNFe === '2') return '254'
    if (dados.finNFe === '4' && !itens.every((i) => DEVOLUCAO_SEM_REFERENCIA.includes(i.cfop))) return '321'
    return null
  }
  if (chave.length !== 44) throw new BadRequest('chaveReferenciada deve ter 44 digitos')
  if (!chaveAcessoValida(chave)) return '547'
  if (!UFS_IBGE.includes(chave.slice(0, 2))) return '522'
  const ano = Number(chave.slice(2, 4))
  const mes = Number(chave.slice(4, 6))
  if (ano < 6 || ano > Number(dataHoraSefaz(new Date()).slice(2, 4)) || mes < 1 || mes > 12) return '524'
  const cpfNaChave = Number(chave.slice(22, 25)) >= 910
  const autor = cpfNaChave ? chave.slice(9, 20) : chave.slice(6, 20)
  if (cpfNaChave ? !cpfValido(autor) : !cnpjValido(autor)) return '552'
  if (!['55', '65', '59'].includes(chave.slice(20, 22))) return '679'
  if (/^0+$/.test(chave.slice(25, 34))) return '683'

  const mesmaUf = chave.slice(0, 2) === CODIGO_UF[uf(dados.emitente)]
  if (dados.finNFe === '2') {
    if (autor !== limparDocumento(dados.emitente.documento)) return '269'
    if (!mesmaUf) return '678'
  }
  // A base do sandbox so tem NF-e (modelo 55).
  if (chave.slice(20, 22) !== '55') return null
  const original = await documentosRepo.buscarPorChave(chave)
  if (!original) return mesmaUf ? '267' : null
  if (dados.finNFe === '2') {
    if (original.finNFe === '2') return '268'
    if (original.status === 'CANCELADO') return '686'
  }
  // Tolerancia oficial de R$ 1,00 no valor devolvido.
  if (dados.finNFe === '4' && dados.valorTotal > Number(original.valorTotal) + 1) return '545'
  return null
}

// Devolve a rejeicao oficial da primeira regra violada (ou null).
async function validarNfe(dados: DadosEmitirNfe): Promise<Codigo | null> {
  const itens = completarItens(dados)
  const cabecalho = regraEmitente(dados) ?? regraDestinatario(dados)
  if (cabecalho) return CATALOGO_NFE[cabecalho]
  exigirLeiaute(dados)

  const referencia = await regraReferencia(dados, itens)
  if (referencia) return CATALOGO_NFE[referencia]

  const item = regraItens(dados, itens)
  if (item) {
    const codigo = CATALOGO_NFE[item.cstat]
    return { ...codigo, mensagem: `${codigo.mensagem} [nItem: ${item.nItem}]` }
  }

  // Tolerancia de R$ 0,50 no total (observacao da regra W16-10).
  const soma = itens.reduce((s, i) => s + i.valorTotal, 0)
  if (Math.abs(arred(soma) - arred(dados.valorTotal)) > 0.5001) return CATALOGO_NFE['610']

  if (dados.numero) {
    const existente = await documentosRepo.buscarPorNumero('NFE', limparDocumento(dados.emitente.documento), String(Number(dados.serie)), String(Number(dados.numero)))
    if (existente) return CATALOGO_NFE[existente.status === 'CANCELADO' ? '218' : '204']
  }
  return null
}

export async function emitirNfe(dados: DadosEmitirNfe): Promise<RespostaEmissao> {
  return umPorVez(`NFE|${limparDocumento(dados.emitente.documento)}`, () => processarNfe(dados))
}

async function processarNfe(dados: DadosEmitirNfe): Promise<RespostaEmissao> {
  return processarEmissao({
    catalogo: CATALOGO_NFE,
    simular: dados._simular,
    codigoSucessoPadrao: CODIGOS_NFE.AUTORIZADO,
    validar: () => validarNfe(dados),
    persistir: async (cstat, codigo) => {
      const cUF = codigoUfPorSigla(dados.emitente.endereco?.uf)
      const emitDoc = limparDocumento(dados.emitente.documento)
      const serie = String(Number(dados.serie))
      const numero = await resolverNumeroDocumento(`NFE|${serie}|${emitDoc}`, dados.numero)
      if (numero.length > 9) throw new BadRequest(`Numeracao da serie ${serie} esgotada (999999999): use outra serie`)
      const { chave, cDV, cCod } = gerarChaveComPartes({ cUF, cnpj: emitDoc, modelo: '55', serie, numero })
      const protocolo = gerarProtocolo()
      const dhEmi = new Date()

      const dadosNfe: DadosNfeXml = {
        chave,
        cUF,
        cNF: cCod,
        cDV,
        natOp: dados.naturezaOperacao,
        serie,
        numero,
        finNFe: dados.finNFe,
        tpNF: dados.tpNF,
        idDest: destinoOperacao(dados),
        dhEmi: dataHoraSefaz(dhEmi),
        // ponytail: emitente sempre Simples Nacional (CRT 1), coerente com o CSOSN 102 dos itens;
        // regime normal (CRT 3) precisa de ICMS/IPI/ST e do grupo IBS/CBS no payload.
        emit: { ...participanteParaXml(dados.emitente)!, crt: '1' },
        dest: participanteParaXml(dados.destinatario)!,
        itens: completarItens(dados),
        valorTotal: arred(dados.valorTotal),
        chaveReferenciada: limparDocumento(dados.chaveReferenciada ?? '') || undefined,
        infAdic: dados.informacoesComplementares,
        protocolo,
        dhRecbto: dataHoraSefaz(dhEmi),
        cstat,
        xMotivo: codigo.mensagem,
      }
      const xml = montarXmlNfe(dadosNfe)
      const pdfBase64 = await gerarDanfe(dadosNfe)

      const documento = await documentosRepo.criar({
        tipo: 'NFE',
        chaveAcesso: chave,
        numero,
        serie,
        status: 'AUTORIZADO',
        cstat,
        motivo: codigo.mensagem,
        protocolo,
        finNFe: dados.finNFe,
        emitenteCnpj: emitDoc,
        destinatarioDoc: limparDocumento(dados.destinatario.documento),
        valorTotal: dadosNfe.valorTotal,
        xml,
        pdfBase64,
        payload: dados as object,
        emitidoEm: dhEmi,
      })

      return { documentoId: documento.id, chaveAcesso: chave, protocolo, xml, pdfBase64 }
    },
  })
}

// Chave que nao e de uma NF-e da base: DV errado, outro modelo ou inexistente.
function codigoChaveNaoEncontrada(chave: string): string {
  if (!chaveAcessoValida(chave)) return CODIGOS_NFE.CHAVE_DV_INVALIDO
  if (!['55', '65'].includes(chave.slice(20, 22))) return CODIGOS_NFE.CHAVE_MODELO_INVALIDO
  return CODIGOS_NFE.CHAVE_INEXISTENTE
}

export async function cancelarNfe(dados: DadosCancelarNfe): Promise<RespostaCancelamento> {
  const chaveAcesso = limparDocumento(dados.chaveAcesso)
  return processarCancelamento({
    tipo: 'NFE',
    catalogo: CATALOGO_NFE,
    chaveAcesso,
    justificativa: dados.justificativa,
    simular: dados._simular,
    codigoSucesso: CODIGOS_NFE.CANCELAMENTO_HOMOLOGADO,
    codigoNaoEncontrado: codigoChaveNaoEncontrada(chaveAcesso),
    codigoJaCancelado: CODIGOS_NFE.JA_CANCELADA,
    codigoPrazoExcedido: CODIGOS_NFE.PRAZO_CANCELAMENTO_EXCEDIDO,
    codigoJustificativaObrigatoria: CODIGOS_NFE.JUSTIFICATIVA_OBRIGATORIA,
    prazoHoras: ambiente.PRAZO_CANCELAMENTO_NFE_HORAS,
    verificacaoExtra: async () => ((await nfeRepo.buscarTransporte(chaveAcesso)) ? CATALOGO_NFE[CODIGOS_NFE.COM_CTE_OU_MDFE] : null),
    gerarEventoXml: (nfe, protocolo, dhEvento) => {
      // Fora do prazo aceito pela UF (_simular 151/155), o evento volta 155; no prazo, 135.
      const cstat = ['151', '155'].includes(String(dados._simular)) ? '155' : '135'
      return montarXmlEventoCancelamentoNfe({
        chave: nfe.chaveAcesso!,
        cOrgao: nfe.chaveAcesso!.slice(0, 2),
        autor: nfe.emitenteCnpj ?? '',
        dhEvento: dataHoraSefaz(dhEvento),
        nProtCancelado: nfe.protocolo ?? '',
        // So falta quando o sucesso foi forcado via _simular (xJust exige 15 caracteres).
        justificativa: dados.justificativa?.trim() || 'Cancelamento simulado em ambiente de treinamento',
        nProtEvento: protocolo,
        cstat,
        xMotivo: CATALOGO_NFE[cstat].mensagem,
      })
    },
  })
}
