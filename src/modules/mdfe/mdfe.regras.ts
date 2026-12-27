// ─────────────────────────────────────────────
// Validacao fiscal do MDF-e (modelo 58), modal rodoviario.
// Cada regra e uma regra do MOC MDF-e 3.00b (Anexo I, item 2.2) ou das NTs
// 2024.001, 2025.001 e 2026.001, e devolve o cStat oficial (ver
// src/catalogos/mdfe-moc300.ts).
// Regras que dependem de cadastro que o sandbox nao tem (RNTRC/ANTT, SENATRAN,
// IE ativa, CT-e/NF-e de outros sistemas) ficam disponiveis so via _simular.
// ─────────────────────────────────────────────

import { CATALOGO_MDFE } from '../../catalogos/mdfe'
import { Codigo } from '../../catalogos/tipos'
import { documentosRepo } from '../../shared/repositorio/documentos.repository'
import { chaveAcessoValida } from '../../shared/utils/chave-acesso'
import { ieValida } from '../../shared/utils/inscricao-estadual'
import { CODIGO_UF } from '../../shared/utils/uf'
import { cnpjValido, cpfOuCnpjValido, cpfValido, municipioIbgeValido, limparDocumento, somenteDigitos } from '../../shared/utils/validadores'
import { dataHoraSefaz, dataIso } from '../../shared/xml/base-xml'
import { mdfesNaoEncerrados, situacaoDasChaves } from './mdfe.repository'
import { DadosEmitirMdfe } from './mdfe.schemas'

// UFs que fazem divisa (regra 663 - percurso).
const DIVISAS: Record<string, string> = {
  AC: 'AM RO', AL: 'BA PE SE', AM: 'AC MT PA RO RR', AP: 'PA', BA: 'AL ES GO MG PE PI SE TO', CE: 'PB PE PI RN', DF: 'GO MG',
  ES: 'BA MG RJ', GO: 'BA DF MG MS MT TO', MA: 'PA PI TO', MG: 'BA DF ES GO MS RJ SP', MS: 'GO MG MT PR SP', MT: 'AM GO MS PA RO TO',
  PA: 'AM AP MA MT RR TO', PB: 'CE PE RN', PE: 'AL BA CE PB PI', PI: 'BA CE MA PE TO', PR: 'MS SC SP', RJ: 'ES MG SP', RN: 'CE PB',
  RO: 'AC AM MT', RR: 'AM PA', RS: 'SC', SC: 'PR RS', SE: 'AL BA', SP: 'MG MS PR RJ', TO: 'BA GO MA MT PA PI',
}
// categCombVeic por quantidade de eixos (leiaute do modal rodoviario; 14 = acima de 10 eixos).
export const CATEGORIA_POR_EIXOS: Record<number, string> = { 2: '02', 3: '04', 4: '06', 5: '07', 6: '08', 7: '10', 8: '11', 9: '12', 10: '13' }
const CATEGORIAS = [...Object.values(CATEGORIA_POR_EIXOS), '14']
const PLACA_NACIONAL = /^[A-Z]{3}[0-9][0-9A-Z][0-9]{2}$/ // antiga e Mercosul (regra 646)
const PLACA_SCHEMA = /^([A-Z]{2,3}[0-9]{4}|[A-Z]{3,4}[0-9]{3}|[A-Z0-9]{7})$/ // TPlaca do schema
const RNTRC = /^\d{8}$/
const MS_DIA = 86_400_000

// cStat da regra violada e o complemento entre colchetes previsto no MOC ([chMDFe:...] etc.).
export interface Violacao {
  cstat: string
  complemento?: string
}
const viola = (cstat: string, complemento?: string): Violacao => ({ cstat, complemento })

export function codigoDaViolacao(v: Violacao): Codigo {
  const codigo = CATALOGO_MDFE[v.cstat]
  return v.complemento ? { ...codigo, mensagem: `${codigo.mensagem} ${v.complemento}` } : codigo
}

// ── Leitura do payload ──

const normalizarPlaca = (placa?: string) => (placa ?? '').replace(/[\s-]/g, '').toUpperCase()

// Padroniza UFs e placas.
export function normalizar(d: DadosEmitirMdfe): DadosEmitirMdfe {
  return {
    ...d,
    ufInicio: d.ufInicio.toUpperCase(),
    ufFim: d.ufFim.toUpperCase(),
    percurso: d.percurso?.map((uf) => uf.toUpperCase()),
    veiculo: d.veiculo && { ...d.veiculo, placa: normalizarPlaca(d.veiculo.placa), uf: d.veiculo.uf?.toUpperCase() },
    reboques: d.reboques?.map((r) => ({ ...r, placa: normalizarPlaca(r.placa), uf: r.uf?.toUpperCase() })),
  }
}

