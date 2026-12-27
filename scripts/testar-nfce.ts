// ─────────────────────────────────────────────
// Teste de ponta a ponta da NFC-e (servidor precisa estar no ar).
// Emite, confere XML/QR Code/DANFE, provoca cada rejeicao propria do modelo 65 e cancela.
// As regras comuns com a NF-e sao cobertas por testar-nfe.ts.
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-nfce.ts
//
// SALVAR_EM=/uma/pasta grava os XML e PDF gerados, para conferir a mao.
// Obs.: o prazo de 30 minutos (501) so da para provocar por _simular aqui.
// ─────────────────────────────────────────────

import { writeFileSync } from 'node:fs'
import { calcularDvModulo11, chaveAcessoValida } from '../src/shared/utils/chave-acesso'

const BASE = process.env.BASE_URL ?? 'http://localhost:3333'
type Payload = Record<string, any>

const EXEMPLO: Payload = {
  emitente: {
    documento: '11222333000181', ie: '123456785004', nome: 'EMPRESA TREINO LTDA',
    endereco: { logradouro: 'RUA A', numero: '10', bairro: 'CENTRO', codMunicipio: '3548500', municipio: 'SANTOS', uf: 'SP', cep: '11013151' },
  },
  itens: [
    { codigo: 'A1', descricao: 'CAFE TORRADO 500G', ncm: '09012100', cfop: '5102', unidade: 'UN', quantidade: 2, valorUnitario: 18.9 },
    { codigo: 'B2', descricao: 'PAO FRANCES', ncm: '19059090', cfop: '5102', unidade: 'KG', quantidade: 0.35, valorUnitario: 20 },
  ],
  valorTotal: 44.8,
  pagamentos: [{ meio: '01', valor: 50 }],
  troco: 5.2,
}
const consumidor = {
  documento: '52998224725', nome: 'CLIENTE EXEMPLO',
  endereco: { logradouro: 'RUA B', numero: '20', bairro: 'CENTRO', codMunicipio: '3550308', municipio: 'SAO PAULO', uf: 'SP', cep: '01000000' },
}
const com = (alterar: (p: Payload) => void): Payload => {
  const p = JSON.parse(JSON.stringify(EXEMPLO))
  alterar(p)
  return p
}

async function post(rota: string, corpo: unknown): Promise<Payload> {
  // Espaca as chamadas: a API limita a 300 requisicoes por minuto.
  await new Promise((ok) => setTimeout(ok, 210))
  const r = await fetch(`${BASE}${rota}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  return { http: r.status, ...(await r.json()) }
}

let falhas = 0
let total = 0
function conferir(nome: string, ok: boolean, detalhe: unknown = '') {
  total++
  if (!ok) falhas++
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${nome}${ok ? '' : ` -> ${detalhe}`}`)
}
async function esperar(nome: string, corpo: unknown, cstat: string, rota = '/nfce/emitir') {
  const r = await post(rota, corpo)
  const obtido = r.http === 200 ? r.cstat : String(r.http)
  conferir(`${cstat.padEnd(4)} ${nome}`, obtido === cstat, `obtido ${obtido} ${r.mensagem ?? r.message ?? ''} ${JSON.stringify(r.errors ?? '')}`)
  if (r.xml && process.env.SALVAR_EM) {
    const arquivo = `${process.env.SALVAR_EM}/nfce-${nome.replace(/\W+/g, '-')}`
    writeFileSync(`${arquivo}.xml`, r.xml)
    if (r.pdfBase64) writeFileSync(`${arquivo}.pdf`, Buffer.from(r.pdfBase64, 'base64'))
  }
  return r
}
const tag = (xml = '', nome: string) => xml.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1]

