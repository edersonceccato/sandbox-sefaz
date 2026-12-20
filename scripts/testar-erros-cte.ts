// ─────────────────────────────────────────────
// Teste de ponta a ponta das rejeicoes do CT-e (servidor precisa estar no ar).
// Para cada regra do MOC 4.00 implementada, altera o payload de exemplo
// e confere se a API devolve o cStat oficial.
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-erros-cte.ts
// ─────────────────────────────────────────────

import { EXEMPLO_EMITIR_CTE, EXEMPLO_EMITIR_NFE } from '../src/docs/exemplos'
import { calcularDvModulo11 } from '../src/shared/utils/chave-acesso'

const BASE = process.env.BASE_URL ?? 'http://localhost:3333'
type Payload = Record<string, any>

const clone = (): Payload => JSON.parse(JSON.stringify(EXEMPLO_EMITIR_CTE))
const com = (alterar: (p: Payload) => void): Payload => {
  const p = clone()
  alterar(p)
  return p
}

// Chave de CT-e (modelo 57) com DV valido, mas que nao existe na base.
const chave43 = '35' + '2612' + '11222333000181' + '57' + '001' + '000999999' + '1' + '12345678'
const CHAVE_CTE_INEXISTENTE = chave43 + calcularDvModulo11(chave43)
const CHAVE_DV_ERRADO = chave43 + ((calcularDvModulo11(chave43) + 1) % 10)

async function post(rota: string, corpo: Payload) {
  const r = await fetch(`${BASE}${rota}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  return { http: r.status, ...(await r.json()) }
}

let falhas = 0
async function esperar(nome: string, corpo: Payload, cstat: string, rota = '/cte/emitir') {
  const r = await post(rota, corpo)
  const obtido = r.http === 400 ? '400' : r.cstat
  const ok = obtido === cstat
  if (!ok) falhas++
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${cstat.padEnd(4)} ${nome}${ok ? '' : ` -> obtido ${obtido} ${r.mensagem ?? r.message ?? ''}`}`)
  return r
}