export const tipoEmitenteDe = (d: DadosEmitirMdfe) => d.tipoEmitente ?? (d.carregamentoPosterior || (d.documentos.length > 0 && d.documentos.every((x) => x.tipo === 'NFE')) ? '2' : '1')

// MDF-e com carregamento posterior que ainda nao recebeu NF-e (evento 110115): os
// documentos dele so entram nos vinculos por esse evento.
export const semDfeIncluido = (m: { payload: unknown; vinculos: unknown[] }) => !!(m.payload as DadosEmitirMdfe).carregamentoPosterior && m.vinculos.length === 0

export const condutoresDe = (d: DadosEmitirMdfe) => [...(d.veiculo?.condutor ? [d.veiculo.condutor] : []), ...(d.veiculo?.condutores ?? [])]

export const numeroParcela = (parcela: { numero?: string }, indice: number) => parcela.numero ?? String(indice + 1).padStart(3, '0')

// Proprietario do veiculo, quando ele nao pertence ao emitente.
export function proprietarioTerceiro<P extends { documento?: string }>(d: DadosEmitirMdfe, prop?: P): P | undefined {
  return prop && limparDocumento(prop.documento ?? '') !== limparDocumento(d.emitente.documento) ? prop : undefined
}

// tpTransp: 2=TAC quando o dono do veiculo e pessoa fisica, 1=ETC quando e juridica.
export function tipoTransportadorDe(d: DadosEmitirMdfe): string | undefined {
  const prop = proprietarioTerceiro(d, d.veiculo?.proprietario)
  return d.tipoTransportador ?? (prop ? (limparDocumento(prop.documento ?? '').length === 11 ? '2' : '1') : undefined)
}

// ── Validacoes reutilizadas ──

// Municipio: inexistente (UF/DV invalidos) ou divergente da UF. UF "EX" (exterior) nao valida.
export function validarMunicipio(codigo: string | undefined, uf: string | undefined, codInexistente: string, codDiverge: string): Violacao | null {
  if (!codigo || uf?.toUpperCase() === 'EX') return null
  if (!municipioIbgeValido(codigo, Object.values(CODIGO_UF))) return viola(codInexistente)
  return !uf || somenteDigitos(codigo).slice(0, 2) === CODIGO_UF[uf.toUpperCase()] ? null : viola(codDiverge)
}

// Motivo da chave de acesso invalida, na lista do MOC (regras F30, F37 e J07).
export function motivoChaveInvalida(chave: string, modelo: string, anoMinimo: number): string | null {
  if (chave.length !== 44) return 'Tamanho inválido'
  const ano = 2000 + Number(chave.slice(2, 4))
  const mes = Number(chave.slice(4, 6))
  const emitente = chave.slice(6, 20)
  if (!Object.values(CODIGO_UF).includes(chave.slice(0, 2))) return 'UF inválida'
  if (ano < anoMinimo || ano > new Date().getFullYear()) return 'Ano inválido'
  if (mes < 1 || mes > 12) return 'Mês inválido'
  if (!cnpjValido(emitente) && !(emitente.startsWith('000') && cpfValido(emitente.slice(3)))) return 'CNPJ / CPF zerado ou inválido'
  if (chave.slice(20, 22) !== modelo) return `Modelo diferente de ${modelo}`
  if (Number(chave.slice(25, 34)) === 0) return 'Número zerado'
  if (chave[34] === '0') return 'Tipo de emissão inválido'
  return chaveAcessoValida(chave) ? null : 'DV inválido'
}

// Ano/mes da chave anterior a 6 meses da autorizacao (regras 518 e 519, NT 2024.001).
function chaveMuitoAntiga(chave: string): boolean {
  const [ano, mes] = dataIso(new Date()).split('-').map(Number)
  return (ano - 2000 - Number(chave.slice(2, 4))) * 12 + mes - Number(chave.slice(4, 6)) > 6
}

// ── Grupos de regras ──

