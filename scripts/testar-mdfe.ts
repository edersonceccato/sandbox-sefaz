// ─────────────────────────────────────────────
// Teste de ponta a ponta do MDF-e (servidor precisa estar no ar): emissao,
// rejeicoes do MOC 3.00b/NTs, eventos, consultas e o fluxo CT-e -> MDF-e -> encerramento.
// Pode rodar varias vezes no mesmo banco: as placas sao sorteadas e todo MDF-e
// aberto pelo teste e encerrado no final.
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-mdfe.ts
// ─────────────────────────────────────────────

import { EXEMPLO_EMITIR_CIOT, EXEMPLO_EMITIR_CTE, EXEMPLO_EMITIR_MDFE, EXEMPLO_EMITIR_NFE, EXEMPLO_EMITIR_VP } from '../src/docs/exemplos'
import { calcularDvModulo11 } from '../src/shared/utils/chave-acesso'
import { dataIso } from '../src/shared/xml/base-xml'

const BASE = process.env.BASE_URL ?? 'http://localhost:3333'
type Json = Record<string, any>

const CNPJ = EXEMPLO_EMITIR_MDFE.emitente.documento
const OUTRO_CNPJ = '11444777000161'
const CPF = '52998224725'
const OUTRO_CPF = '11144477735'
const JUSTIFICATIVA = 'Cancelamento de teste do manifesto'

const sortear = (n: number) => Math.floor(Math.random() * n)
const letra = () => String.fromCharCode(65 + sortear(26))
const placaMercosul = () => `${letra()}${letra()}${letra()}${sortear(10)}${letra()}${String(sortear(100)).padStart(2, '0')}`
const emDias = (dias: number) => dataIso(new Date(Date.now() + dias * 86_400_000))

// Chave valida de um documento de fora do sandbox (AAMM opcional).
function chaveExterna(modelo: '55' | '57' | '58', aamm = dataIso(new Date()).slice(2, 7).replace('-', '')): string {
  const chave43 = `35${aamm}${CNPJ}${modelo}001${String(1 + sortear(999_999_998)).padStart(9, '0')}1${String(sortear(1e8)).padStart(8, '0')}`
  return chave43 + calcularDvModulo11(chave43)
}
const comDvErrado = (chave: string) => chave.slice(0, 43) + ((Number(chave[43]) + 1) % 10)

const descarga = { codMunDescarga: '5108402', municipioDescarga: 'VARZEA GRANDE' }
const pagamento = (): Json => ({ documento: CNPJ, componentes: [{ tipo: '04', valor: 1000 }], valorContrato: 1000, indicador: '0', banco: { codBanco: '001', codAgencia: '0001' } })

// Prestador com carga lotacao (um CT-e), SP -> MT, veiculo proprio.
const com = (alterar: (p: Json) => void = () => {}): Json => {
  const p: Json = structuredClone(EXEMPLO_EMITIR_MDFE)
  p.documentos = [{ tipo: 'CTE', chave: chaveExterna('57'), ...descarga }]
  p.veiculo = { placa: placaMercosul(), renavam: '12345678900', uf: 'SP', condutor: { nome: 'MOTORISTA DE TREINAMENTO', cpf: CPF } }
  p.ciot = '123456789012'
  p.contratante = { nome: 'CONTRATANTE DE TREINAMENTO', documento: CNPJ }
  p.lotacao = { cepCarregamento: '07042250', cepDescarregamento: '78120850' }
  p.pagamento = pagamento()
  alterar(p)
  return p
}
// Carga propria com NF-e dentro de SP.
const comCargaPropria = (alterar: (p: Json) => void = () => {}): Json =>
  com((p) => {
    p.ufFim = 'SP'
    p.percurso = []
    p.documentos = [{ tipo: 'NFE', chave: chaveExterna('55'), codMunDescarga: '3548500', municipioDescarga: 'SANTOS' }]
    for (const campo of ['ciot', 'contratante', 'lotacao', 'pagamento', 'seguros', 'rntrc']) delete p[campo]
    alterar(p)
  })

