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

import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { EXEMPLO_EMITIR_CTE, EXEMPLO_EMITIR_NFE, EXEMPLO_EMITIR_NFE_ST } from '../src/docs/exemplos'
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
    if (r.pdfBase64) writeFileSync(`${arquivo}.pdf`, Buffer.from(r.pdfBase64, 'base64'))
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

  // ── Regime normal (CRT 3): ICMS, ST, DIFAL, IPI, PIS e COFINS ──
  // Um item de R$ 1.000,00 vendido a contribuinte de SP: ICMS 18%, IPI 10%, PIS 1,65% e COFINS 7,6%.
  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10)
  const normal = (alterar: (p: Payload, impostos: Payload, item: Payload) => void = () => {}) =>
    com((p) => {
      p.emitente.crt = '3'
      Object.assign(p.destinatario, { documento: outroCnpj, ie: '110042490114' })
      p.indFinal = '0'
      p.itens = [{ descricao: 'PRODUTO TRIBUTADO', ncm: '84714900', cfop: '5102', quantidade: 10, valorUnitario: 100, impostos: {
        icms: { cst: '00', pICMS: 18 }, ipi: { cst: '50', pIPI: 10 }, pis: { cst: '01', pPIS: 1.65 }, cofins: { cst: '01', pCOFINS: 7.6 }, ibsCbs: { cst: '000', cClassTrib: '000001' },
      } }]
      p.valorTotal = 1100
      alterar(p, p.itens[0].impostos, p.itens[0])
    })
  const totalXml = (xml: string) => xml.slice(xml.indexOf('<ICMSTot>'), xml.indexOf('</ICMSTot>'))
  const conferirTotais = (nome: string, xml: string, esperados: Payload) => {
    for (const [campo, v] of Object.entries(esperados)) conferir(`xml  ${nome}: ${campo} = ${v}`, tag(totalXml(xml ?? ''), campo) === v, tag(totalXml(xml ?? ''), campo))
  }
  const naoContribuinte = (p: Payload) => { Object.assign(p.destinatario, { documento: '52998224725', ie: undefined }); p.indFinal = '1' }

  const crt3 = await esperar('CRT 3 com ICMS, IPI, PIS e COFINS', normal(), '100')
  conferirXml('CRT 3', crt3.xml)
  conferir('xml  CRT 3: tag CRT', tag(crt3.xml, 'CRT') === '3')
  conferirTotais('CRT 3', crt3.xml, { vBC: '1000.00', vICMS: '180.00', vIPI: '100.00', vPIS: '13.53', vCOFINS: '62.32', vProd: '1000.00', vNF: '1100.00' })
  const finalSp = await esperar('CRT 3 a consumidor final: IPI entra na base do ICMS', normal((p) => (p.indFinal = '1')), '100')
  conferirTotais('IPI na base', finalSp.xml, { vBC: '1100.00', vICMS: '198.00' })
  const st = await esperar('CST 10 com ST por MVA', normal((p, i, item) => { i.icms = { cst: '10', pICMS: 18, pMVAST: 40, pICMSST: 18 }; item.cest = '21.001.00'; item.cfop = '5401'; p.valorTotal = 1197.2 }), '100')
  conferirTotais('ST', st.xml, { vBCST: '1540.00', vST: '97.20', vNF: '1197.20' })
  const acessorias = await esperar('frete, seguro, desconto e outras despesas', normal((p, _i, item) => { Object.assign(item, { frete: 50, seguro: 10, desconto: 100, outrasDespesas: 40 }); p.valorTotal = 1100 }), '100')
  conferirTotais('acessorias', acessorias.xml, { vFrete: '50.00', vSeg: '10.00', vDesc: '100.00', vOutro: '40.00', vBC: '1000.00' })
  conferir('xml  frete destacado: modFrete 0', tag(acessorias.xml, 'modFrete') === '0')
  const icms = (dados: Payload, extra: (p: Payload, item: Payload) => void = () => {}) => normal((p, i, item) => { i.icms = dados; extra(p, item) })
  await esperar('CST 20 com reducao de base', icms({ cst: '20', pRedBC: 33.33, pICMS: 18 }), '100')
  for (const cst of ['40', '41', '50']) await esperar(`CST ${cst}`, icms({ cst }), '100')
  const diferido = await esperar('CST 51 com diferimento parcial', icms({ cst: '51', pICMS: 18, pDif: 50 }), '100')
  conferirTotais('diferimento', diferido.xml, { vICMS: '90.00' })
  await esperar('CST 30', icms({ cst: '30', pMVAST: 40, pICMSST: 18 }, (p, item) => { item.cest = '2100100'; p.valorTotal = 1377.2 }), '100')
  await esperar('CST 60 com ST retida', icms({ cst: '60', vBCSTRet: 1400, pST: 18, vICMSSubstituto: 180, vICMSSTRet: 72 }, (_p, item) => (item.cest = '2100100')), '100')
  await esperar('CST 70', icms({ cst: '70', pRedBC: 10, pICMS: 18, pICMSST: 18, pMVAST: 40 }, (p, item) => { item.cest = '2100100'; p.valorTotal = 1215.2 }), '100')
  await esperar('CST 90 so com ICMS', icms({ cst: '90', pICMS: 18 }), '100')
  await esperar('CRT 2 usa CST', normal((p, i) => { p.emitente.crt = '2'; delete i.ibsCbs }), '100')

  const simples = (dados: Payload, extra: (p: Payload, item: Payload) => void = () => {}) =>
    normal((p, i, item) => { p.emitente.crt = '1'; item.impostos = { icms: dados }; p.valorTotal = 1000; extra(p, item) })
  const credito = await esperar('CSOSN 101 com credito', simples({ csosn: '101', pCredSN: 2.5 }), '100')
  conferir('xml  CSOSN 101: credito de 25.00', tag(credito.xml, 'vCredICMSSN') === '25.00', tag(credito.xml, 'vCredICMSSN'))
  await esperar('CSOSN 201', simples({ csosn: '201', pCredSN: 2.5, pMVAST: 40, pICMSST: 18 }, (p, item) => { item.cest = '2100100'; p.valorTotal = 1072 }), '100')
  await esperar('CSOSN 202', simples({ csosn: '202', pMVAST: 40, pICMSST: 18 }, (p, item) => { item.cest = '2100100'; p.valorTotal = 1072 }), '100')
  await esperar('CSOSN 500', simples({ csosn: '500' }, (_p, item) => (item.cest = '2100100')), '100')
  await esperar('CSOSN 900 completo', simples({ csosn: '900', pICMS: 18, pICMSST: 18, pMVAST: 40, pCredSN: 1 }, (p, item) => { item.cest = '2100100'; p.valorTotal = 1072 }), '100')

  // DIFAL: SP -> RJ, consumidor final nao contribuinte, 12% x 20% com 2% de FCP.
  const difal = (alterar: (p: Payload, i: Payload, item: Payload) => void = () => {}) =>
    normal((p, i, item) => {
      naoContribuinte(p); rj(p); item.cfop = '6108'; delete i.ipi; p.valorTotal = 1000
      i.icms.pICMS = 12
      i.icmsUfDest = { pICMSUFDest: 20, pFCPUFDest: 2 }
      alterar(p, i, item)
    })
  const comDifal = await esperar('DIFAL interestadual', difal(), '100')
  conferirTotais('DIFAL', comDifal.xml, { vICMSUFDest: '80.00', vFCPUFDest: '20.00' })
  await esperar('DIFAL ausente', difal((_p, i) => delete i.icmsUfDest), '694')
  await esperar('DIFAL em operacao interna', normal((_p, i) => (i.icmsUfDest = { pICMSUFDest: 20 })), '695')
  await esperar('DIFAL de 4% em produto nacional', difal((_p, i) => (i.icmsUfDest.pICMSInter = 4)), '697')
  await esperar('DIFAL de 7% em SP -> RJ', difal((_p, i) => (i.icmsUfDest.pICMSInter = 7)), '698')
  await esperar('FCP do destino errado', difal((_p, i) => (i.icmsUfDest.vFCPUFDest = 1)), '793')
  await esperar('total do DIFAL errado', difal((p) => (p.totais = { vICMSUFDest: 1 })), '799')

  await esperar('CST com CRT 1', normal((p, i) => { p.emitente.crt = '1'; delete i.ibsCbs }), '590')
  await esperar('CSOSN com CRT 3', icms({ csosn: '102' }), '591')
  await esperar('CRT 3 sem impostos', normal((_p, _i, item) => delete item.impostos), '400')
  await esperar('CST 00 sem aliquota', icms({ cst: '00' }), '400')
  await esperar('vICMS diferente de BC x aliquota', icms({ cst: '00', pICMS: 18, vICMS: 100 }), '528')
  await esperar('vICMSOp errado no CST 51', icms({ cst: '51', pICMS: 18, vICMSOp: 1 }), '351')
  await esperar('vICMSDif errado no CST 51', icms({ cst: '51', pICMS: 18, pDif: 50, vICMSDif: 1 }), '352')
  await esperar('vICMS errado no CST 51', icms({ cst: '51', pICMS: 18, pDif: 50, vICMS: 1 }), '353')
  await esperar('CST 50 a nao contribuinte', icms({ cst: '50' }, naoContribuinte), '508')
  await esperar('CST 51 a contribuinte isento de IE', icms({ cst: '51' }, (p) => { rj(p); p.idDest = '1'; p.destinatario.ie = 'ISENTO' }), '529')
  await esperar('CSOSN 101 a nao contribuinte', simples({ csosn: '101', pCredSN: 1 }, naoContribuinte), '600')
  await esperar('nao contribuinte sem consumidor final', normal((p) => { naoContribuinte(p); p.indFinal = '0' }), '696')
  await esperar('importado com mais de 4% interestadual', normal((p, _i, item) => { rj(p); p.destinatario.ie = undefined; naoContribuinte(p); item.cfop = '6108'; item.origem = '1' }), '663')
  await esperar('18% interestadual', difal((_p, i) => (i.icms.pICMS = 18)), '693')
  await esperar('ST sem CEST', icms({ cst: '10', pICMS: 18, pMVAST: 40, pICMSST: 18 }), '806')
  await esperar('modBCST 4 sem MVA', icms({ cst: '10', pICMS: 18, modBCST: '4', pICMSST: 18 }, (_p, item) => (item.cest = '2100100')), '932')
  await esperar('MVA sem modBCST 4', icms({ cst: '10', pICMS: 18, modBCST: '6', pMVAST: 40, pICMSST: 18 }, (_p, item) => (item.cest = '2100100')), '933')
  await esperar('enquadramento de IPI inexistente', normal((_p, i) => (i.ipi.cEnq = '200')), '387')
  await esperar('enquadramento de IPI de outro CST', normal((_p, i) => (i.ipi = { cst: '52', cEnq: '101' })), '388')
  // De 2027 em diante PIS e COFINS deixam de ser obrigatorios na nota.
  await esperar('sem PIS', normal((_p, i) => delete i.pis), hoje < '2027' ? '745' : '100')
  await esperar('sem COFINS', normal((_p, i) => delete i.cofins), hoje < '2027' ? '748' : '100')
  await esperar('desconto maior que o produto', normal((_p, _i, item) => (item.desconto = 1001)), '483')
  await esperar('total sem somar o IPI', normal((p) => (p.valorTotal = 1000)), '610')
  for (const [campo, cstat] of Object.entries({ vBC: '531', vICMS: '532', vBCST: '533', vST: '534', vProd: '564', vFrete: '535', vSeg: '536', vDesc: '537', vIPI: '538', vPIS: '602', vCOFINS: '603', vOutro: '604', vFCPUFDest: '798' }))
    await esperar(`total ${campo} diferente da soma`, normal((p) => (p.totais = { [campo]: 1 })), cstat)
  await esperar('totais informados certos', normal((p) => (p.totais = { vBC: 1000, vICMS: 180, vIPI: 100 })), '100')

  // ── IBS/CBS (NT 2025.002): base de 744,15 = 1000 - ICMS - PIS - COFINS ──
  const [pUf, pMun, pCbs, vUf, vMun, vCbs] = hoje < '2027' ? ['0.1000', '0.0000', '0.9000', '0.74', '0.00', '6.70'] : ['0.0500', '0.0500', '10.4000', '0.37', '0.37', '77.39']
  const ibs = (dados: Payload, extra: (p: Payload) => void = () => {}) => normal((p, i) => { Object.assign(i.ibsCbs, dados); extra(p) })
  const grupo = (xml: string) => xml.slice(xml.indexOf('<IBSCBS>'), xml.indexOf('</IBSCBS>'))
  conferir('xml  IBS/CBS: aliquotas da data de emissao', [pUf, pMun, pCbs].join() === ['pIBSUF', 'pIBSMun', 'pCBS'].map((c) => tag(grupo(crt3.xml), c)).join(), grupo(crt3.xml))
  conferir('xml  IBS/CBS: base sem ICMS, PIS, COFINS e IPI', tag(grupo(crt3.xml), 'vBC') === '744.15', tag(grupo(crt3.xml), 'vBC'))
  conferir('xml  IBS/CBS: valores', [vUf, vMun, vCbs].join() === ['vIBSUF', 'vIBSMun', 'vCBS'].map((c) => tag(grupo(crt3.xml), c)).join(), grupo(crt3.xml))
  const totalIbs = crt3.xml.slice(crt3.xml.indexOf('<IBSCBSTot>'), crt3.xml.indexOf('</total>'))
  conferir('xml  IBS/CBS: totais', tag(totalIbs, 'vBCIBSCBS') === '744.15' && tag(totalIbs, 'vIBSUF') === vUf && tag(totalIbs, 'vCBS') === vCbs, totalIbs)
  // vNFTot so existe a partir da cobranca (01/03/2027).
  conferir('xml  IBS/CBS: vNFTot', tag(totalIbs, 'vNFTot') === (hoje < '2027-03-01' ? undefined : '1178.13'), tag(totalIbs, 'vNFTot'))
  const reduzida = await esperar('CST 200 com reducao de 60%', ibs({ cst: '200', cClassTrib: '200032' }), '100')
  conferir('xml  CST 200: gRed com aliquota efetiva', tag(grupo(reduzida.xml), 'pRedAliq') === '60.0000' && tag(grupo(reduzida.xml), 'pAliqEfet') === (Number(pUf) * 0.4).toFixed(4), grupo(reduzida.xml))
  const imune = await esperar('CST 410 sem o grupo de valores', ibs({ cst: '410', cClassTrib: '410004' }), '100')
  conferir('xml  CST 410: sem gIBSCBS', !imune.xml?.includes('<gIBSCBS>'))
  const semGrupo = (alterar: (p: Payload) => void = () => {}) => normal((p, i) => { delete i.ibsCbs; alterar(p) })
  await esperar('CRT 3 sem o grupo IBS/CBS', semGrupo(), '1115')
  await esperar('nota de ajuste sem o grupo', semGrupo((p) => (p.finNFe = '3')), '100')
  await esperar('nota de ajuste com o grupo', normal((p) => (p.finNFe = '3')), '1307')
  await esperar('devolucao sem o grupo, de nota de 2026 em diante', semGrupo((p) => { p.finNFe = '4'; p.itens[0].cfop = '5202'; p.chaveReferenciada = crt3.chaveAcesso }), hoje < '2027' ? '100' : '1115')
  await esperar('CST do IBS/CBS inexistente', ibs({ cst: '999' }), '1020')
  await esperar('cClassTrib inexistente', ibs({ cClassTrib: '000999' }), '1023')
  await esperar('cClassTrib de outro CST', ibs({ cClassTrib: '200032' }), '1024')
  await esperar('cClassTrib que nao vale para a NF-e', ibs({ cClassTrib: '000002' }), '1025')
  await esperar('CST que o sandbox nao simula', ibs({ cst: '510', cClassTrib: '510001' }), '400')
  await esperar('grupo IBS/CBS no Simples', simples({ csosn: '102' }, (_p, item) => (item.impostos.ibsCbs = { cst: '000', cClassTrib: '000001' })), '400')
  await esperar('aliquotas de 2027', ibs({ pIBSUF: 0.05, pIBSMun: 0.05, pCBS: 10.4 }), '100')
  await esperar('aliquotas de 2026', ibs({ pIBSUF: 0.1, pIBSMun: 0, pCBS: 0.9 }), hoje < '2027-03-01' ? '100' : '1026')
  await esperar('aliquota do IBS UF', ibs({ pIBSUF: 1 }), '1026')
  await esperar('aliquota do IBS municipal', ibs({ pIBSMun: 1 }), '1036')
  await esperar('aliquota da CBS', ibs({ pCBS: 8.8 }), '1037')
  await esperar('valor do IBS UF', ibs({ vIBSUF: 9 }), '1041')
  await esperar('valor do IBS municipal', ibs({ vIBSMun: 9 }), '1052')
  await esperar('valor do IBS do item', ibs({ vIBS: 9 }), '1150')
  await esperar('valor da CBS', ibs({ vCBS: 999 }), '1069')
  for (const [campo, cstat] of Object.entries({ vIBSUF: '1080', vIBSMun: '1084', vIBS: '1085', vCBS: '1091' }))
    await esperar(`total ${campo} diferente da soma`, normal((p) => (p.totais = { [campo]: 999 })), cstat)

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

  // ── Eventos ──
  const alvo = (await esperar('nota para os eventos', EXEMPLO_EMITIR_NFE, '100')).chaveAcesso as string
  const chaveNfce = chaveCom(chave43.slice(0, 20) + '65' + chave43.slice(22))
  const carta = (nome: string, corpo: Payload, cstat: string) => esperar(nome, { chaveAcesso: alvo, correcao: 'Endereço de entrega: RUA C, 30 & fundos', ...corpo }, cstat, '/nfe/carta-correcao')
  const cce = await carta('evento carta de correcao', {}, '135')
  conferir('xml  carta: Id, autor, orgao e texto', cce.xml?.includes(`Id="ID110110${alvo}01"`) && tag(cce.xml, 'cOrgao') === '35' && tag(cce.xml, 'xCorrecao')?.endsWith('30 &amp; fundos'), cce.xml?.slice(0, 300))
  await carta('carta com 14 caracteres', { correcao: 'x'.repeat(14) }, '493')
  await carta('carta com 1001 caracteres', { correcao: 'x'.repeat(1001) }, '493')
  await carta('carta de NFC-e', { chaveAcesso: chaveNfce }, '784')
  await carta('carta de nota inexistente', { chaveAcesso: inexistente }, '494')
  for (let n = 2; n < 20; n++) await post('/nfe/carta-correcao', { chaveAcesso: alvo, correcao: `Correcao numero ${n} da nota` })
  const vigesima = await carta('evento vigesima carta', {}, '135')
  conferir('xml  carta: nSeqEvento 20', vigesima.nSeqEvento === 20 && vigesima.xml?.includes(`${alvo}20"`), vigesima.nSeqEvento)
  await carta('carta numero 21', {}, '594')

  const entregar = (nome: string, corpo: Payload, cstat: string) =>
    esperar(nome, { chaveAcesso: alvo, recebedor: { nome: 'MARIA EXEMPLO', documento: '123456789' }, imagemBase64: 'aW1hZ2Vt', latitude: -23.55052, longitude: -46.633308, ...corpo }, cstat, '/nfe/comprovante-entrega')
  const ontem = new Date(Date.now() - 86400000).toISOString()
  const amanha = new Date(Date.now() + 86400000).toISOString()
  await entregar('entrega no futuro', { dataHoraEntrega: amanha }, '821')
  await entregar('hash no futuro', { dataHoraHash: amanha }, '822')
  await entregar('entrega antes da emissao', { dataHoraEntrega: ontem }, '823')
  await entregar('hash antes da emissao', { dataHoraHash: ontem }, '824')
  await entregar('entrega de NFC-e', { chaveAcesso: chaveNfce }, '450')
  await entregar('recebedor sem documento', { recebedor: { nome: 'MARIA', documento: '1' } }, '493')
  await entregar('hash fora do formato', { imagemBase64: undefined, hashComprovante: 'abc' }, '493')
  await entregar('sem imagem nem hash', { imagemBase64: undefined }, '400')
  const cancelarEntrega = (nome: string, protocoloEvento: string, cstat: string) => esperar(nome, { chaveAcesso: alvo, protocoloEvento }, cstat, '/nfe/comprovante-entrega/cancelar')
  await cancelarEntrega('cancelar entrega que nao existe', '135260000000000', '459')
  const entrega = await entregar('evento comprovante de entrega', {}, '135')
  const hashEsperado = createHash('sha1').update(`${alvo}aW1hZ2Vt`).digest('base64')
  conferir('xml  entrega: orgao 91 e hash', tag(entrega.xml ?? '', 'cOrgao') === '91' && tag(entrega.xml ?? '', 'hashComprovante') === hashEsperado, entrega.xml?.slice(0, 300))
  await entregar('segundo comprovante', {}, '825')
  await esperar('cancelar NF-e ja entregue', { chaveAcesso: alvo, justificativa: 'Cancelamento de teste' }, '826', '/nfe/cancelar')
  await cancelarEntrega('protocolo de outro evento', '135260000000000', '460')
  await cancelarEntrega('evento cancelamento da entrega', entrega.protocolo, '135')
  await cancelarEntrega('cancelar a entrega de novo', entrega.protocolo, '573')
  await entregar('evento novo comprovante depois do cancelamento', {}, '135').then((r) => cancelarEntrega('evento cancelar o segundo', r.protocolo, '135'))
  await esperar('cancelar a nota depois dos eventos', { chaveAcesso: alvo, justificativa: 'Cancelamento de teste' }, '101', '/nfe/cancelar')
  await carta('carta de nota cancelada', {}, '580')
  await entregar('entrega de nota cancelada', {}, '580')
  const eventos = await (await fetch(`${BASE}/documentos/${alvo}/eventos`)).json()
  conferir('consulta dos eventos da nota', JSON.stringify(eventos).match(/"tpEvento":"110110"/g)?.length === 20, JSON.stringify(eventos).slice(0, 200))

  // ── Manifestacao do destinatario ──
  const paraCnpj = async () => (await post('/nfe/emitir', { ...EXEMPLO_EMITIR_NFE_ST })).chaveAcesso as string
  const recebida = await paraCnpj()
  const manifestar = (nome: string, tipo: string, cstat: string, corpo: Payload = {}) =>
    esperar(nome, { chaveAcesso: recebida, documentoDestinatario: '11444777000161', tipo, ...corpo }, cstat, '/nfe/manifestacao')
  const cancelarRecebida = (nome: string, chaveAcesso: string, cstat: string) => esperar(nome, { chaveAcesso, justificativa: 'Cancelamento depois da manifestacao' }, cstat, '/nfe/cancelar')
  await manifestar('manifestacao com CNPJ invalido', 'ciencia', '489', { documentoDestinatario: '11444777000162' })
  await manifestar('manifestacao com CPF invalido', 'ciencia', '490', { documentoDestinatario: '52998224726' })
  await manifestar('manifestacao de quem nao recebeu', 'ciencia', '575', { documentoDestinatario: '11222333000181' })
  await manifestar('tipo inexistente', 'talvez', '400')
  await manifestar('manifestacao de NFC-e', 'ciencia', '450', { chaveAcesso: chaveCom(recebida.slice(0, 20) + '65' + recebida.slice(22, 43)) })
  await manifestar('manifestacao de nota inexistente', 'ciencia', '494', { chaveAcesso: inexistente })
  const ciencia = await manifestar('evento ciencia da operacao', 'ciencia', '135', { documentoDestinatario: '11444777000242' })
  conferir('xml  ciencia: autor e cOrgao', ciencia.xml.includes('<cOrgao>91</cOrgao>') && ciencia.xml.includes('<CNPJ>11444777000242</CNPJ>') && ciencia.tpEvento === '210210', ciencia.xml)
  await manifestar('segunda ciencia', 'ciencia', '573')
  await manifestar('nao realizada sem justificativa', 'naoRealizada', '595')
  await manifestar('nao realizada com justificativa curta', 'naoRealizada', '493', { justificativa: 'curta' })
  await manifestar('confirmacao com justificativa', 'confirmacao', '493', { justificativa: 'Confirmacao nao tem justificativa' })
  await manifestar('evento confirmacao da operacao', 'confirmacao', '135')
  await manifestar('ciencia depois da confirmacao', 'ciencia', '573')
  await cancelarRecebida('cancelar NF-e confirmada', recebida, '221')
  await manifestar('evento operacao nao realizada', 'naoRealizada', '135', { justificativa: 'Mercadoria recusada no recebimento' })
  await manifestar('segunda confirmacao', 'confirmacao', '135')
  await manifestar('terceira confirmacao', 'confirmacao', '594')
  await cancelarRecebida('cancelar NF-e confirmada de novo', recebida, '221')
  await manifestar('evento desconhecimento da operacao', 'desconhecimento', '135')
  await cancelarRecebida('cancelar NF-e desconhecida', recebida, '101')
  await manifestar('desconhecimento de nota cancelada', 'desconhecimento', '651')
  await manifestar('confirmacao de nota cancelada', 'confirmacao', '594')
  const direta = await paraCnpj()
  await manifestar('confirmacao sem ciencia', 'confirmacao', '135', { chaveAcesso: direta })
  await manifestar('ciencia depois da conclusiva', 'ciencia', '655', { chaveAcesso: direta })
  const semManifestar = await paraCnpj()
  await cancelarRecebida('cancelar NF-e sem manifestacao', semManifestar, '101')
  await manifestar('ciencia de nota cancelada', 'ciencia', '650', { chaveAcesso: semManifestar })
  await manifestar('fora do prazo (_simular)', 'ciencia', '596', { _simular: '596' })

  // ── Inutilizacao de numeracao ──
  const inicio = Number(String(Date.now()).slice(-7)) * 10 + 1
  const SERIE_INUT = 7
  const inutilizar = (nome: string, corpo: Payload, cstat: string) =>
    esperar(nome, { cnpj: EXEMPLO_EMITIR_NFE.emitente.documento, uf: 'SP', serie: SERIE_INUT, numeroInicial: inicio + 1, numeroFinal: inicio + 5, justificativa: 'Falha no sistema pulou a sequencia', ...corpo }, cstat, '/nfe/inutilizar')
  const naSerie = (numero?: number) => com((p) => { p.serie = SERIE_INUT; if (numero) p.numero = numero })
  await esperar('nota antes da faixa', naSerie(inicio), '100')
  await inutilizar('CNPJ invalido', { cnpj: '11222333000182' }, '207')
  await inutilizar('justificativa curta', { justificativa: 'curta' }, '215')
  await inutilizar('serie de pessoa fisica', { serie: 920 }, '266')
  await inutilizar('ano futuro', { ano: 99 }, '453')
  await inutilizar('ano 2005', { ano: 5 }, '454')
  await inutilizar('faixa invertida', { numeroInicial: inicio + 5, numeroFinal: inicio + 1 }, '224')
  await inutilizar('10.001 numeros', { numeroFinal: inicio + 10001 }, '201')
  await inutilizar('numero ja emitido na faixa', { numeroInicial: inicio }, '241')
  await inutilizar('UF inexistente', { uf: 'ZZ' }, '400')
  await inutilizar('_simular 563', { _simular: '563' }, '563')
  const inutilizada = await inutilizar('inutilizacao', {}, '102')
  const nove = (n: number) => String(n).padStart(9, '0')
  conferir('xml  ProcInutNFe', new RegExp(`Id="ID35\\d{2}1122233300018155007${nove(inicio + 1)}${nove(inicio + 5)}"`).test(inutilizada.xml) && tag(inutilizada.xml, 'nProt') === inutilizada.protocolo, inutilizada.xml)
  await inutilizar('mesma faixa de novo', {}, '563')
  await inutilizar('faixa que cruza com outra', { numeroInicial: inicio + 5, numeroFinal: inicio + 9 }, '256')
  await esperar('numero inutilizado', naSerie(inicio + 3), '206')
  const pulou = await esperar('numeracao automatica pula a faixa', naSerie(), '100')
  conferir('xml  nNF depois da faixa', tag(pulou.xml, 'nNF') === String(inicio + 6), tag(pulou.xml, 'nNF'))
  await inutilizar('10.000 numeros', { numeroInicial: inicio + 7, numeroFinal: inicio + 10006 }, '102')

  // ── Status do servico ──
  const status = async (consulta: string) => (await fetch(`${BASE}/nfe/status${consulta}`)).json() as Promise<Payload>
  const emOperacao = await status('')
  conferir('107  status do servico', emOperacao.cstat === '107' && emOperacao.sucesso && tag(emOperacao.xml, 'cUF') === '35', JSON.stringify(emOperacao))
  if (process.env.SALVAR_EM) writeFileSync(`${process.env.SALVAR_EM}/status.xml`, emOperacao.xml)
  const parado = await status('?uf=mg&_simular=109')
  conferir('109  servico paralisado em MG', parado.cstat === '109' && !parado.sucesso && parado.cUF === '31', JSON.stringify(parado))
  conferir('400  status de UF inexistente', (await fetch(`${BASE}/nfe/status?uf=ZZ`)).status === 400)
  conferir('400  status com codigo de outra operacao', (await fetch(`${BASE}/nfe/status?_simular=100`)).status === 400)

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