// Parte especifica do modal: o que o mdfeModalRodoviario_v3.00.xsd exige (580).
// So o modal rodoviario e simulado: os campos dos demais modais nao existem na API.
function falhaSchemaModal(d: DadosEmitirMdfe): boolean {
  const { veiculo, valePedagio } = d
  if (d.modal !== '1' || !veiculo) return true
  const condutores = condutoresDe(d)
  return (
    condutores.length === 0 ||
    condutores.length > 10 ||
    condutores.some((c) => !c.nome?.trim() || !c.cpf) ||
    [veiculo, ...(d.reboques ?? [])].some((v) => {
      const prop = v.proprietario
      return (
        !PLACA_SCHEMA.test(v.placa ?? '') ||
        (!!v.renavam && !/^\d{9,11}$/.test(somenteDigitos(v.renavam))) ||
        (!!v.uf && v.uf !== 'EX' && !Object.hasOwn(CODIGO_UF, v.uf)) ||
        (!!prop && (!prop.documento || !prop.nome?.trim() || !RNTRC.test(prop.rntrc ?? '')))
      )
    }) ||
    (!!d.rntrc && !RNTRC.test(d.rntrc)) ||
    (!!d.ciot && !/^\d{12}$/.test(d.ciot)) ||
    (!!d.contratante && !d.contratante.documento) ||
    (!!valePedagio?.categoria && !CATEGORIAS.includes(valePedagio.categoria)) ||
    somenteDigitos(valePedagio?.numeroCompra ?? '').length > 20
  )
}

// Documentos transportados: chave duplicada, invalida, antiga ou de documento cancelado.
async function validarDocumentos(d: DadosEmitirMdfe): Promise<Violacao | null> {
  const vistas = new Set<string>()
  const situacao = await situacaoDasChaves(d.documentos.map((x) => limparDocumento(x.chave)))
  for (const documento of d.documentos) {
    const cte = documento.tipo === 'CTE'
    const chave = limparDocumento(documento.chave)
    const tag = `[${cte ? 'chCTe' : 'chNFe'}:${chave}]`

    // Duplicada: no MDF-e inteiro (interestadual) ou no mesmo municipio (operacao interna).
    const escopo = d.ufInicio === d.ufFim ? `${chave}|${documento.codMunDescarga}` : chave
    if (vistas.has(escopo)) return viola(cte ? '668' : '669', tag)
    vistas.add(escopo)

    const motivo = motivoChaveInvalida(chave, cte ? '57' : '55', cte ? 2008 : 2006)
    if (motivo) return viola(cte ? '601' : '604', `${tag}[Motivo: ${motivo}]`)
    if (chaveMuitoAntiga(chave)) return viola(cte ? '518' : '519', tag)

    // O sandbox nao conhece os documentos do pais inteiro: so rejeita quando ele esta
    // na base e foi cancelado (inexistente -> 671/675 so via _simular).
    if (situacao.get(chave) === 'CANCELADO') return viola(cte ? '673' : '677', tag)
  }
  return null
}

const diferem = (a: number, b: number) => Math.abs(a - b) > 0.0101 // MOC tolera R$ 0,01

// Pagamento do frete (F56 a F63).
function validarPagamento(p: NonNullable<DadosEmitirMdfe['pagamento']>): Violacao | null {
  const parcelas = p.parcelas ?? []
  const soma = (valores: number[]) => valores.reduce((a, b) => a + b, 0)
  if (!cpfOuCnpjValido(p.documento)) return viola('727')
  if (p.banco.cnpjIpef && !cnpjValido(p.banco.cnpjIpef)) return viola('728')
  if (diferem(soma(p.componentes.map((c) => c.valor)), p.valorContrato)) return viola('746')
  if (p.indicador === '0') return p.adiantamento ? viola('739') : null

  const tag = (i: number) => `[nParcela:${numeroParcela(parcelas[i], i)}]`
  const foraDeOrdem = parcelas.findIndex((x, i) => numeroParcela(x, i) !== String(i + 1).padStart(3, '0'))
  if (foraDeOrdem >= 0) return viola('735', tag(foraDeOrdem))
  const vencida = parcelas.findIndex((x) => x.vencimento < dataIso(new Date()))
  if (vencida >= 0) return viola('736', tag(vencida))
  const semAvanco = parcelas.findIndex((x, i) => i > 0 && x.vencimento <= parcelas[i - 1].vencimento)
  if (semAvanco >= 0) return viola('737', tag(semAvanco))
  return diferem(soma(parcelas.map((x) => x.valor)) + (p.adiantamento ?? 0), p.valorContrato) ? viola('738') : null
}

function validarEmitente(d: DadosEmitirMdfe): Violacao | null {
  const documento = limparDocumento(d.emitente.documento)
  const uf = d.emitente.endereco?.uf?.toUpperCase()
  const serieDeCpf = Number(d.serie) >= 920 && Number(d.serie) <= 969
  if (documento.length === 11) {
    if (!cpfValido(documento)) return viola('210')
    if (!serieDeCpf) return viola('233')
    if (tipoEmitenteDe(d) !== '2') return viola('234')
  } else {
    if (!cnpjValido(documento)) return viola('207')
    if (serieDeCpf) return viola('232')
  }
  // IE nula ou zerada = nao informada (229); "ISENTO" cai na 209.
  const ie = (d.emitente.ie ?? '').trim()
  if (/^[0.\-/ ]*$/.test(ie)) return viola('229')
  if (!ieValida(ie, uf, false)) return viola('209')
  return validarMunicipio(d.emitente.endereco?.codMunicipio, uf, '408', '407')
}