async function main() {
  const cnpjInvalido = '11222333000182'
  const cpfInvalido = '52998224726'

  // Sucesso
  const base = await esperar('payload de exemplo', clone(), '100')

  // Gerais / emitente
  await esperar('tpCTe=2 (Anulacao extinta no 4.00)', com((p) => { p.tpCTe = '2'; p.chaveReferenciada = CHAVE_CTE_INEXISTENTE }), '215')
  await esperar('serie reservada 890', com((p) => (p.serie = 890)), '670')
  await esperar('CNPJ do emitente invalido', com((p) => (p.emitente.documento = cnpjInvalido)), '207')
  await esperar('municipio do emitente inexistente', com((p) => (p.emitente.endereco.codMunicipio = '3548501')), '713')
  await esperar('municipio do emitente de outra UF', com((p) => (p.emitente.endereco.codMunicipio = '3304557')), '712')
  await esperar('IE do emitente nao informada', com((p) => delete p.emitente.ie), '229')
  await esperar('IE do emitente com DV errado', com((p) => (p.emitente.ie = '110042490115')), '209')
  await esperar('emitente ISENTO', com((p) => (p.emitente.ie = 'ISENTO')), '209')

  // Participantes
  await esperar('remetente ausente', com((p) => delete p.remetente), '469')
  await esperar('destinatario ausente', com((p) => delete p.destinatario), '470')
  await esperar('CNPJ do remetente invalido', com((p) => (p.remetente.documento = cnpjInvalido)), '415')
  await esperar('CPF do remetente invalido', com((p) => (p.remetente.documento = cpfInvalido)), '416')
  await esperar('IE do remetente invalida', com((p) => (p.remetente.ie = '110042490115')), '419')
  await esperar('municipio do remetente inexistente', com((p) => (p.remetente.endereco.codMunicipio = '3518801')), '532')
  await esperar('municipio do remetente de outra UF', com((p) => (p.remetente.endereco.codMunicipio = '5108402')), '418')
  await esperar('CPF do destinatario invalido', com((p) => (p.destinatario.documento = cpfInvalido)), '237')
  await esperar('CNPJ do destinatario invalido', com((p) => (p.destinatario.documento = cnpjInvalido)), '208')
  await esperar('IE do destinatario invalida', com((p) => (p.destinatario.ie = '123')), '210')
  await esperar('municipio do destinatario de outra UF', com((p) => (p.destinatario.endereco.codMunicipio = '3548500')), '424')
  await esperar('CNPJ do expedidor invalido', com((p) => (p.expedidor = { documento: cnpjInvalido, nome: 'EXP' })), '428')
  await esperar('CPF do recebedor invalido', com((p) => (p.recebedor = { documento: cpfInvalido, nome: 'REC' })), '437')
  await esperar('redespacho intermediario sem expedidor', com((p) => { p.tpServico = '3' }), '474')
  await esperar('redespacho intermediario sem recebedor', com((p) => { p.tpServico = '3'; p.expedidor = p.remetente }), '475')

  // Tomador
  await esperar('tomador=expedidor sem expedidor', com((p) => (p.tomador = 'expedidor')), '461')
  await esperar('tomador=recebedor sem recebedor', com((p) => (p.tomador = 'recebedor')), '462')
  await esperar('tomador outros sem grupo (estrutural)', com((p) => (p.tomador = 'outros')), '400')
  await esperar('CNPJ do tomador (toma4) invalido', com((p) => { p.tomador = 'outros'; p.tomadorOutros = { documento: cnpjInvalido, nome: 'TOMA' } }), '444')
  await esperar('IE do tomador (toma4) invalida', com((p) => { p.tomador = 'outros'; p.tomadorOutros = { documento: '11444777000161', ie: '999', nome: 'TOMA', endereco: { uf: 'SP' } } }), '448')
  await esperar('toma4 repetindo o remetente', com((p) => { p.tomador = 'outros'; p.tomadorOutros = p.remetente }), '799')
  await esperar('tomador contribuinte sem IE', com((p) => (p.indIEToma = '1')), '481')
  await esperar('tomador isento sem "ISENTO"', com((p) => (p.indIEToma = '2')), '482')
  await esperar('tomador isento em UF que nao aceita', com((p) => { p.indIEToma = '2'; p.destinatario.ie = 'ISENTO' }), '617')

  // Inicio / fim da prestacao
  await esperar('municipio de inicio inexistente', com((p) => (p.inicioPrestacao.codMunicipio = '3518801')), '541')
  await esperar('municipio de inicio de outra UF', com((p) => (p.inicioPrestacao.codMunicipio = '5108402')), '456')
  await esperar('municipio de termino inexistente', com((p) => (p.terminoPrestacao.codMunicipio = '5108403')), '542')
  await esperar('municipio de termino de outra UF', com((p) => (p.terminoPrestacao.codMunicipio = '3518800')), '414')

  // CFOP
  await esperar('CFOP de venda (nao e transporte)', com((p) => (p.cfop = '5102')), '676')
  await esperar('CFOP 6358 (nao existe)', com((p) => (p.cfop = '6358')), '676')
  await esperar('CFOP 6949 (nao e de transporte)', com((p) => (p.cfop = '6949')), '676')
  await esperar('CFOP 6351 (transporte p/ transportadora)', com((p) => (p.cfop = '6351')), '100')
  await esperar('CFOP 5353 em prestacao interestadual', com((p) => (p.cfop = '5353')), '519')
  await esperar('CFOP 7358 sem destino exterior', com((p) => (p.cfop = '7358')), '519')
  await esperar('inicio em outra UF sem 5932/6932', com((p) => (p.inicioPrestacao = { codMunicipio: '3304557', municipio: 'RIO DE JANEIRO', uf: 'RJ' })), '524')
  await esperar('inicio em outra UF com 6932', com((p) => { p.inicioPrestacao = { codMunicipio: '3304557', municipio: 'RIO DE JANEIRO', uf: 'RJ' }; p.cfop = '6932' }), '100')
  await esperar('6932 com inicio na UF do emitente', com((p) => (p.cfop = '6932')), '908')
  await esperar('CFOP fora do formato', com((p) => (p.cfop = 'ABC')), '400')

  // Valores
  await esperar('valor a receber maior que a prestacao', com((p) => (p.valorReceber = p.valorTotal + 1)), '531')
  await esperar('valor da prestacao acima do limite', com((p) => (p.valorTotal = 10_000_000)), '650')
  await esperar('ICMS diferente de BC x aliquota', com((p) => (p.icms.vICMS = 100)), '675')
  await esperar('valor da carga nao informado', com((p) => delete p.carga.valorCarga), '581')

  // Documentos
  await esperar('sem documentos transportados', com((p) => (p.documentos = [])), '693')
  await esperar('subcontratacao sem documento anterior', com((p) => (p.tpServico = '1')), '521')
  await esperar('documento anterior em servico normal', com((p) => p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE })), '747')
  await esperar('redespacho intermediario com NF-e', com((p) => { p.tpServico = '3'; p.expedidor = p.remetente; p.recebedor = p.destinatario; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }), '694')
  await esperar('chave de NF-e com DV errado', com((p) => (p.documentos = [{ tipo: 'NFE', chave: CHAVE_DV_ERRADO }])), '843')
  await esperar('NF-e duplicada', com((p) => p.documentos.push(p.documentos[0])), '527')
  await esperar('chave do CT-e anterior invalida', com((p) => { p.tpServico = '1'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_DV_ERRADO }) }), '844')
  await esperar('subcontratacao com CT-e anterior', com((p) => { p.tpServico = '1'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }), '100')

  // Modal rodoviario (ANTT)
  await esperar('RNTRC com formato invalido', com((p) => (p.rntrc = '123')), '580')
  await esperar('RNTRC nao informado', com((p) => delete p.rntrc), '580')
  await esperar('RNTRC ISENTO', com((p) => (p.rntrc = 'ISENTO')), '100')

  // Complementar / Substituto
  const chaveBase = base.chaveAcesso as string
  await esperar('complemento com chave de DV errado', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = CHAVE_DV_ERRADO }), '849')
  await esperar('complemento de CT-e inexistente', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = CHAVE_CTE_INEXISTENTE }), '267')
  await esperar('complemento com outro remetente', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = chaveBase; p.remetente.documento = '11444777000161' }), '800')
  await esperar('complemento com outro tipo de servico', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = chaveBase; p.tpServico = '1'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }), '835')
  await esperar('complemento correto', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = chaveBase }), '100')
  await esperar('substituto de CT-e inexistente', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = CHAVE_CTE_INEXISTENTE }), '568')
  await esperar('substituto com outra IE do emitente', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase; p.emitente.ie = '110042490114' }), '553')
  await esperar('substituto com outra UF de termino', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase; p.terminoPrestacao = { codMunicipio: '3304557', uf: 'RJ' }; p.destinatario.endereco.codMunicipio = '3304557'; p.destinatario.endereco.uf = 'RJ' }), '560')
  await esperar('substituto correto', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase }), '100')

  const paraCancelar = await esperar('CT-e para cancelar', clone(), '100')
  await esperar('cancelamento', { chaveAcesso: paraCancelar.chaveAcesso, justificativa: 'Cancelamento de teste das rejeicoes' }, '101', '/cte/cancelar')
  await esperar('substituto de CT-e cancelado', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = paraCancelar.chaveAcesso }), '569')

  // Documento cancelado na base do sandbox
  const nfe = await post('/nfe/emitir', EXEMPLO_EMITIR_NFE)
  await post('/nfe/cancelar', { chaveAcesso: nfe.chaveAcesso, justificativa: 'Cancelamento de teste das rejeicoes' })
  await esperar('NF-e cancelada transportada', com((p) => (p.documentos = [{ tipo: 'NFE', chave: nfe.chaveAcesso }])), '652')

  // Duplicidade
  await esperar('numero 777001 (primeiro)', com((p) => (p.numero = 777001)), '100')
  await esperar('numero 777001 de novo', com((p) => (p.numero = 777001)), '204')

  // _simular com o texto oficial
  const sim = await esperar('_simular 306 (texto oficial IBS/CBS)', com((p) => (p._simular = '306')), '306')
  if (!String(sim.mensagem).includes('CBS')) { falhas++; console.log('FALHA mensagem do 306 nao e a oficial:', sim.mensagem) }

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTodos os cenarios passaram')
  process.exit(falhas ? 1 : 0)
}

main()
