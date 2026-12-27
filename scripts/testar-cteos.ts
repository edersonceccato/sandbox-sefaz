// ─────────────────────────────────────────────
// Teste de ponta a ponta do CT-e OS (servidor precisa estar no ar).
// Para cada regra implementada, altera um payload valido e confere o cStat.
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-cteos.ts
// ─────────────────────────────────────────────

import { EXEMPLO_EMITIR_CTE } from '../src/docs/exemplos'
import { calcularDvModulo11 } from '../src/shared/utils/chave-acesso'

const BASE = process.env.BASE_URL ?? 'http://localhost:3333'
type Payload = Record<string, any>
const clone = <T>(p: T): T => JSON.parse(JSON.stringify(p))

const emitente = EXEMPLO_EMITIR_CTE.emitente
const tomador: Payload = { ...EXEMPLO_EMITIR_CTE.remetente, documento: '11444777000161', ie: '110042490114' }
const AMANHA = new Date(Date.now() + 86_400_000).toISOString()
const chave = (modelo: string, numero: number, cnpj = '11222333000181') => {
  const c = `352612${cnpj}${modelo}001${String(numero).padStart(9, '0')}112345678`
  return c + calcularDvModulo11(c)
}
const comDvErrado = (c: string) => c.slice(0, 43) + ((Number(c[43]) + 1) % 10)

// Fretamento eventual de Santos/SP a Curitiba/PR.
const PESSOAS: Payload = {
  emitente,
  tomador,
  tpServico: '6',
  cfop: '6357',
  inicioPrestacao: { codMunicipio: '3548500', municipio: 'SANTOS', uf: 'SP' },
  terminoPrestacao: { codMunicipio: '4106902', municipio: 'CURITIBA', uf: 'PR' },
  servico: { descricao: 'FRETAMENTO DE PASSAGEIROS', quantidade: 40 },
  valorTotal: 3500,
  componentes: [{ nome: 'FRETAMENTO', valor: 3500 }],
  icms: { cst: '00', pICMS: 12 },
  tributosFederais: { inss: 385 },
  modal: { taf: '123456789012', veiculo: { placa: 'ABC1D23', renavam: '12345678901', uf: 'SP' }, fretamento: { tipo: '1', dataHoraViagem: AMANHA } },
  seguros: [{ responsavel: '4', seguradora: 'SEGURADORA EXEMPLO', apolice: '123' }],
}
const VALORES: Payload = {
  emitente,
  tomador,
  tpServico: '7',
  cfop: '5359',
  inicioPrestacao: PESSOAS.inicioPrestacao,
  terminoPrestacao: { codMunicipio: '3550308', municipio: 'SAO PAULO', uf: 'SP' },
  servico: { descricao: 'TRANSPORTE DE VALORES' },
  valorTotal: 800,
  icms: { cst: '40' },
  gtves: [{ chave: chave('64', 1), componentes: [{ tipo: '1', valor: 500 }, { tipo: '6', nome: 'ESCOLTA', valor: 300 }] }],
}
const BAGAGEM: Payload = {
  emitente,
  tpServico: '8',
  cfop: '6357',
  inicioPrestacao: PESSOAS.inicioPrestacao,
  terminoPrestacao: PESSOAS.terminoPrestacao,
  servico: { descricao: 'EXCESSO DE BAGAGEM', quantidade: 2 },
  valorTotal: 90,
  icms: { cst: '00', pICMS: 12 },
  modal: { taf: '123456789012' },
  documentosReferenciados: [{ chaveBpe: chave('63', 1) }, { numero: '55', serie: '1', dataEmissao: '2026-12-01', valor: 200 }],
}