// MDF-e em aberto que bloqueiam uma nova emissao (F85 a F88).
async function validarNaoEncerrados(d: DadosEmitirMdfe): Promise<Violacao | null> {
  const emitente = limparDocumento(d.emitente.documento)
  const abertos = (await mdfesNaoEncerrados(emitente)).map((m) => {
    const p = normalizar(m.payload as unknown as DadosEmitirMdfe)
    return { ...m, p, dias: (Date.now() - m.emitidoEm.getTime()) / MS_DIA, mesmaPlaca: p.veiculo?.placa === d.veiculo?.placa, mesmoTipo: tipoEmitenteDe(p) === tipoEmitenteDe(d) }
  })
  const bloqueio = (cstat: string, condicao: (m: (typeof abertos)[number]) => boolean) => {
    const m = abertos.find(condicao)
    return m ? viola(cstat, `[chMDFe:${m.chaveAcesso}][nProt:${m.protocolo}]`) : null
  }
  if (abertos.some((m) => m.emitenteCnpj === emitente && m.dias > 7 && semDfeIncluido(m))) return viola('712')
  return (
    bloqueio('611', (m) => m.mesmaPlaca && m.mesmoTipo && m.p.ufFim === d.ufFim) ??
    bloqueio('686', (m) => m.emitenteCnpj === emitente && m.dias > 30) ??
    bloqueio('462', (m) => m.mesmaPlaca && m.dias > 5 && (m.p.percurso?.length ?? 0) <= 2) ??
    bloqueio('662', (m) => m.mesmaPlaca && m.mesmoTipo && m.p.ufInicio === d.ufFim && m.p.ufFim === d.ufInicio)
  )
}

// Percurso: cada UF, da origem ao destino, precisa fazer divisa com a seguinte.
function percursoInvalido(d: DadosEmitirMdfe): boolean {
  const percurso = d.percurso ?? []
  if (percurso.length === 0 && d.ufInicio === d.ufFim) return false
  const rota = [d.ufInicio, ...percurso, d.ufFim]
  return rota.slice(1).some((uf, i) => uf !== 'EX' && rota[i] !== 'EX' && !DIVISAS[rota[i]].split(' ').includes(uf))
}

// Carregamento posterior (F21 a F24 e F27): carga propria, rodoviario, dentro de um
// municipio e sem documentos, que entram depois pelo evento 110115.
function regraVioladaPosterior(d: DadosEmitirMdfe): Violacao | null {
  const carregamento = somenteDigitos(d.municipioCarregamento?.codMunicipio ?? '')
  if (d.documentos.some((x) => somenteDigitos(x.codMunDescarga ?? '') !== carregamento)) return viola('703')
  if (d.ufInicio !== d.ufFim || d.ufInicio === 'EX') return viola('704')
  if (d.modal !== '1') return viola('705')
  if (tipoEmitenteDe(d) !== '2') return viola('707')
  return d.documentos.length ? viola('706') : null
}