async function main() {
  // ── Emissao ──
  const base = await esperar('consumidor nao identificado, em dinheiro com troco', EXEMPLO, '100')
  const { xml, chaveAcesso: chave } = base
  conferir('chave valida, de modelo 65', chaveAcessoValida(chave ?? '') && chave.slice(20, 22) === '65', chave)
  conferir('xml  mod 65, tpImp 4 e indPres 1', tag(xml, 'mod') === '65' && tag(xml, 'tpImp') === '4' && tag(xml, 'indPres') === '1')
  conferir('xml  sem dest', !xml?.includes('<dest>'))
  conferir('xml  QR Code versao 3, sem CSC', tag(xml, 'qrCode')?.endsWith(`?p=${chave}|3|2`), tag(xml, 'qrCode'))
  conferir('xml  urlChave da UF', tag(xml, 'urlChave')?.includes('fazenda.sp.gov.br'), tag(xml, 'urlChave'))
  conferir('xml  pagamento e troco', tag(xml, 'tPag') === '01' && tag(xml, 'vPag') === '50.00' && tag(xml, 'vTroco') === '5.20')
  conferir('PDF gerado', Buffer.from(base.pdfBase64 ?? '', 'base64').subarray(0, 5).toString() === '%PDF-')

  const identificado = await esperar('consumidor identificado', com((p) => (p.destinatario = consumidor)), '100')
  conferir('xml  dest com CPF e indIEDest 9', tag(identificado.xml, 'CPF') === '52998224725' && tag(identificado.xml, 'indIEDest') === '9')
  const soCpf = await esperar('so o CPF do consumidor', com((p) => (p.destinatario = { documento: '529.982.247-25' })), '100')
  conferir('xml  dest so com CPF', soCpf.xml?.includes('<dest><CPF>52998224725</CPF><indIEDest>9</indIEDest></dest>'))
  await esperar('consumidor de outra UF em venda presencial', com((p) => { p.destinatario = JSON.parse(JSON.stringify(consumidor)); Object.assign(p.destinatario.endereco, { uf: 'RJ', codMunicipio: '3304557' }) }), '100')
  const cartao = await esperar('cartao integrado e PIX', com((p) => {
    p.pagamentos = [{ meio: '03', valor: 24.8, cartao: { integracao: '1', cnpj: '11.444.777/0001-61', bandeira: '01', autorizacao: 'A1B2C3' } }, { meio: '17', valor: 20, cartao: {} }]
    delete p.troco
  }), '100')
  conferir('xml  grupo card', cartao.xml?.includes('<card><tpIntegra>1</tpIntegra><CNPJ>11444777000161</CNPJ><tBand>01</tBand><cAut>A1B2C3</cAut></card>') && cartao.xml?.includes('<card><tpIntegra>2</tpIntegra></card>'))
  await esperar('80 itens', com((p) => {
    p.itens = Array.from({ length: 80 }, (_, i) => ({ codigo: `COD${i + 1}`, descricao: `PRODUTO ${i + 1} COM DESCRICAO LONGA PARA QUEBRAR LINHA NO CUPOM`, ncm: '09012100', quantidade: 1, valorUnitario: 1 }))
    p.valorTotal = 80; p.pagamentos = [{ meio: '01', valor: 80 }]; delete p.troco
  }), '100')
  const pago = (p: Payload, v: number) => { p.valorTotal = v; p.pagamentos = [{ meio: '01', valor: v }]; delete p.troco }
  await esperar('com desconto', com((p) => { p.itens[0].desconto = 4.8; pago(p, 40) }), '100')

  // ── Regime normal ──
  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10)
  const normal = (alterar: (p: Payload, impostos: Payload, item: Payload) => void = () => {}) =>
    com((p) => {
      p.emitente.crt = '3'
      p.itens = [{ descricao: 'PRODUTO', ncm: '09012100', cfop: '5102', quantidade: 1, valorUnitario: 100, impostos: { icms: { cst: '00', pICMS: 18 }, pis: { cst: '01', pPIS: 1.65 }, cofins: { cst: '01', pCOFINS: 7.6 }, ibsCbs: { cst: '000', cClassTrib: '000001' } } }]
      // Base do IBS/CBS: 100 - 18 - 1,35 - 6,23 = 74,42. A partir de 01/03/2027 o total a pagar inclui IBS (0,08) e CBS (7,74).
      pago(p, 100)
      if (hoje >= '2027-03-01') p.pagamentos[0].valor = 107.82
      alterar(p, p.itens[0].impostos, p.itens[0])
    })
  const crt3 = await esperar('CRT 3 com ICMS, PIS, COFINS e IBS/CBS', normal(), '100')
  conferir('xml  CRT 3: base do IBS/CBS 74.42', tag(crt3.xml, 'vBCIBSCBS') === '74.42', tag(crt3.xml, 'vBCIBSCBS'))
  await esperar('CST 60 com CFOP 5405', normal((_p, i, item) => { i.icms = { cst: '60' }; item.cfop = '5405'; delete i.ibsCbs; i.ibsCbs = { cst: '410', cClassTrib: '410001' }; pago(_p, 100) }), '100')
  await esperar('CST 10', normal((_p, i) => (i.icms = { cst: '10', pICMS: 18, pICMSST: 18, pMVAST: 40 })), '766')
  await esperar('CST 90 com ST', normal((_p, i) => (i.icms = { cst: '90', pICMS: 18, pICMSST: 18, pMVAST: 40 })), '381')
  await esperar('CST 00 com CFOP de ST', normal((_p, _i, item) => (item.cfop = '5405')), '382')
  await esperar('IPI', normal((_p, i) => (i.ipi = { cst: '50', pIPI: 10 })), '742')
  await esperar('DIFAL', normal((_p, i) => (i.icmsUfDest = { pICMSUFDest: 18 })), '807')
  await esperar('sem o grupo IBS/CBS', normal((_p, i) => delete i.ibsCbs), '1115')
  await esperar('cClassTrib que nao vale para a NFC-e', normal((_p, i) => (i.ibsCbs = { cst: '410', cClassTrib: '410002' })), '1025')
  const csosn = (codigo: Payload, cfop = '5102') => com((p) => { p.itens[0].cfop = cfop; p.itens[0].impostos = { icms: codigo } })
  await esperar('CSOSN 500 com CFOP 5405', csosn({ csosn: '500' }, '5405'), '100')
  await esperar('CSOSN 101', csosn({ csosn: '101', pCredSN: 1 }), '383')
  await esperar('CSOSN 900 com ST', csosn({ csosn: '900', pICMSST: 18, pMVAST: 40 }), '385')
  await esperar('CSOSN 500 com CFOP 5102', csosn({ csosn: '500' }), '386')

  // ── Operacao, consumidor e itens ──
  await esperar('entrada', com((p) => (p.tpNF = '0')), '706')
  await esperar('interestadual', com((p) => (p.idDest = '2')), '707')
  await esperar('devolucao', com((p) => (p.finNFe = '4')), '715')
  await esperar('sem consumidor final', com((p) => (p.indFinal = '0')), '716')
  await esperar('venda pela internet', com((p) => (p.indPres = '2')), '717')
  await esperar('entrega a domicilio', com((p) => (p.indPres = '4')), '785')
  await esperar('com nota referenciada', com((p) => (p.chaveReferenciada = chave)), '708')
  await esperar('CNPJ do emitente invalido', com((p) => (p.emitente.documento = '11222333000182')), '207')
  await esperar('produtor rural pessoa fisica (QR Code versao 3)', com((p) => { p.emitente.documento = '52998224725'; p.serie = 920 }), '100')
  await esperar('CPF do consumidor invalido', com((p) => (p.destinatario = { documento: '52998224726' })), '237')
  await esperar('consumidor igual ao emitente', com((p) => (p.destinatario = { documento: '11222333000181' })), '220')
  await esperar('consumidor com IE', com((p) => (p.destinatario = { ...consumidor, ie: '110042490114' })), '789')
  await esperar('endereco do consumidor incompleto', com((p) => (p.destinatario = { ...consumidor, endereco: { uf: 'SP' } })), '400')
  await esperar('CFOP 5949', com((p) => (p.itens[0].cfop = '5949')), '725')
  await esperar('CFOP de servico', com((p) => (p.itens[0].cfop = '5933')), '374')
  await esperar('com frete', com((p) => { p.itens[0].frete = 10; pago(p, 54.8) }), '753')
  await esperar('total diferente dos itens', com((p) => (p.valorTotal = 50)), '610')
  const grande = (v: number, destinatario?: Payload) => com((p) => { p.itens = [{ descricao: 'PRODUTO CARO', ncm: '09012100', quantidade: 1, valorUnitario: v }]; pago(p, v); p.destinatario = destinatario })
  await esperar('R$ 10.000,01 sem consumidor', grande(10000.01), '750')
  await esperar('R$ 10.000,01 sem nome', grande(10000.01, { documento: consumidor.documento }), '751')
  await esperar('R$ 10.000,01 sem endereco', grande(10000.01, { documento: consumidor.documento, nome: consumidor.nome }), '752')
  await esperar('R$ 10.000,01 com consumidor completo', grande(10000.01, consumidor), '100')
  await esperar('acima de R$ 200.000,00', grande(200000.01, consumidor), '780')

  // ── Pagamento ──
  const pagar = (pagamentos: Payload[], troco?: number) => com((p) => Object.assign(p, { pagamentos, troco }))
  await esperar('sem pagamentos', com((p) => delete p.pagamentos), '400')
  await esperar('duplicata mercantil', pagar([{ meio: '14', valor: 44.8 }]), '857')
  await esperar('meio 90 (sem pagamento)', pagar([{ meio: '90', valor: 0 }]), '899')
  await esperar('meio 99 (outros)', pagar([{ meio: '99', descricao: 'PERMUTA', valor: 44.8 }]), '436')
  await esperar('cartao sem os dados', pagar([{ meio: '04', valor: 44.8 }]), '391')
  await esperar('PIX sem os dados', pagar([{ meio: '17', valor: 44.8 }]), '391')
  await esperar('cartao integrado sem autorizacao', pagar([{ meio: '03', valor: 44.8, cartao: { integracao: '1' } }]), '392')
  await esperar('CNPJ da credenciadora invalido', pagar([{ meio: '03', valor: 44.8, cartao: { cnpj: '11222333000182' } }]), '437')
  await esperar('pago a menos', pagar([{ meio: '01', valor: 40 }]), '865')
  await esperar('pago a mais sem troco', pagar([{ meio: '01', valor: 50 }]), '866')
  await esperar('troco errado', pagar([{ meio: '01', valor: 50 }], 5), '869')

  // ── Numeracao propria e _simular ──
  const numero = Number(String(Date.now()).slice(-8)) + 1
  const numerada = (p: Payload) => Object.assign(p, { serie: 3, numero })
  const paraCancelar = await esperar('numero manual', com(numerada), '100')
  await esperar('numero repetido', com(numerada), '204')
  await esperar('_simular 301', com((p) => (p._simular = '301')), '301')
  await esperar('_simular inexistente', com((p) => (p._simular = '9999')), '400')

  // ── Devolucao da venda por NF-e, com a NFC-e referenciada ──
  const devolver = (valorTotal: number, cstat: string) =>
    esperar(`NF-e de devolucao da NFC-e, de R$ ${valorTotal}`, { emitente: EXEMPLO.emitente, destinatario: consumidor, finNFe: '4', tpNF: '0', itens: [{ descricao: 'CAFE TORRADO 500G', ncm: '09012100', cfop: '1202', valorTotal }], valorTotal, chaveReferenciada: identificado.chaveAcesso }, cstat, '/nfe/emitir')
  await devolver(37.8, '100')
  await devolver(100, '545')

  // ── Cancelamento, eventos e status ──
  const justificativa = 'Cliente desistiu da compra'
  const cancelar = (nome: string, corpo: Payload, cstat: string) => esperar(nome, corpo, cstat, '/nfce/cancelar')
  const outroNumero = chave.slice(0, 25) + '999999998' + chave.slice(34, 43)
  await cancelar('chave inexistente', { chaveAcesso: outroNumero + calcularDvModulo11(outroNumero), justificativa }, '494')
  await cancelar('sem justificativa', { chaveAcesso: chave }, '493')
  await cancelar('fora do prazo (_simular)', { chaveAcesso: chave, justificativa, _simular: '501' }, '501')
  await esperar('cancelar pela rota da NF-e', { chaveAcesso: chave, justificativa }, '494', '/nfe/cancelar')
  await cancelar('cancelamento', { chaveAcesso: chave, justificativa }, '101')
  await cancelar('cancelar de novo', { chaveAcesso: chave, justificativa }, '573')
  await cancelar('cancelamento da numerada', { chaveAcesso: paraCancelar.chaveAcesso, justificativa }, '101')
  await esperar('reusar numero de nota cancelada', com(numerada), '218')
  const evento = await (await fetch(`${BASE}/documentos/${chave}/evento`)).text()
  conferir('xml  evento de cancelamento', evento.includes(`Id="ID110111${chave}01"`) && tag(evento, 'cStat') === '135')
  const pdf = Buffer.from(await (await fetch(`${BASE}/documentos/${chave}/pdf`)).arrayBuffer())
  if (process.env.SALVAR_EM) { writeFileSync(`${process.env.SALVAR_EM}/nfce-evento.xml`, evento); writeFileSync(`${process.env.SALVAR_EM}/nfce-cancelada.pdf`, pdf) }
  conferir('PDF carimbado', pdf.subarray(0, 5).toString() === '%PDF-' && pdf.toString('base64') !== base.pdfBase64)
  await esperar('carta de correcao de NFC-e', { chaveAcesso: identificado.chaveAcesso, correcao: 'Correcao de teste da nota' }, '784', '/nfe/carta-correcao')
  const status = await (await fetch(`${BASE}/nfce/status?uf=PR`)).json() as Payload
  conferir('107  status do servico', status.cstat === '107' && status.cUF === '41', JSON.stringify(status))

  console.log(falhas ? `\n${falhas} falha(s) em ${total} verificacoes` : `\nTodas as ${total} verificacoes passaram`)
  process.exit(falhas ? 1 : 0)
}

main()
