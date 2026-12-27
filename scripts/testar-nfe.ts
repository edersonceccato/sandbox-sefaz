// ─────────────────────────────────────────────
// Teste de ponta a ponta da NF-e (servidor precisa estar no ar).
// Emite, confere XML/chave/totais, provoca cada rejeicao implementada e cancela.
// Pode rodar varias vezes no mesmo banco (usa numeros novos a cada vez).
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-nfe.ts
//
// SALVAR_EM=/uma/pasta grava os XML e PDF gerados, para conferir a mao.
// Obs.: o prazo de 24h (501) so da para provocar por _simular aqui.
// ─────────────────────────────────────────────

import { writeFileSync } from 'node:fs'
import { EXEMPLO_EMITIR_CTE, EXEMPLO_EMITIR_NFE } from '../src/docs/exemplos'
import { calcularDvModulo11, chaveAcessoValida } from '../src/shared/utils/chave-acesso'

const BASE = process.env.BASE_URL ?? 'http://localhost:3333'
type Payload = Record<string, any>

const com = (alterar: (p: Payload) => void): Payload => {
  const p = JSON.parse(JSON.stringify(EXEMPLO_EMITIR_NFE))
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
async function esperar(nome: string, corpo: unknown, cstat: string, rota = '/nfe/emitir') {
  const r = await post(rota, corpo)
  const obtido = r.http === 200 ? r.cstat : String(r.http)
  conferir(`${cstat.padEnd(4)} ${nome}`, obtido === cstat, `obtido ${obtido} ${r.mensagem ?? r.message ?? ''} ${JSON.stringify(r.errors ?? '')}`)
  if (r.xml && process.env.SALVAR_EM) {
    const arquivo = `${process.env.SALVAR_EM}/${nome.replace(/\W+/g, '-')}`
    writeFileSync(`${arquivo}.xml`, r.xml)
    writeFileSync(`${arquivo}.pdf`, Buffer.from(r.pdfBase64, 'base64'))
  }
  return r
}

const tag = (xml: string, nome: string) => xml.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1]
const todas = (xml: string, nome: string) => [...xml.matchAll(new RegExp(`<${nome}>([^<]*)</${nome}>`, 'g'))].map((m) => m[1])
const chaveCom = (base43: string) => base43 + calcularDvModulo11(base43)

// Chave, totais e itens tem que contar a mesma historia.
function conferirXml(nome: string, xml: string) {
  const chave = tag(xml, 'chNFe') ?? ''
  const montada =
    tag(xml, 'cUF')! + tag(xml, 'dhEmi')!.slice(2, 7).replace('-', '') + (tag(xml, 'CNPJ') ?? tag(xml, 'CPF')!).padStart(14, '0') + tag(xml, 'mod') +
    tag(xml, 'serie')!.padStart(3, '0') + tag(xml, 'nNF')!.padStart(9, '0') + tag(xml, 'tpEmis') + tag(xml, 'cNF') + tag(xml, 'cDV')
  conferir(`xml  ${nome}: chave coerente com os campos`, chaveAcessoValida(chave) && montada === chave && xml.includes(`Id="NFe${chave}"`), `${montada} x ${chave}`)
  const produtos = todas(xml.slice(0, xml.indexOf('<total>')), 'vProd').reduce((s, v) => s + Number(v), 0)
  conferir(`xml  ${nome}: vProd total = soma dos itens`, produtos.toFixed(2) === tag(xml.slice(xml.indexOf('<total>')), 'vProd'), produtos)
  conferir(`xml  ${nome}: grupos na ordem do leiaute`, /<infNFe [^>]*><ide>.*<\/ide><emit>.*<dest>.*<det .*<total>.*<transp>.*<pag>/s.test(xml))
  conferir(`xml  ${nome}: sem undefined/NaN e sem QR Code`, !/undefined|NaN|qrCode/.test(xml))
}