// Devolve a primeira regra violada, na ordem do MOC (F01 a F123), ou null se o MDF-e passa.
export async function regraVioladaMdfe(d: DadosEmitirMdfe): Promise<Violacao | null> {
  const posterior = d.carregamentoPosterior && regraVioladaPosterior(d)
  if (posterior) return posterior
  if (d.documentos.length === 0 && !d.carregamentoPosterior) return viola('616')
  if (falhaSchemaModal(d)) return viola('580')

  const tpEmit = tipoEmitenteDe(d)
  const prestador = tpEmit !== '2'
  const interestadual = d.ufInicio !== d.ufFim
  const exterior = d.ufInicio === 'EX' || d.ufFim === 'EX'
  const proprietario = d.veiculo?.proprietario
  const docProprietario = limparDocumento(proprietario?.documento ?? '')
  // Regras da ANTT valem para o prestador e para a carga propria com tpTransp informado.
  const regrasAntt = prestador || !!tipoTransportadorDe(d)

  // Municipios
  const carregamento = validarMunicipio(d.municipioCarregamento?.codMunicipio, d.ufInicio, '405', '456')
  if (carregamento) return carregamento
  for (const x of d.documentos) {
    const descarga = validarMunicipio(x.codMunDescarga, d.ufFim, '406', '612')
    if (descarga) return { ...descarga, complemento: `[cMunDescarga:${x.codMunDescarga}]` }
  }

  // Tipo de emitente x documentos
  const temCte = d.documentos.some((x) => x.tipo === 'CTE')
  if (tpEmit === '1' && d.documentos.some((x) => x.tipo === 'NFE')) return viola('638')
  if (tpEmit === '2' && temCte) return viola('639')
  if (tpEmit === '3' && temCte) return viola('540')
  if (tpEmit === '3' && (interestadual || exterior)) return viola('541')

  // Tipo de transportador x proprietario do veiculo
  if (d.tipoTransportador) {
    if (!proprietario) return viola('745')
    if (docProprietario.length === 11 && d.tipoTransportador !== '2') return viola('743')
    if (docProprietario.length === 14 && d.tipoTransportador === '2') return viola('744')
  }

  const documentos = await validarDocumentos(d)
  if (documentos) return documentos

  // Pagamento, produto predominante e carga lotacao (um unico documento)
  if (regrasAntt) {
    const lotacao = d.documentos.length === 1
    if (d.pagamento?.indicador === '1' && !d.pagamento.parcelas?.length) return viola('724')
    if (d.pagamento?.indicador === '0' && d.pagamento.parcelas?.length) return viola('729')
    if (!d.produtoPredominante?.trim()) return viola('725')
    if (lotacao && !d.lotacao) return viola('726')
    if (lotacao && !d.ncm) return viola('301')
    if (lotacao && !d.pagamento) return viola('302')
    const pagamento = d.pagamento && validarPagamento(d.pagamento)
    if (pagamento) return pagamento
  }

  // Proprietario e contratante
  if (proprietario) {
    if (!proprietarioTerceiro(d, proprietario)) return viola('740')
    if (limparDocumento(d.contratante?.documento ?? '') !== limparDocumento(d.emitente.documento)) return viola('741')
  }

  const emitente = validarEmitente(d)
  if (emitente) return emitente

  // Banco de dados: duplicidade e manifestos em aberto
  if (d.numero !== undefined && String(d.numero).trim() !== '') {
    const existente = await documentosRepo.buscarPorNumero('MDFE', limparDocumento(d.emitente.documento), String(d.serie), String(Number(d.numero)))
    if (existente) return viola('204', `[nProt:${existente.protocolo}][dhAut: ${dataHoraSefaz(existente.emitidoEm)}]`)
  }
  const emAberto = await validarNaoEncerrados(d)
  if (emAberto) return emAberto

  // Veiculos, percurso e seguro
  if (!exterior && [d.veiculo, ...(d.reboques ?? [])].some((v) => !PLACA_NACIONAL.test(v?.placa ?? ''))) return viola('646')
  if (d.veiculo?.tipoRodado === '03' && !d.reboques?.length) return viola('523')
  if (percursoInvalido(d)) return viola('663')
  if (prestador) {
    if (!d.seguros?.length) return viola('698')
    if (d.seguros.some((s) => !s.seguradora?.trim() || !cnpjValido(s.cnpj ?? '') || !s.apolice?.trim() || !s.averbacao?.trim())) return viola('699')
  }
  if (regrasAntt && !d.ciot && !d.valePedagio && !d.contratante) return viola('578')

  // Vale-pedagio, condutores, contratante e proprietarios
  if (d.valePedagio) {
    if (!d.valePedagio.categoria) return viola('731')
    if (!cnpjValido(d.valePedagio.cnpjFornecedor ?? '')) return viola('732')
    if (d.valePedagio.cnpjPagador && !cpfOuCnpjValido(d.valePedagio.cnpjPagador)) return viola('734')
  }
  const cpfs = condutoresDe(d).map((c) => somenteDigitos(c.cpf ?? ''))
  if (new Set(cpfs).size !== cpfs.length) return viola('577')
  if (cpfs.some((cpf) => !cpfValido(cpf))) return viola('645')
  if (d.contratante && !cpfOuCnpjValido(d.contratante.documento ?? '')) return viola('717')
  if (proprietario && !cpfOuCnpjValido(docProprietario)) return viola('718')
  if (d.reboques?.some((r) => r.proprietario && !cpfOuCnpjValido(r.proprietario.documento ?? ''))) return viola('719')

  // ANTT: RNTRC e CIOT (este obrigatorio desde 23/11/2026, NT 2026.001)
  if (interestadual && prestador && !d.rntrc) return viola('688')
  if (regrasAntt && !d.ciot) return viola('684')
  return null
}