async function post(rota: string, corpo: Payload): Promise<Payload> {
  const r = await fetch(`${BASE}${rota}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  if (r.status === 429) {
    // Limite de requisicoes por minuto da API: espera a janela e tenta de novo.
    await new Promise((ok) => setTimeout(ok, 5000))
    return post(rota, corpo)
  }
  return { http: r.status, ...(await r.json()) }
}

let falhas = 0
async function esperar(nome: string, corpo: Payload, cstat: string, rota = '/cteos/emitir') {
  const r = await post(rota, corpo)
  const obtido = r.http === 200 ? r.cstat : String(r.http)
  const ok = obtido === cstat
  if (!ok) falhas++
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${cstat.padEnd(4)} ${nome}${ok ? '' : ` -> obtido ${obtido} ${r.mensagem ?? r.message ?? ''}`}`)
  return r
}
const caso = (base: Payload, rotulo: string) => (nome: string, cstat: string, alterar: (p: Payload) => void = () => {}) => {
  const p = clone(base)
  alterar(p)
  return esperar(`${rotulo}: ${nome}`, p, cstat)
}
const pessoas = caso(PESSOAS, 'pessoas')
const valores = caso(VALORES, 'valores')
const bagagem = caso(BAGAGEM, 'bagagem')

async function main() {
  // Sucesso nos tres servicos
  const p1 = await pessoas('fretamento eventual', '100')
  const v1 = await valores('com GTV-e', '100')
  await bagagem('com BP-e e documento em papel', '100')
  const conferir = (nome: string, r: Payload, ...trechos: string[]) => {
    for (const trecho of trechos) if (!String(r.xml).includes(trecho)) { falhas++; console.log(`FALHA XML ${nome} sem ${trecho}`) }
  }
  conferir('pessoas', p1, '<cteOSProc', '<mod>67</mod>', '<tpServ>6</tpServ>', '<vINSS>385.00</vINSS>', '<rodoOS><TAF>123456789012</TAF>', '<tpFretamento>1</tpFretamento>')
  conferir('valores', v1, '<infGTVe><chCTe>', '<xComp>ESCOLTA</xComp>')
  if (p1.chaveAcesso?.slice(20, 22) !== '67') { falhas++; console.log('FALHA modelo da chave') }

  // Transporte de pessoas
  await pessoas('sem UF de termino', '751', (p) => delete p.terminoPrestacao)
  await pessoas('sem municipio de inicio', '752', (p) => delete p.inicioPrestacao.codMunicipio)
  const paraMT = (p: Payload) => (p.terminoPrestacao = { codMunicipio: '5103403', municipio: 'CUIABA', uf: 'MT' })
  await pessoas('SP a MT sem percurso', '753', paraMT)
  await pessoas('SP a MT passando por MS', '100', (p) => { paraMT(p); p.percurso = ['MS'] })
  await pessoas('percurso fora de ordem', '753', (p) => { paraMT(p); p.percurso = ['GO', 'MS'] })
  await pessoas('sem tomador', '757', (p) => delete p.tomador)
  await pessoas('sem modal', '798', (p) => delete p.modal)
  await pessoas('interestadual sem TAF', '840', (p) => { delete p.modal.taf; p.modal.numeroRegistroEstadual = '1'.repeat(25) })
  const interna = (p: Payload) => { p.terminoPrestacao = VALORES.terminoPrestacao; p.cfop = '5357' }
  await pessoas('interna sem registro estadual', '839', interna)
  await pessoas('interna com registro estadual', '100', (p) => { interna(p); delete p.modal.taf; p.modal.numeroRegistroEstadual = '1'.repeat(25) })
  await pessoas('sem fretamento', '841', (p) => delete p.modal.fretamento)
  await pessoas('eventual sem data da viagem', '837', (p) => delete p.modal.fretamento.dataHoraViagem)
  await pessoas('continuo sem data da viagem', '100', (p) => (p.modal.fretamento = { tipo: '2' }))
  await pessoas('viagem no passado', '838', (p) => (p.modal.fretamento.dataHoraViagem = '2026-01-01T10:00:00-03:00'))
  await pessoas('TAF com 5 digitos', '580', (p) => (p.modal.taf = '12345'))
  await pessoas('placa invalida', '580', (p) => (p.modal.veiculo.placa = 'AB'))
  await pessoas('tomador pessoa juridica sem INSS', '760', (p) => delete p.tributosFederais)
  await pessoas('tomador pessoa fisica sem INSS', '100', (p) => { delete p.tributosFederais; p.tomador = { ...p.tomador, documento: '52998224725' }; delete p.tomador.ie })
  await pessoas('CT-e cancelado referenciado', '815', (p) => (p.chaveCteCancelado = p1.chaveAcesso))
  await pessoas('GTV-e em transporte de pessoas', '881', (p) => (p.gtves = VALORES.gtves))
  await pessoas('sem servico', '458', (p) => delete p.servico)

  // Transporte de valores
  await valores('sem termino', '380', (p) => delete p.terminoPrestacao)
  await valores('com grupo do modal', '829', (p) => (p.modal = PESSOAS.modal))
  await valores('sem tomador', '757', (p) => delete p.tomador)
  await valores('GTV-e com chave invalida', '882', (p) => (p.gtves[0].chave = comDvErrado(p.gtves[0].chave)))
  await valores('GTV-e de outro emitente', '886', (p) => (p.gtves[0].chave = chave('64', 1, '11444777000161')))
  await valores('GTV-e repetida', '887', (p) => p.gtves.push(p.gtves[0]))
  await valores('componente Outros sem nome', '898', (p) => delete p.gtves[0].componentes[1].nome)
  await valores('soma das GTV-e diferente', '899', (p) => (p.gtves[0].componentes[0].valor = 499))

  // Excesso de bagagem
  await bagagem('sem documento referenciado', '754', (p) => delete p.documentosReferenciados)
  await bagagem('BP-e com chave invalida', '891', (p) => (p.documentosReferenciados[0].chaveBpe = comDvErrado(chave('63', 1))))
  await bagagem('BP-e de outro emitente', '897', (p) => (p.documentosReferenciados[0].chaveBpe = chave('63', 1, '11444777000161')))
  await bagagem('sem modal', '798', (p) => delete p.modal)

  // Regras comuns ao CT-e
  await pessoas('CNPJ do emitente invalido', '207', (p) => (p.emitente.documento = '11222333000182'))
  await pessoas('IE do emitente invalida', '209', (p) => (p.emitente.ie = '110042490115'))
  await pessoas('CNPJ do tomador invalido', '444', (p) => (p.tomador.documento = '11222333000182'))
  await pessoas('IE do tomador invalida', '448', (p) => (p.tomador.ie = '999'))
  await pessoas('municipio de inicio de outra UF', '456', (p) => (p.inicioPrestacao.codMunicipio = '3304557'))
  await pessoas('municipio de termino inexistente', '542', (p) => (p.terminoPrestacao.codMunicipio = '4106903'))
  await pessoas('CFOP de venda', '676', (p) => (p.cfop = '5102'))
  await pessoas('ICMS divergente', '675', (p) => (p.icms.vICMS = 1))
  await pessoas('CST 60 (nao existe no CT-e OS)', '215', (p) => (p.icms.cst = '60'))
  await pessoas('valor a receber maior', '531', (p) => (p.valorReceber = 9999))
  await pessoas('valor acima do limite', '650', (p) => (p.valorTotal = 10_000_000))
  await pessoas('serie reservada', '670', (p) => (p.serie = 890))
  await pessoas('servico de carga (estrutural)', '400', (p) => (p.tpServico = '0'))
  await pessoas('_simular 758', '758', (p) => (p._simular = '758'))
  const serie = 100 + Math.floor(Math.random() * 700)
  const numero = 1 + Math.floor(Math.random() * 1e8)
  const numerar = (p: Payload) => { p.serie = serie; p.numero = numero }
  await pessoas('numero manual', '100', numerar)
  await pessoas('mesmo numero de novo', '204', numerar)

  // Complemento e substituicao
  const referenciar = (tpCTe: string, chaveReferenciada: string, alterar: (p: Payload) => void = () => {}) => (p: Payload) => { p.tpCTe = tpCTe; p.chaveReferenciada = chaveReferenciada; alterar(p) }
  const original = (await pessoas('para complementar', '100')).chaveAcesso as string
  await pessoas('complemento com chave invalida', '859', referenciar('1', comDvErrado(original)))
  await pessoas('complemento de CT-e OS inexistente', '267', referenciar('1', chave('67', 999999)))
  await pessoas('complemento com outro tomador', '804', referenciar('1', original, (p) => { p.tomador.documento = '11222333000181' }))
  await valores('complemento com outro servico', '835', referenciar('1', original, (p) => { p.terminoPrestacao = PESSOAS.terminoPrestacao; delete p.gtves }))
  const complemento = await pessoas('complemento (sem servico nem modal)', '100', referenciar('1', original, (p) => { delete p.servico; delete p.modal; delete p.seguros }))
  await pessoas('substituto de complementado', '659', referenciar('3', original))
  await pessoas('substituto com chave de outro modelo', '858', referenciar('3', chave('57', 1)))
  await pessoas('substituto de inexistente', '568', referenciar('3', chave('67', 999999)))
  await pessoas('substituto sem desacordo', '739', referenciar('3', p1.chaveAcesso))
  await esperar('desacordo do CT-e OS', { chaveAcesso: p1.chaveAcesso, documentoTomador: tomador.documento, observacao: 'Valor cobrado acima do combinado' }, '135', '/cte/desacordo')
  await pessoas('substituto com outro termino', '560', referenciar('3', p1.chaveAcesso, (p) => { paraMT(p); p.percurso = ['MS'] }))
  const substituto = await pessoas('substituto', '100', referenciar('3', p1.chaveAcesso))
  await pessoas('substituido duas vezes', '570', referenciar('3', p1.chaveAcesso))

  // Cancelamento, eventos e status
  const cancelar = (nome: string, chaveAcesso: string, cstat: string, justificativa = 'Cancelamento de teste do CT-e OS') =>
    esperar(nome, { chaveAcesso, justificativa }, cstat, '/cteos/cancelar')
  await cancelar('cancelar substituido', p1.chaveAcesso, '576')
  await cancelar('cancelar substituto', substituto.chaveAcesso, '574')
  await cancelar('cancelar complementado', original, '660')
  await cancelar('cancelar complemento', complemento.chaveAcesso, '101')
  await cancelar('justificativa curta', v1.chaveAcesso, '630', 'curta')
  await cancelar('chave invalida', comDvErrado(v1.chaveAcesso), '236')
  await cancelar('CT-e OS inexistente', chave('67', 999999), '217')
  await cancelar('cancelamento', v1.chaveAcesso, '101')
  await cancelar('cancelar de novo', v1.chaveAcesso, '218')
  await valores('no lugar do cancelado', '100', (p) => (p.chaveCteCancelado = v1.chaveAcesso))
  await valores('no lugar de inexistente', '824', (p) => (p.chaveCteCancelado = chave('67', 999999)))
  await valores('no lugar de autorizado', '826', (p) => (p.chaveCteCancelado = original))
  const cce = (nome: string, cstat: string, grupo: string, campo: string) =>
    esperar(nome, { chaveAcesso: original, correcoes: [{ grupo, campo, valor: 'x' }] }, cstat, '/cte/carta-correcao')
  await cce('CC-e de campo proibido no modelo 67', '681', 'toma', 'CNPJ')
  await cce('CC-e do CT-e OS', '135', 'infServico', 'xDescServ')
  await esperar('comprovante de entrega (so modelo 57)', { chaveAcesso: original, recebedor: { nome: 'FULANO', documento: '123' }, imagemBase64: 'aW1n' }, '732', '/cte/comprovante-entrega')
  for (const [consulta, cstat] of [['', '107'], ['?_simular=108', '108'], ['?_simular=109', '109']]) {
    const corpo = (await (await fetch(`${BASE}/cteos/status${consulta}`)).json()) as Payload
    if (corpo.cstat !== cstat) falhas++
    console.log(`${corpo.cstat === cstat ? 'OK   ' : 'FALHA'} ${cstat}  status do servico ${consulta}`)
  }

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTodos os cenarios passaram')
  process.exit(falhas ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