async function chamar(rota: string, corpo?: Json): Promise<Json> {
  for (;;) {
    const r = await fetch(`${BASE}${rota}`, corpo && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
    if (r.status === 429) {
      await new Promise((ok) => setTimeout(ok, 5000))
      continue
    }
    const texto = await r.text()
    return { http: r.status, texto, ...(texto.startsWith('{') ? JSON.parse(texto) : {}) }
  }
}

let falhas = 0
const abertos: string[] = []

function conferir(nome: string, ok: boolean, detalhe: unknown = '') {
  if (!ok) falhas++
  console.log(`${ok ? 'OK   ' : 'FALHA'}      ${nome}${ok ? '' : ` -> ${detalhe}`}`)
}

async function esperar(nome: string, corpo: Json, cstat: string, rota = '/mdfe/emitir'): Promise<Json> {
  const r = await chamar(rota, corpo)
  const obtido = r.http === 200 ? r.cstat : String(r.http)
  const ok = obtido === cstat
  if (!ok) falhas++
  if (rota === '/mdfe/emitir' && r.sucesso) abertos.push(r.chaveAcesso)
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${cstat.padEnd(4)} ${nome}${ok ? '' : ` -> obtido ${obtido} ${r.mensagem ?? r.message ?? ''} ${JSON.stringify(r.errors ?? '')}`}`)
  return r
}

async function main() {
  const cnpjInvalido = '11222333000182'
  const cpfInvalido = '52998224726'

  console.log('── Emissao')
  const base = await esperar('carga lotacao com um CT-e', com(), '100')
  conferir('chave do MDF-e: 44 digitos, modelo 58 e DV', /^\d{44}$/.test(base.chaveAcesso) && base.chaveAcesso.slice(20, 22) === '58' && Number(base.chaveAcesso[43]) === calcularDvModulo11(base.chaveAcesso.slice(0, 43)), base.chaveAcesso)
  conferir('numeracao automatica', Number(base.xml.match(/<nMDF>(\d+)</)?.[1]) === Number(base.chaveAcesso.slice(25, 34)), 'nMDF difere da chave')

  const varios = await esperar('varios CT-e em dois municipios', com((p) => {
    p.documentos = [chaveExterna('57'), chaveExterna('57'), chaveExterna('57')].map((chave) => ({ tipo: 'CTE', chave, ...descarga }))
    p.documentos[1] = { ...p.documentos[1], codMunDescarga: '5103403', municipioDescarga: 'CUIABA' }
    delete p.lotacao
    delete p.pagamento
  }), '100')
  conferir('totalizador e grupos por municipio', varios.xml?.includes('<qCTe>3</qCTe>') && varios.xml.split('<infMunDescarga>').length === 3 && !varios.xml.includes('<qNFe>'), varios.xml)

  await esperar('carga propria com NF-e (tpEmit 2)', comCargaPropria(), '100')
  await esperar('CT-e globalizado (tpEmit 3) interno', comCargaPropria((p) => { const c = com(); p.tipoEmitente = '3'; for (const x of ['ciot', 'contratante', 'lotacao', 'pagamento', 'seguros']) p[x] = c[x] }), '100')
  await esperar('emitente CPF (serie 920)', comCargaPropria((p) => { p.emitente.documento = CPF; p.serie = 920 }), '100')
  await esperar('placa antiga com hifen e minuscula', com((p) => (p.veiculo.placa = `${letra()}${letra()}${letra()}-${1000 + sortear(9000)}`.toLowerCase())), '100')

  const completo = await esperar('TAC proprietario, reboques, 2 condutores e acentos', com((p) => {
    p.emitente.nome = 'JOSÉ & FILHOS <"TRANSPORTES"> D\'ÁGUA'
    p.observacoes = 'linha 1\nlinha 2 & <fim>'
    p.veiculo.tipoRodado = '03'
    p.veiculo.condutores = [{ nome: 'SEGUNDO CONDUTOR', cpf: OUTRO_CPF }]
    p.veiculo.proprietario = { documento: OUTRO_CPF, rntrc: '12345678', nome: 'TAC DE TREINAMENTO', ie: 'ISENTO', uf: 'SP' }
    p.reboques = [{ placa: placaMercosul(), tara: 7000, capacidadeKg: 30000, uf: 'SP', tipoCarroceria: '02' }]
    p.pagamento = { ...pagamento(), indicador: '1', adiantamento: 400, parcelas: [{ vencimento: emDias(10), valor: 300 }, { vencimento: emDias(20), valor: 300 }] }
  }), '100')
  conferir('XML: escape, tpTransp 2, reboque e parcelas', ['JOSÉ &amp; FILHOS &lt;', '<tpTransp>2</tpTransp>', '<veicReboque>', '<nParcela>002</nParcela>', '<infCpl>linha 1 linha 2 &amp; &lt;fim&gt;</infCpl>'].every((x) => completo.xml?.includes(x)), completo.xml)
  const pdf = Buffer.from(completo.pdfBase64 ?? '', 'base64')
  conferir('DAMDFE em PDF', pdf.subarray(0, 5).toString() === '%PDF-', 'nao e PDF')

  const simultaneos = await Promise.all(Array.from({ length: 8 }, () => chamar('/mdfe/emitir', com())))
  simultaneos.forEach((r) => r.sucesso && abertos.push(r.chaveAcesso))
  conferir('8 emissoes simultaneas com numeros distintos', new Set(simultaneos.map((r) => r.chaveAcesso?.slice(25, 34))).size === 8 && simultaneos.every((r) => r.cstat === '100'), JSON.stringify(simultaneos.map((r) => r.cstat ?? r.http)))

  console.log('── Vinculo com CIOT e Vale-Pedagio')
  const ciot = await chamar('/ciot/emitir', EXEMPLO_EMITIR_CIOT)
  const vp = await chamar('/vale-pedagio/emitir', EXEMPLO_EMITIR_VP)
  const vinculado = await esperar('ciotRef e valePedagioRef', com((p) => { p.ciotRef = ciot.chaveAcesso; p.valePedagioRef = vp.chaveAcesso }), '100')
  conferir('infCIOT e valePed no XML', vinculado.xml?.includes(`<infCIOT><CIOT>${ciot.chaveAcesso}</CIOT>`) && vinculado.xml.includes('<categCombVeic>08</categCombVeic>'), vinculado.xml?.match(/<infANTT>.*<\/infANTT>/)?.[0])
  await esperar('ciotRef com o verificador (16 digitos)', com((p) => { delete p.ciot; p.ciotRef = `${ciot.chaveAcesso}1234` }), '100')
  await esperar('ciotRef inexistente', com((p) => { delete p.ciot; p.ciotRef = '000000000001' }), '400')
  await esperar('valePedagioRef inexistente', com((p) => (p.valePedagioRef = '1')), '400')

  console.log('── Corpo invalido')
  await esperar('sem municipio de carregamento', com((p) => delete p.municipioCarregamento), '400')
  await esperar('sem endereco do emitente', com((p) => delete p.emitente.endereco), '400')
  await esperar('documento sem municipio de descarga', com((p) => delete p.documentos[0].codMunDescarga), '400')
  await esperar('UF inexistente', com((p) => (p.ufFim = 'XX')), '400')
  await esperar('numero zero', com((p) => (p.numero = 0)), '400')
  await esperar('peso negativo', com((p) => (p.pesoKg = -1)), '400')

  console.log('── Municipios, percurso e tipo de emitente')
  await esperar('sem documentos', com((p) => (p.documentos = [])), '616')
  await esperar('municipio de carregamento inexistente', com((p) => (p.municipioCarregamento.codMunicipio = '3518801')), '405')
  await esperar('municipio de carregamento de outra UF', com((p) => (p.municipioCarregamento.codMunicipio = '3304557')), '456')
  await esperar('municipio de descarga inexistente', com((p) => (p.documentos[0].codMunDescarga = '5108403')), '406')
  await esperar('municipio de descarga de outra UF', com((p) => (p.documentos[0].codMunDescarga = '3518800')), '612')
  await esperar('NF-e com prestador de servico', com((p) => { p.tipoEmitente = '1'; p.documentos = [{ tipo: 'NFE', chave: chaveExterna('55'), ...descarga }] }), '638')
  await esperar('CT-e com carga propria', com((p) => (p.tipoEmitente = '2')), '639')
  await esperar('CT-e com emitente de CT-e globalizado', com((p) => (p.tipoEmitente = '3')), '540')
  await esperar('CT-e globalizado interestadual', com((p) => { p.tipoEmitente = '3'; p.documentos = [{ tipo: 'NFE', chave: chaveExterna('55'), ...descarga }] }), '541')
  await esperar('percurso sem divisa (SP -> MT direto)', com((p) => (p.percurso = [])), '663')
  await esperar('percurso fora de ordem', com((p) => (p.percurso = ['GO', 'MS'])), '663')

  console.log('── Documentos transportados')
  await esperar('CT-e duplicado', com((p) => p.documentos.push(p.documentos[0])), '668')
  await esperar('NF-e duplicada', comCargaPropria((p) => p.documentos.push(p.documentos[0])), '669')
  await esperar('chave de CT-e com DV errado', com((p) => (p.documentos[0].chave = comDvErrado(p.documentos[0].chave))), '601')
  await esperar('chave de NF-e informada como CT-e', com((p) => (p.documentos[0].chave = chaveExterna('55'))), '601')
  await esperar('chave de NF-e com DV errado', comCargaPropria((p) => (p.documentos[0].chave = comDvErrado(p.documentos[0].chave))), '604')
  await esperar('CT-e com mais de 6 meses', com((p) => (p.documentos[0].chave = chaveExterna('57', '2401'))), '518')
  await esperar('NF-e com mais de 6 meses', comCargaPropria((p) => (p.documentos[0].chave = chaveExterna('55', '2401'))), '519')

  console.log('── Emitente e duplicidade')
  await esperar('CNPJ do emitente invalido', com((p) => (p.emitente.documento = cnpjInvalido)), '207')
  await esperar('CPF do emitente invalido', comCargaPropria((p) => { p.emitente.documento = cpfInvalido; p.serie = 920 }), '210')
  await esperar('CNPJ com serie de CPF', com((p) => (p.serie = 920)), '232')
  await esperar('CPF com serie de CNPJ', comCargaPropria((p) => (p.emitente.documento = CPF)), '233')
  await esperar('CPF como prestador de servico', com((p) => { p.emitente.documento = CPF; p.serie = 920 }), '234')
  await esperar('IE nao informada', com((p) => delete p.emitente.ie), '229')
  await esperar('IE com DV errado', com((p) => (p.emitente.ie = '110042490115')), '209')
  await esperar('municipio do emitente de outra UF', com((p) => (p.emitente.endereco.codMunicipio = '3304557')), '407')
  await esperar('municipio do emitente inexistente', com((p) => (p.emitente.endereco.codMunicipio = '3548501')), '408')
  const manual = { serie: 100 + sortear(700), numero: 1 + (Date.now() % 99_999_999) }
  await esperar('numero manual', com((p) => Object.assign(p, manual)), '100')
  await esperar('numero manual repetido', com((p) => Object.assign(p, manual)), '204')

  console.log('── MDF-e nao encerrado')
  const placa = placaMercosul()
  const aberto = await esperar('placa livre', com((p) => (p.veiculo.placa = placa)), '100')
  const bloqueado = await esperar('mesma placa e UF de descarregamento', com((p) => (p.veiculo.placa = placa)), '611')
  conferir('611 informa a chave que bloqueia', bloqueado.mensagem?.includes(aberto.chaveAcesso), bloqueado.mensagem)
  await esperar('mesma placa no sentido oposto', com((p) => { p.veiculo.placa = placa; p.ufInicio = 'MT'; p.ufFim = 'SP'; p.percurso = ['GO', 'MS']; p.municipioCarregamento = { codMunicipio: '5108402', municipio: 'VARZEA GRANDE' }; Object.assign(p.documentos[0], { codMunDescarga: '3518800', municipioDescarga: 'GUARULHOS' }) }), '662')
  await esperar('encerrar o que bloqueia', { chaveAcesso: aberto.chaveAcesso }, '132', '/mdfe/encerrar')
  await esperar('placa liberada depois do encerramento', com((p) => (p.veiculo.placa = placa)), '100')

  console.log('── Modal rodoviario')
  await esperar('modal aereo (sem dados do modal)', com((p) => (p.modal = '2')), '580')
  await esperar('sem veiculo', com((p) => delete p.veiculo), '580')
  await esperar('sem condutor', com((p) => delete p.veiculo.condutor), '580')
  await esperar('RNTRC fora do formato', com((p) => (p.rntrc = '123')), '580')
  await esperar('placa fora do padrao nacional', com((p) => (p.veiculo.placa = '1234567')), '646')
  await esperar('cavalo mecanico sem reboque', com((p) => (p.veiculo.tipoRodado = '03')), '523')
  await esperar('sem seguro', com((p) => delete p.seguros), '698')
  await esperar('seguro sem averbacao', com((p) => delete p.seguros[0].averbacao), '699')
  await esperar('condutor duplicado', com((p) => (p.veiculo.condutores = [p.veiculo.condutor])), '577')
  await esperar('CPF do condutor invalido', com((p) => (p.veiculo.condutor.cpf = cpfInvalido)), '645')
  await esperar('contratante invalido', com((p) => (p.contratante.documento = cnpjInvalido)), '717')
  const terceiro = (documento: string) => ({ documento, rntrc: '12345678', nome: 'PROPRIETARIO TREINO', uf: 'SP' })
  await esperar('proprietario igual ao emitente', com((p) => (p.veiculo.proprietario = terceiro(CNPJ))), '740')
  await esperar('contratante diferente do emitente', com((p) => { p.veiculo.proprietario = terceiro(OUTRO_CNPJ); p.contratante.documento = OUTRO_CNPJ }), '741')
  await esperar('proprietario CPF que nao e TAC', com((p) => { p.veiculo.proprietario = terceiro(OUTRO_CPF); p.tipoTransportador = '1' }), '743')
  await esperar('proprietario CNPJ como TAC', com((p) => { p.veiculo.proprietario = terceiro(OUTRO_CNPJ); p.tipoTransportador = '2' }), '744')
  await esperar('tipo de transportador sem proprietario', com((p) => (p.tipoTransportador = '1')), '745')
  await esperar('proprietario invalido', com((p) => (p.veiculo.proprietario = terceiro(cnpjInvalido))), '718')
  await esperar('proprietario do reboque invalido', com((p) => (p.reboques = [{ placa: placaMercosul(), proprietario: terceiro(cnpjInvalido) }])), '719')
  const vale = { cnpjFornecedor: OUTRO_CNPJ, numeroCompra: '123', valor: 10, categoria: '06' }
  await esperar('vale-pedagio sem categoria', com((p) => (p.valePedagio = { ...vale, categoria: undefined })), '731')
  await esperar('fornecedor do vale-pedagio invalido', com((p) => (p.valePedagio = { ...vale, cnpjFornecedor: cnpjInvalido })), '732')
  await esperar('pagador do vale-pedagio invalido', com((p) => (p.valePedagio = { ...vale, cnpjPagador: cnpjInvalido })), '734')

  console.log('── ANTT, carga lotacao e pagamento')
  await esperar('interestadual sem RNTRC', com((p) => delete p.rntrc), '688')
  await esperar('sem CIOT', com((p) => delete p.ciot), '684')
  await esperar('sem CIOT, vale-pedagio e contratante', com((p) => { delete p.ciot; delete p.contratante }), '578')
  await esperar('sem produto predominante', com((p) => delete p.produtoPredominante), '725')
  await esperar('lotacao sem CEPs', com((p) => delete p.lotacao), '726')
  await esperar('lotacao sem NCM', com((p) => delete p.ncm), '301')
  await esperar('lotacao sem pagamento', com((p) => delete p.pagamento), '302')
  await esperar('a prazo sem parcelas', com((p) => (p.pagamento.indicador = '1')), '724')
  await esperar('a vista com parcelas', com((p) => (p.pagamento.parcelas = [{ vencimento: emDias(10), valor: 1000 }])), '729')
  await esperar('responsavel pelo pagamento invalido', com((p) => (p.pagamento.documento = cnpjInvalido)), '727')
  await esperar('IPEF invalida', com((p) => (p.pagamento.banco = { cnpjIpef: cnpjInvalido })), '728')
  await esperar('componentes diferentes do contrato', com((p) => (p.pagamento.valorContrato = 999)), '746')
  await esperar('adiantamento a vista', com((p) => (p.pagamento.adiantamento = 100)), '739')
  const aPrazo = (parcelas: Json[]) => com((p) => Object.assign(p.pagamento, { indicador: '1', parcelas }))
  await esperar('parcela fora de sequencia', aPrazo([{ numero: '002', vencimento: emDias(10), valor: 1000 }]), '735')
  await esperar('parcela vencida', aPrazo([{ vencimento: emDias(-2), valor: 1000 }]), '736')
  await esperar('parcelas fora de ordem de data', aPrazo([{ vencimento: emDias(20), valor: 500 }, { vencimento: emDias(10), valor: 500 }]), '737')
  await esperar('parcelas nao somam o contrato', aPrazo([{ vencimento: emDias(10), valor: 900 }]), '738')

  console.log('── _simular')
  const simulado = await esperar('_simular 539 (texto oficial)', com((p) => (p._simular = '539')), '539')
  conferir('539 = duplicidade com diferenca na chave', simulado.mensagem?.includes('Duplicidade de MDFe, com diferença'), simulado.mensagem)
  await esperar('_simular de codigo que nao existe no MOC', com((p) => (p._simular = '396')), '400')

  console.log('── Cancelamento')
  const cancelavel = (await esperar('MDF-e para cancelar', com(), '100')).chaveAcesso
  await esperar('justificativa curta', { chaveAcesso: cancelavel, justificativa: 'curta' }, '630', '/mdfe/cancelar')
  await esperar('cancelar', { chaveAcesso: cancelavel, justificativa: JUSTIFICATIVA }, '101', '/mdfe/cancelar')
  const eventoCancelamento = (await chamar(`/documentos/${cancelavel}/evento`)).texto
  conferir('XML do evento 110111', eventoCancelamento.includes('<tpEvento>110111</tpEvento>') && eventoCancelamento.includes(`<xJust>${JUSTIFICATIVA}</xJust>`), eventoCancelamento)
  await esperar('cancelar de novo', { chaveAcesso: cancelavel, justificativa: JUSTIFICATIVA }, '631', '/mdfe/cancelar')
  await esperar('encerrar cancelado', { chaveAcesso: cancelavel }, '218', '/mdfe/encerrar')
  await esperar('cancelar inexistente', { chaveAcesso: chaveExterna('58'), justificativa: JUSTIFICATIVA }, '217', '/mdfe/cancelar')
  await esperar('cancelar chave de CT-e', { chaveAcesso: chaveExterna('57'), justificativa: JUSTIFICATIVA }, '236', '/mdfe/cancelar')
  await esperar('fora do prazo (so via _simular)', { chaveAcesso: cancelavel, justificativa: JUSTIFICATIVA, _simular: '220' }, '220', '/mdfe/cancelar')

  console.log('── Inclusao de condutor (110114)')
  const viagem = (await esperar('MDF-e em viagem', com(), '100')).chaveAcesso
  const incluirCondutor = (chaveAcesso: string, extra: Json = {}) => ({ chaveAcesso, condutor: { nome: 'JOSÉ & FILHO CONDUTOR', cpf: OUTRO_CPF }, ...extra })
  const condutor1 = await esperar('incluir condutor', incluirCondutor(viagem), '135', '/mdfe/incluir-condutor')
  conferir('XML do evento 110114', condutor1.nSeqEvento === 1 && condutor1.xml?.includes(`Id="ID110114${viagem}01"`) && condutor1.xml.includes(`<condutor><xNome>JOSÉ &amp; FILHO CONDUTOR</xNome><CPF>${OUTRO_CPF}</CPF></condutor>`), condutor1.xml)
  const seguintes = await Promise.all([1, 2, 3].map(() => chamar('/mdfe/incluir-condutor', incluirCondutor(viagem))))
  conferir('eventos simultaneos em sequencia', seguintes.map((r) => r.nSeqEvento).sort().join() === '2,3,4' && seguintes.every((r) => r.xml.includes(`<nSeqEvento>${r.nSeqEvento}</nSeqEvento>`)), JSON.stringify(seguintes.map((r) => r.nSeqEvento ?? r.message)))
  await esperar('CPF do condutor incluido invalido', incluirCondutor(viagem, { condutor: { nome: 'CONDUTOR', cpf: cpfInvalido } }), '645', '/mdfe/incluir-condutor')
  await esperar('condutor sem nome', incluirCondutor(viagem, { condutor: { nome: ' ', cpf: CPF } }), '400', '/mdfe/incluir-condutor')
  await esperar('condutor em MDF-e cancelado', incluirCondutor(cancelavel), '218', '/mdfe/incluir-condutor')
  await esperar('condutor em MDF-e inexistente', incluirCondutor(chaveExterna('58')), '217', '/mdfe/incluir-condutor')
  await esperar('condutor com chave de CT-e', incluirCondutor(chaveExterna('57')), '236', '/mdfe/incluir-condutor')
  await esperar('_simular 636', incluirCondutor(viagem, { _simular: '636' }), '636', '/mdfe/incluir-condutor')
  const doisEncerramentos = await Promise.all([1, 2].map(() => chamar('/mdfe/encerrar', { chaveAcesso: viagem })))
  conferir('dois encerramentos simultaneos: um 132 e um 631', doisEncerramentos.map((r) => r.cstat).sort().join() === '132,631', JSON.stringify(doisEncerramentos.map((r) => r.cstat)))
  await esperar('condutor em MDF-e encerrado', incluirCondutor(viagem), '609', '/mdfe/incluir-condutor')

  console.log('── Consultas')
  const consultar = async (nome: string, rota: string, cstat: string) => {
    const r = await chamar(rota)
    const obtido = r.http === 200 ? r.cstat : String(r.http)
    conferir(`${cstat} ${nome}`, obtido === cstat && (r.http !== 200 || r.xml.includes(`<cStat>${cstat}</cStat>`)), `obtido ${obtido} ${r.message ?? ''}`)
    return r
  }
  const naoEncerrado = await esperar('MDF-e em aberto', com(), '100')
  const estaNaLista = (r: Json) => r.infMDFe?.some((m: Json) => m.chMDFe === naoEncerrado.chaveAcesso && m.nProt === naoEncerrado.protocolo)
  const lista = await consultar('nao encerrados, CNPJ com mascara', `/mdfe/nao-encerrados?documento=${encodeURIComponent(CNPJ.replace(/^(..)(...)(...)(....)/, '$1.$2.$3/$4-'))}`, '111')
  conferir('lista o MDF-e em aberto e nao o encerrado', estaNaLista(lista) && !lista.infMDFe.some((m: Json) => m.chMDFe === viagem), JSON.stringify(lista.infMDFe))
  await esperar('encerrar o que estava na lista', { chaveAcesso: naoEncerrado.chaveAcesso }, '132', '/mdfe/encerrar')
  conferir('sai da lista depois do encerramento', !estaNaLista(await chamar(`/mdfe/nao-encerrados?documento=${CNPJ}`)))
  await consultar('emitente sem MDF-e', `/mdfe/nao-encerrados?documento=${OUTRO_CNPJ}`, '112')
  await consultar('CNPJ invalido', `/mdfe/nao-encerrados?documento=${cnpjInvalido}`, '207')
  await consultar('CPF invalido', `/mdfe/nao-encerrados?documento=${cpfInvalido}`, '210')
  await consultar('_simular 112', `/mdfe/nao-encerrados?documento=${CNPJ}&_simular=112`, '112')
  await consultar('_simular de outra operacao', `/mdfe/nao-encerrados?documento=${CNPJ}&_simular=100`, '400')
  await consultar('sem documento', '/mdfe/nao-encerrados', '400')
  await consultar('status do servico', '/mdfe/status', '107')
  const paralisado = await consultar('servico paralisado', '/mdfe/status?_simular=108', '108')
  conferir('108 nao e sucesso', paralisado.sucesso === false)
  await consultar('servico paralisado sem previsao', '/mdfe/status?_simular=109', '109')

  console.log('── Carregamento posterior e inclusao de DF-e (110115)')
  const emitirNfe = async (nome: string) => (await esperar(nome, EXEMPLO_EMITIR_NFE, '100', '/nfe/emitir')).chaveAcesso
  const santos = { codMunicipio: '3548500', municipio: 'SANTOS' }
  const comPosterior = (alterar: (p: Json) => void = () => {}) => comCargaPropria((p) => { p.carregamentoPosterior = true; p.documentos = []; p.municipioCarregamento = santos; alterar(p) })
  const nfeExterna = (chave = chaveExterna('55')) => ({ chave, codMunDescarga: '3550308', municipioDescarga: 'SAO PAULO' })
  const incluirDfe = (chaveAcesso: string, documentos: Json[], extra: Json = {}) => ({ chaveAcesso, municipioCarregamento: santos, documentos, ...extra })
  const posterior = await esperar('MDF-e com carregamento posterior', comPosterior(), '100')
  conferir('indCarregaPosterior e municipio unico no XML', posterior.xml?.includes('<indCarregaPosterior>1</indCarregaPosterior></ide>') && posterior.xml.includes('<infDoc><infMunDescarga><cMunDescarga>3548500</cMunDescarga><xMunDescarga>SANTOS</xMunDescarga></infMunDescarga></infDoc>'), posterior.xml)
  await esperar('posterior com documentos', comPosterior((p) => (p.documentos = [{ tipo: 'NFE', chave: chaveExterna('55'), codMunDescarga: '3548500', municipioDescarga: 'SANTOS' }])), '706')
  await esperar('posterior com outra descarga', comPosterior((p) => (p.documentos = [{ tipo: 'NFE', ...nfeExterna() }])), '703')
  await esperar('posterior interestadual', comPosterior((p) => { p.ufFim = 'RJ' }), '704')
  await esperar('posterior em modal aereo', comPosterior((p) => (p.modal = '2')), '705')
  await esperar('posterior com prestador', comPosterior((p) => (p.tipoEmitente = '1')), '707')
  await esperar('posterior sem municipio de carregamento', comPosterior((p) => delete p.municipioCarregamento), '400')
  await esperar('encerrar sem NF-e incluida', { chaveAcesso: posterior.chaveAcesso }, '715', '/mdfe/encerrar')
  const nfeIncluida = await emitirNfe('NF-e para incluir')
  const inclusao = await esperar('incluir duas NF-e', incluirDfe(posterior.chaveAcesso, [nfeExterna(nfeIncluida), nfeExterna()]), '135', '/mdfe/incluir-dfe')
  conferir('XML do evento 110115', inclusao.xml?.includes(`<nProt>${posterior.protocolo}</nProt><cMunCarrega>3548500</cMunCarrega>`) && inclusao.xml.split('<infDoc>').length === 3 && inclusao.xml.includes(`<chNFe>${nfeIncluida}</chNFe>`), inclusao.xml)
  const repetida = await esperar('incluir a mesma NF-e', incluirDfe(posterior.chaveAcesso, [nfeExterna(nfeIncluida)]), '711', '/mdfe/incluir-dfe')
  conferir('711 informa o protocolo do evento', repetida.mensagem?.includes(inclusao.protocolo), repetida.mensagem)
  const cancelarNfe = { chaveAcesso: nfeIncluida, justificativa: 'Cancelamento de teste da NF-e transportada' }
  await esperar('cancelar NF-e incluida por evento', cancelarNfe, '690', '/nfe/cancelar')
  const inclusaoCom = (alterar: (p: Json) => void) => { const p: Json = structuredClone(incluirDfe(posterior.chaveAcesso, [nfeExterna()])); alterar(p); return p }
  await esperar('carregamento em municipio inexistente', inclusaoCom((p) => (p.municipioCarregamento.codMunicipio = '3548501')), '405', '/mdfe/incluir-dfe')
  await esperar('carregamento em outra UF', inclusaoCom((p) => (p.municipioCarregamento.codMunicipio = '3304557')), '456', '/mdfe/incluir-dfe')
  await esperar('descarga em municipio inexistente', inclusaoCom((p) => (p.documentos[0].codMunDescarga = '3550309')), '406', '/mdfe/incluir-dfe')
  await esperar('descarga em outra UF', inclusaoCom((p) => (p.documentos[0].codMunDescarga = '3304557')), '612', '/mdfe/incluir-dfe')
  await esperar('chave de CT-e na inclusao', inclusaoCom((p) => (p.documentos[0].chave = chaveExterna('57'))), '709', '/mdfe/incluir-dfe')
  await esperar('inclusao sem documentos', inclusaoCom((p) => (p.documentos = [])), '400', '/mdfe/incluir-dfe')
  await esperar('NF-e em MDF-e sem carregamento posterior', incluirDfe((await esperar('MDF-e comum', com(), '100')).chaveAcesso, [nfeExterna()]), '708', '/mdfe/incluir-dfe')
  await esperar('NF-e em MDF-e cancelado', incluirDfe(cancelavel, [nfeExterna()]), '218', '/mdfe/incluir-dfe')
  await esperar('encerrar depois da inclusao', { chaveAcesso: posterior.chaveAcesso }, '132', '/mdfe/encerrar')
  await esperar('NF-e em MDF-e encerrado', incluirDfe(posterior.chaveAcesso, [nfeExterna()]), '609', '/mdfe/incluir-dfe')
  const posterior2 = (await esperar('outro com carregamento posterior', comPosterior(), '100')).chaveAcesso
  await esperar('NF-e carregada em outro municipio', incluirDfe(posterior2, [nfeExterna()], { municipioCarregamento: { codMunicipio: '3518800', municipio: 'GUARULHOS' } }), '135', '/mdfe/incluir-dfe')
  await esperar('cancelar depois de carregar em outro municipio', { chaveAcesso: posterior2, justificativa: JUSTIFICATIVA }, '710', '/mdfe/cancelar')
  const posterior3 = (await esperar('posterior para cancelar', comPosterior(), '100')).chaveAcesso
  await esperar('cancelar sem NF-e incluida', { chaveAcesso: posterior3, justificativa: JUSTIFICATIVA }, '101', '/mdfe/cancelar')

  console.log('── Encerramento e bloqueio do CT-e')
  const cte = (await esperar('CT-e emitido no sandbox', EXEMPLO_EMITIR_CTE, '100', '/cte/emitir')).chaveAcesso
  const comCte = () => com((p) => (p.documentos[0].chave = cte))
  const mdfe = (await esperar('MDF-e com esse CT-e', comCte(), '100')).chaveAcesso
  const cancelarCte = { chaveAcesso: cte, justificativa: 'Cancelamento de teste do CT-e transportado' }
  await esperar('cancelar CT-e com MDF-e em aberto', cancelarCte, '528', '/cte/cancelar')
  const encerrar = (local: Json) => ({ chaveAcesso: mdfe, ...local })
  await esperar('municipio de encerramento inexistente', encerrar({ ufEncerramento: 'MT', municipioEncerramento: '5108403' }), '714', '/mdfe/encerrar')
  await esperar('municipio de encerramento de outra UF', encerrar({ ufEncerramento: 'MT', municipioEncerramento: '3518800' }), '614', '/mdfe/encerrar')
  await esperar('exterior com municipio nacional', encerrar({ ufEncerramento: 'EX', municipioEncerramento: '3518800' }), '689', '/mdfe/encerrar')
  await esperar('encerrar em outra UF', encerrar({ ufEncerramento: 'GO', municipioEncerramento: '5208707' }), '132', '/mdfe/encerrar')
  const eventoEncerramento = (await chamar(`/documentos/${mdfe}/evento`)).texto
  conferir('XML do evento 110112 com a UF do encerramento', eventoEncerramento.includes('<cUF>52</cUF><cMun>5208707</cMun>'), eventoEncerramento)
  await esperar('encerrar de novo', encerrar({}), '631', '/mdfe/encerrar')
  await esperar('cancelar encerrado', { chaveAcesso: mdfe, justificativa: JUSTIFICATIVA }, '609', '/mdfe/cancelar')
  await esperar('encerrar inexistente', { chaveAcesso: chaveExterna('58') }, '217', '/mdfe/encerrar')
  await esperar('cancelar CT-e depois do encerramento', cancelarCte, '101', '/cte/cancelar')
  await esperar('MDF-e com CT-e cancelado', comCte(), '673')
  const comNfe = (chave: string) => comCargaPropria((p) => (p.documentos[0].chave = chave))
  await esperar('MDF-e com NF-e do sandbox', comNfe(await emitirNfe('NF-e emitida no sandbox')), '100')
  const nfeCancelada = await emitirNfe('NF-e para cancelar')
  await esperar('cancelar a NF-e', { chaveAcesso: nfeCancelada, justificativa: 'Cancelamento de teste da NF-e transportada' }, '101', '/nfe/cancelar')
  await esperar('MDF-e com NF-e cancelada', comNfe(nfeCancelada), '677')

  // Limpeza: nao deixa MDF-e em aberto (senao, em 30 dias, o emitente cai na 686).
  for (const chaveAcesso of abertos) await chamar('/mdfe/encerrar', { chaveAcesso })

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTodos os cenarios passaram')
  process.exit(falhas ? 1 : 0)
}

main()