async function main() {
  const cnpjInvalido = '11222333000182'
  const outroCnpj = '11444777000161'
  const rj = (p: Payload) => Object.assign(p.destinatario.endereco, { uf: 'RJ', codMunicipio: '3304557', municipio: 'RIO DE JANEIRO' })
  const numeroNovo = Number(String(Date.now()).slice(-8)) + 1

  // ── Emissao ──
  const base = await esperar('payload de exemplo', EXEMPLO_EMITIR_NFE, '100')
  conferirXml('exemplo', base.xml)
  conferir('PDF gerado', Buffer.from(base.pdfBase64 ?? '', 'base64').subarray(0, 5).toString() === '%PDF-')

  const minimo = await esperar('sem itens, serie nem natureza', com((p) => { delete p.itens; delete p.serie; delete p.naturezaOperacao; delete p.informacoesComplementares }), '100')
  conferirXml('minimo', minimo.xml)

  const muitos = await esperar('65 itens', com((p) => {
    p.itens = Array.from({ length: 65 }, (_, i) => ({ codigo: `COD-${i + 1}`, descricao: `PRODUTO NUMERO ${i + 1} COM DESCRICAO LONGA PARA QUEBRAR LINHA NO DANFE`, ncm: '84714900', cfop: '5102', unidade: 'UN', quantidade: 3, valorUnitario: 0.1 }))
    p.valorTotal = 19.5
  }), '100')
  conferirXml('65 itens', muitos.xml)
  conferir('xml  65 itens: nItem de 1 a 65', todas(muitos.xml, 'xProd').length === 65 && muitos.xml.includes('nItem="65"'))

  const especial = await esperar('acentos e simbolos', com((p) => {
    p.destinatario.nome = `Açaí & Pão <do> "Zé" d'Água`
    p.itens[0].descricao = '  Café\nmoído  <500g> & cia  '
  }), '100')
  conferirXml('acentos', especial.xml)
  conferir('xml  acentos: escapados', especial.xml?.includes('Açaí &amp; Pão &lt;do&gt;') && especial.xml?.includes('<xProd>Café moído &lt;500g&gt; &amp; cia</xProd>'), tag(especial.xml, 'xProd'))

  const fracao = await esperar('valores quebrados', com((p) => {
    p.itens = [{ descricao: 'A', ncm: '8471.49.00', cfop: '5.102', quantidade: 3, valorTotal: 10 }, { descricao: 'B', ncm: '84714900', quantidade: 1, valorUnitario: 1.005 }]
    p.valorTotal = 11.01
  }), '100')
  conferirXml('fracao', fracao.xml)
  conferir('xml  fracao: vUnCom com 10 casas', tag(fracao.xml, 'vUnCom') === '3.3333333333', tag(fracao.xml, 'vUnCom'))
  conferir('xml  fracao: 1.005 arredonda para 1.01 e mascaras saem', todas(fracao.xml, 'vProd')[1] === '1.01' && tag(fracao.xml, 'NCM') === '84714900' && tag(fracao.xml, 'CFOP') === '5102')

  const interestadual = await esperar('interestadual sem CFOP', com((p) => { rj(p); p.itens.forEach((i: Payload) => delete i.cfop) }), '100')
  conferir('xml  interestadual: idDest 2 e CFOP 6102', tag(interestadual.xml, 'idDest') === '2' && tag(interestadual.xml, 'CFOP') === '6102')
  await esperar('venda presencial a cliente de outra UF (idDest=1)', com((p) => { rj(p); p.idDest = '1' }), '100')
  const isento = await esperar('destinatario CNPJ com IE ISENTO', com((p) => { p.destinatario.documento = outroCnpj; p.destinatario.ie = 'Isento' }), '100')
  conferir('xml  ISENTO: indIEDest 2 sem IE', tag(isento.xml, 'indIEDest') === '2' && todas(isento.xml, 'IE').length === 1)
  const produtor = await esperar('emitente CPF, serie 920', com((p) => { p.emitente.documento = '52998224725'; p.serie = 920 }), '100')
  conferirXml('emitente CPF', produtor.xml)
  await esperar('ajuste (finNFe=3) com NCM 00', com((p) => { p.finNFe = '3'; p.itens[0].ncm = '00' }), '100')

  // ── Numeracao ──
  await esperar('numero manual', com((p) => { p.serie = 7; p.numero = numeroNovo }), '100')
  await esperar('numero manual repetido', com((p) => { p.serie = 7; p.numero = numeroNovo }), '204')
  await esperar('numero repetido com serie "007"', com((p) => { p.serie = '007'; p.numero = String(numeroNovo) }), '204')
  const simultaneas = await Promise.all(Array.from({ length: 10 }, () => post('/nfe/emitir', EXEMPLO_EMITIR_NFE)))
  conferir('10 emissoes simultaneas com numeros diferentes', new Set(simultaneas.map((r) => tag(r.xml ?? '', 'nNF'))).size === 10)

  // ── Emitente ──
  await esperar('CNPJ do emitente invalido', com((p) => (p.emitente.documento = cnpjInvalido)), '207')
  await esperar('CPF do emitente invalido', com((p) => (p.emitente.documento = '52998224726')), '401')
  await esperar('serie da NF avulsa', com((p) => (p.serie = 890)), '244')
  await esperar('CPF fora da faixa de serie', com((p) => (p.emitente.documento = '52998224725')), '495')
  await esperar('CNPJ em serie de CPF', com((p) => (p.serie = 920)), '503')
  await esperar('municipio do emitente inexistente', com((p) => (p.emitente.endereco.codMunicipio = '3548501')), '272')
  await esperar('municipio do emitente de outra UF', com((p) => (p.emitente.endereco.codMunicipio = '3304557')), '273')
  await esperar('IE do emitente ausente', com((p) => delete p.emitente.ie), '229')
  await esperar('IE do emitente com DV errado', com((p) => (p.emitente.ie = '110042490115')), '209')
  await esperar('IE do emitente ISENTO', com((p) => (p.emitente.ie = 'ISENTO')), '554')

  // ── Destinatario ──
  await esperar('CNPJ do destinatario invalido', com((p) => (p.destinatario.documento = cnpjInvalido)), '208')
  await esperar('CPF do destinatario invalido', com((p) => (p.destinatario.documento = '52998224726')), '237')
  await esperar('destinatario sem nome', com((p) => (p.destinatario.nome = ' ')), '724')
  await esperar('destinatario sem endereco', com((p) => delete p.destinatario.endereco), '726')
  await esperar('destinatario no exterior', com((p) => (p.destinatario.endereco.uf = 'EX')), '720')
  await esperar('municipio do destinatario inexistente', com((p) => (p.destinatario.endereco.codMunicipio = '3550309')), '274')
  await esperar('municipio do destinatario de outra UF', com((p) => (p.destinatario.endereco.codMunicipio = '3304557')), '275')
  await esperar('IE do destinatario invalida', com((p) => (p.destinatario.ie = '123')), '210')
  await esperar('idDest=2 na mesma UF', com((p) => (p.idDest = '2')), '772')
  await esperar('ISENTO interestadual em MG', com((p) => { p.destinatario.ie = 'ISENTO'; Object.assign(p.destinatario.endereco, { uf: 'MG', codMunicipio: '3106200' }) }), '805')

  // ── Itens e total ──
  const item = (dados: Payload) => com((p) => Object.assign(p.itens[1], dados))
  const comItem = await esperar('NCM incompleto', item({ ncm: '8471' }), '777')
  conferir('mensagem aponta o item', comItem.mensagem === 'Rejeição: Obrigatória a informação do NCM completo [nItem: 2]', comItem.mensagem)
  await esperar('NCM 00 em venda', item({ ncm: '00' }), '471')
  await esperar('CFOP inexistente', item({ cfop: '5999' }), '770')
  await esperar('CFOP que nao vale na NF-e (5353)', item({ cfop: '5353' }), '770')
  await esperar('CFOP de entrada em nota de saida', item({ cfop: '1102' }), '518')
  await esperar('CFOP de saida em nota de entrada', com((p) => (p.tpNF = '0')), '519')
  await esperar('CFOP de exterior', item({ cfop: '7102' }), '731')
  await esperar('CFOP interestadual em operacao interna', item({ cfop: '6102' }), '732')
  await esperar('CFOP interno em operacao interestadual', com(rj), '733')
  await esperar('CFOP de devolucao em nota normal', item({ cfop: '5202' }), '328')
  await esperar('valor do item difere de qtd x unitario', item({ valorUnitario: 400 }), '629')
  await esperar('total difere da soma (mais de 0,50)', com((p) => (p.valorTotal = 1501.01)), '610')
  await esperar('total dentro da tolerancia de 0,50', com((p) => (p.valorTotal = 1501)), '100')

  // ── Complementar e devolucao ──
  const chave43 = String(base.chaveAcesso).slice(0, 43)
  const ref = (finNFe: string, chave: string | undefined, extra: (p: Payload) => void = () => {}) => com((p) => {
    p.finNFe = finNFe
    p.chaveReferenciada = chave
    if (finNFe === '4') p.itens.forEach((i: Payload) => (i.cfop = '5202'))
    extra(p)
  })
  const inexistente = chaveCom(chave43.slice(0, 25) + '999999998' + chave43.slice(34))
  await esperar('complementar sem referencia', ref('2', undefined), '254')
  await esperar('devolucao sem referencia', ref('4', undefined), '321')
  await esperar('referencia com DV errado', ref('2', chave43 + ((Number(base.chaveAcesso[43]) + 1) % 10)), '547')
  await esperar('referencia com UF invalida', ref('2', chaveCom('99' + chave43.slice(2))), '522')
  await esperar('referencia com mes 13', ref('2', chaveCom(chave43.slice(0, 4) + '13' + chave43.slice(6))), '524')
  await esperar('referencia com CNPJ invalido', ref('2', chaveCom(chave43.slice(0, 6) + cnpjInvalido + chave43.slice(20))), '552')
  await esperar('referencia a CT-e', ref('2', chaveCom(chave43.slice(0, 20) + '57' + chave43.slice(22))), '679')
  await esperar('referencia com numero zero', ref('2', chaveCom(chave43.slice(0, 25) + '000000000' + chave43.slice(34))), '683')
  await esperar('complementar de outro emitente', ref('2', chaveCom(chave43.slice(0, 6) + outroCnpj + chave43.slice(20))), '269')
  await esperar('complementar de outra UF', ref('2', chaveCom('33' + chave43.slice(2))), '678')
  await esperar('referencia inexistente', ref('2', inexistente), '267')
  await esperar('chave de 10 digitos', ref('2', '1234567890'), '400')
  const complementar = await esperar('complementar', ref('2', base.chaveAcesso), '100')
  conferir('xml  complementar: refNFe', tag(complementar.xml, 'refNFe') === base.chaveAcesso)
  await esperar('complementar de complementar', ref('2', complementar.chaveAcesso), '268')
  await esperar('devolucao com CFOP de venda', ref('4', base.chaveAcesso, (p) => (p.itens[0].cfop = '5102')), '327')
  await esperar('devolucao maior que a nota original', ref('4', minimo.chaveAcesso, (p) => { delete p.itens; p.valorTotal = 5000 }), '545')
  await esperar('devolucao', ref('4', base.chaveAcesso), '100')
  await esperar('devolucao de venda (entrada, CFOP 1202)', ref('4', base.chaveAcesso, (p) => { p.tpNF = '0'; p.itens.forEach((i: Payload) => (i.cfop = '1202')) }), '100')

  // ── Payload invalido e _simular ──
  await esperar('corpo vazio', {}, '400')
  await esperar('valor negativo', com((p) => (p.valorTotal = -1)), '400')
  await esperar('serie 1000', com((p) => (p.serie = 1000)), '400')
  await esperar('numero 0', com((p) => (p.numero = 0)), '400')
  await esperar('numero com 10 digitos', com((p) => (p.numero = 1000000000)), '400')
  await esperar('emitente sem logradouro', com((p) => delete p.emitente.endereco.logradouro), '400')
  await esperar('caractere fora do Latin-1', com((p) => (p.itens[0].descricao = 'PRODUTO — “X”')), '400')
  await esperar('_simular inexistente', com((p) => (p._simular = '9999')), '400')
  await esperar('_simular 301', com((p) => (p._simular = '301')), '301')
  const sim = await esperar('_simular 220', com((p) => (p._simular = 220)), '220')
  conferir('220 com o texto oficial', String(sim.mensagem).includes('identificação igual à identificação do emitente'), sim.mensagem)
  await esperar('_simular 150', com((p) => (p._simular = '150')), '150')

  // ── Cancelamento ──
  const justificativa = 'Cancelamento de teste da NF-e & cia'
  const cancelar = (nome: string, corpo: Payload, cstat: string) => esperar(nome, corpo, cstat, '/nfe/cancelar')
  await cancelar('chave inexistente', { chaveAcesso: inexistente, justificativa }, '494')
  await cancelar('chave com DV errado', { chaveAcesso: chave43 + ((Number(base.chaveAcesso[43]) + 1) % 10), justificativa }, '236')
  await cancelar('chave de CT-e', { chaveAcesso: chaveCom(chave43.slice(0, 20) + '57' + chave43.slice(22)), justificativa }, '618')
  await cancelar('chave curta', { chaveAcesso: '123', justificativa }, '400')
  await cancelar('sem justificativa', { chaveAcesso: base.chaveAcesso }, '493')
  await cancelar('justificativa curta', { chaveAcesso: base.chaveAcesso, justificativa: 'curta' }, '493')
  await cancelar('justificativa com 256 caracteres', { chaveAcesso: base.chaveAcesso, justificativa: 'x'.repeat(256) }, '493')
  await cancelar('fora do prazo (_simular)', { chaveAcesso: base.chaveAcesso, justificativa, _simular: '501' }, '501')

  const cte = await post('/cte/emitir', { ...EXEMPLO_EMITIR_CTE, documentos: [{ tipo: 'NFE', chave: base.chaveAcesso }] })
  if (cte.cstat === '100') {
    await cancelar('NF-e com CT-e autorizado', { chaveAcesso: base.chaveAcesso, justificativa }, '690')
    await post('/cte/cancelar', { chaveAcesso: cte.chaveAcesso, justificativa })
  } else conferir('CT-e de apoio para o 690', false, `${cte.cstat ?? cte.http} ${cte.mensagem ?? cte.message}`)

  await cancelar('cancelamento', { chaveAcesso: base.chaveAcesso, justificativa }, '101')
  await cancelar('cancelar de novo', { chaveAcesso: base.chaveAcesso, justificativa }, '573')
  await esperar('complementar de nota cancelada', ref('2', base.chaveAcesso), '686')
  const evento = await (await fetch(`${BASE}/documentos/${base.chaveAcesso}/evento`)).text()
  conferir('xml  evento de cancelamento', evento.includes(`Id="ID110111${base.chaveAcesso}01"`) && tag(evento, 'cStat') === '135' && tag(evento, 'nProt') === base.protocolo && evento.includes('NF-e &amp; cia'), evento.slice(0, 200))
  if (process.env.SALVAR_EM) writeFileSync(`${process.env.SALVAR_EM}/evento.xml`, evento)

  const numerada = await esperar('nota numerada para cancelar', com((p) => { p.serie = 8; p.numero = numeroNovo }), '100')
  await cancelar('cancelamento da numerada', { chaveAcesso: numerada.chaveAcesso, justificativa }, '101')
  await esperar('reusar numero de nota cancelada', com((p) => { p.serie = 8; p.numero = numeroNovo }), '218')

  console.log(falhas ? `\n${falhas} falha(s) em ${total} verificacoes` : `\nTodas as ${total} verificacoes passaram`)
  process.exit(falhas ? 1 : 0)
}

main()
