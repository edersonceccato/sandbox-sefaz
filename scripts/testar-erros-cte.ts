// ─────────────────────────────────────────────
// Teste de ponta a ponta das rejeicoes do CT-e (servidor precisa estar no ar).
// Para cada regra do MOC 4.00 implementada, altera o payload de exemplo
// e confere se a API devolve o cStat oficial.
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-erros-cte.ts
// ─────────────────────────────────────────────

import { EXEMPLO_EMITIR_CTE, EXEMPLO_EMITIR_MDFE, EXEMPLO_EMITIR_NFE } from '../src/docs/exemplos'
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
  await esperar('CFOP 6949 (consta da relacao do MOC)', com((p) => (p.cfop = '6949')), '100')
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
  await esperar('subcontratacao com CT-e anterior', com((p) => { p.tpServico = '1'; p.tomador = 'remetente'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }), '100')

  await esperar('CT-e anterior emitido por quem nao e o tomador', com((p) => { p.tpServico = '1'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }), '745')
  await esperar('CT-e anterior repetido', com((p) => { p.tpServico = '2'; p.tomador = 'remetente'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }, { tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }), '543')
  await esperar('NF-e e outros documentos no mesmo CT-e', com((p) => p.documentos.push({ tipo: 'OUTROS', numero: '1' })), '215')
  await esperar('mais de 2000 documentos', com((p) => (p.documentos = Array(2001).fill(p.documentos[0]))), '601')
  const multimodal = (alterar: (p: Payload) => void = () => {}) =>
    com((p) => { p.tpServico = '4'; p.tomador = 'expedidor'; p.expedidor = p.remetente; p.recebedor = p.destinatario; p.documentos = [{ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }]; alterar(p) })
  await esperar('vinculado a multimodal', multimodal(), '100')
  await esperar('multimodal sem o CT-e do OTM', multimodal((p) => (p.documentos = [])), '651')
  await esperar('multimodal com chave invalida', multimodal((p) => (p.documentos[0].chave = CHAVE_DV_ERRADO)), '845')

  // Modal rodoviario (ANTT)
  await esperar('RNTRC com formato invalido', com((p) => (p.rntrc = '123')), '580')
  await esperar('RNTRC nao informado', com((p) => delete p.rntrc), '580')
  await esperar('RNTRC ISENTO', com((p) => (p.rntrc = 'ISENTO')), '100')

  // Complementar / Substituto
  const contestar = (chaveAcesso: string) =>
    esperar('desacordo do tomador', { chaveAcesso, documentoTomador: clone().destinatario.documento, observacao: 'Valor cobrado acima do combinado' }, '135', '/cte/desacordo')
  const chaveBase = base.chaveAcesso as string
  await esperar('complemento com chave de DV errado', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = CHAVE_DV_ERRADO }), '849')
  await esperar('complemento de CT-e inexistente', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = CHAVE_CTE_INEXISTENTE }), '267')
  await esperar('complemento com outro remetente', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = chaveBase; p.remetente.documento = '11444777000161' }), '800')
  await esperar('complemento com outro tipo de servico', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = chaveBase; p.tpServico = '1'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }), '835')
  const baseCompl = (await esperar('CT-e para complementar', clone(), '100')).chaveAcesso as string
  const complemento = await esperar('complemento correto (sem carga, documentos e RNTRC)', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = baseCompl; delete p.carga; delete p.documentos; delete p.rntrc }), '100')
  await esperar('complemento com outra IE do emitente', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = baseCompl; p.emitente.ie = '110042490114' }), '805')
  await esperar('substituto de CT-e complementado', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = baseCompl }), '659')
  for (let i = 2; i <= 10; i++) await post('/cte/emitir', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = baseCompl }))
  await esperar('decimo primeiro complemento', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = baseCompl }), '520')
  await esperar('substituto de CT-e inexistente', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = CHAVE_CTE_INEXISTENTE }), '568')
  await esperar('substituto com outra IE do emitente', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase; p.emitente.ie = '110042490114' }), '553')
  await esperar('substituto sem desacordo', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase }), '739')
  await contestar(chaveBase)
  await esperar('substituto com outra UF de termino', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase; p.terminoPrestacao = { codMunicipio: '3304557', uf: 'RJ' }; p.destinatario.endereco.codMunicipio = '3304557'; p.destinatario.endereco.uf = 'RJ' }), '560')
  await esperar('substituto com outro tomador', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase; p.tomador = 'remetente' }), '738')
  await esperar('substituto com outros documentos', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase; p.documentos = [{ tipo: 'OUTROS', numero: '1' }] }), '734')
  // Troca de tomador (indAlteraToma)
  const trocar = (nome: string, cstat: string, alterar: (p: Payload) => void, original = chaveBase) =>
    esperar(nome, com((p) => { p.tpCTe = '3'; p.chaveReferenciada = original; p.alteraTomador = true; alterar(p) }), cstat)
  const tomador4 = (documento: string, uf: string, codMunicipio: string) => (p: Payload) => {
    p.tomador = 'outros'
    p.tomadorOutros = { documento, nome: 'OUTRO TOMADOR LTDA', endereco: { logradouro: 'RUA C', numero: '1', bairro: 'CENTRO', codMunicipio, municipio: 'MUNICIPIO', uf, cep: '01000000' } }
  }
  await trocar('troca de tomador sem trocar', '742', () => {})
  await trocar('troca para quem nao esta no CT-e', '740', tomador4('11444777000161', 'MT', '5108402'))
  await trocar('troca para tomador de outra UF', '741', tomador4('11222333000181', 'SP', '3518800'))
  const baseTroca = (await esperar('CT-e para trocar o tomador', clone(), '100')).chaveAcesso as string
  await contestar(baseTroca)
  const trocado = await trocar('troca de tomador', '100', (p) => (p.tomador = 'remetente'), baseTroca)
  if (!String(trocado.xml).includes('<indAlteraToma>1</indAlteraToma></infCteSub>')) { falhas++; console.log('FALHA XML sem indAlteraToma') }
  await esperar('substituto correto', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase }), '100')
  await esperar('CT-e substituido duas vezes', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = chaveBase }), '570')
  await esperar('complemento de CT-e substituido', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = chaveBase }), '657')

  const paraCancelar = await esperar('CT-e para cancelar', clone(), '100')
  await esperar('cancelamento', { chaveAcesso: paraCancelar.chaveAcesso, justificativa: 'Cancelamento de teste das rejeicoes' }, '101', '/cte/cancelar')
  await esperar('substituto de CT-e cancelado', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = paraCancelar.chaveAcesso }), '569')

  // Cancelamento (MOC CT-e 4.00 - Visao Geral, itens 5.1.5 e 6.2.1)
  const cancelar = (nome: string, chaveAcesso: string, cstat: string, justificativa = 'Cancelamento de teste das rejeicoes') =>
    esperar(nome, { chaveAcesso, justificativa }, cstat, '/cte/cancelar')
  await cancelar('cancelar de novo', paraCancelar.chaveAcesso, '218')
  await cancelar('cancelar CT-e inexistente', CHAVE_CTE_INEXISTENTE, '217')
  await cancelar('cancelar com chave de DV errado', CHAVE_DV_ERRADO, '236')
  await cancelar('justificativa com 14 caracteres', base.chaveAcesso, '630', 'x'.repeat(14))
  await cancelar('justificativa com 256 caracteres', base.chaveAcesso, '630', 'x'.repeat(256))
  await cancelar('CT-e com substituto', base.chaveAcesso, '576')
  await cancelar('CT-e com complementar', baseCompl, '660')
  await cancelar('cancelar o complementar', complemento.chaveAcesso, '101')
  const orig = await esperar('CT-e para substituir', clone(), '100')
  await contestar(orig.chaveAcesso)
  const substituto = await esperar('substituto', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = orig.chaveAcesso }), '100')
  await cancelar('cancelar CT-e substituto', substituto.chaveAcesso, '574')
  const evento = await (await fetch(`${BASE}/documentos/${paraCancelar.chaveAcesso}/evento`)).text()
  if (!evento.includes(`Id="ID110111${paraCancelar.chaveAcesso}001"`)) { falhas++; console.log('FALHA Id do evento de cancelamento fora do leiaute') }

  // Eventos (MOC CT-e 4.00 - Visao Geral, itens 6.4 a 6.9)
  const novo = async () => (await post('/cte/emitir', clone())).chaveAcesso as string
  const cce = (nome: string, chaveAcesso: string, cstat: string, correcao: Payload = {}) =>
    esperar(nome, { chaveAcesso, correcoes: [{ grupo: 'compl', campo: 'xObs', valor: 'Observacao corrigida', ...correcao }] }, cstat, '/cte/carta-correcao')
  const corrigido = await novo()
  const carta = await cce('carta de correcao', corrigido, '135')
  if (!String(carta.xml).includes('<infCorrecao><grupoAlterado>compl</grupoAlterado>') || carta.nSeqEvento !== 1) { falhas++; console.log('FALHA XML/sequencia da carta de correcao') }
  const segunda = await cce('segunda carta de correcao', corrigido, '135')
  if (segunda.nSeqEvento !== 2) { falhas++; console.log('FALHA segunda carta com nSeqEvento', segunda.nSeqEvento) }
  await cce('CC-e de campo proibido (vTPrest)', corrigido, '681', { grupo: 'vPrest', campo: 'vTPrest', valor: '1.00' })
  await cce('CC-e de campo proibido em outra caixa', corrigido, '681', { grupo: 'EMIT', campo: 'cnpj', valor: '1' })
  await cce('CC-e com item 100', corrigido, '522', { item: 100 })
  await cce('CC-e com valor vazio', corrigido, '630', { valor: '' })
  await cce('CC-e de CT-e cancelado', paraCancelar.chaveAcesso, '218')
  await cce('CC-e de CT-e substituido', orig.chaveAcesso, '664')
  await cce('CC-e de CT-e inexistente', CHAVE_CTE_INEXISTENTE, '217')
  await cce('CC-e com chave de DV errado', CHAVE_DV_ERRADO, '236')
  await cancelar('cancelar CT-e com carta de correcao', corrigido, '523')
  for (let i = 3; i <= 20; i++) await post('/cte/carta-correcao', { chaveAcesso: corrigido, correcoes: [{ grupo: 'compl', campo: 'xObs', valor: 'x' }] })
  await cce('21a carta de correcao', corrigido, '636')

  const nfesDoExemplo = clone().documentos.filter((d: Payload) => d.tipo === 'NFE').map((d: Payload) => d.chave)
  const entregue = await novo()
  const entregar = (nome: string, cstat: string, extra: Payload = {}, chaveAcesso = entregue) =>
    esperar(nome, { chaveAcesso, recebedor: { nome: 'FULANO DE TESTE', documento: '123456789' }, imagemBase64: 'aW1hZ2Vt', nfes: nfesDoExemplo, ...extra }, cstat, '/cte/comprovante-entrega')
  await entregar('entrega sem NF-e no servico normal', '865', { nfes: [] })
  await entregar('entrega de NF-e com chave invalida', '860', { nfes: [CHAVE_DV_ERRADO] })
  await entregar('entrega com NF-e repetida', '861', { nfes: [...nfesDoExemplo, ...nfesDoExemplo] })
  const chaveNfe43 = CHAVE_CTE_INEXISTENTE.slice(0, 20) + '55' + CHAVE_CTE_INEXISTENTE.slice(22, 43)
  await entregar('entrega de NF-e fora do CT-e', '864', { nfes: [chaveNfe43 + calcularDvModulo11(chaveNfe43)] })
  await entregar('entrega antes da emissao', '872', { dataHoraEntrega: '2020-01-01T10:00:00-03:00' })
  await entregar('hash no futuro', '873', { dataHoraHash: '2090-01-01T10:00:00-03:00' })
  await entregar('entrega com protocolo diferente', '222', { protocolo: '999999999999999' })
  await entregar('hash fora do formato', '630', { hashEntrega: 'abc' })
  await entregar('entrega sem imagem nem hash', '400', { imagemBase64: undefined })
  await entregar('entrega de CT-e complementar', '869', {}, (await post('/cte/emitir', com((p) => { p.tpCTe = '1'; p.chaveReferenciada = entregue }))).chaveAcesso)
  const redespacho = await post('/cte/emitir', com((p) => { p.tpServico = '2'; p.tomador = 'remetente'; p.documentos.push({ tipo: 'CTE', chave: CHAVE_CTE_INEXISTENTE }) }))
  await entregar('entrega com NF-e em redespacho', '871', {}, redespacho.chaveAcesso)
  const outraEntrega = await novo()
  const entrega = await entregar('comprovante de entrega', '135', { latitude: -23.5, longitude: -46.625 }, outraEntrega)
  await entregar('segundo comprovante de entrega', '870', {}, outraEntrega)
  await cancelar('cancelar CT-e entregue', outraEntrega, '862')
  const cancelarEntrega = (nome: string, cstat: string, protocoloEvento: string, chaveAcesso = outraEntrega) =>
    esperar(nome, { chaveAcesso, protocoloEvento }, cstat, '/cte/comprovante-entrega/cancelar')
  await cancelarEntrega('cancelar entrega com protocolo inexistente', '866', '999999999999999')
  await cancelarEntrega('cancelar entrega de outro CT-e', '866', entrega.protocolo, entregue)
  await cancelarEntrega('cancelar comprovante de entrega', '135', entrega.protocolo)
  await cancelarEntrega('cancelar comprovante de novo', '866', entrega.protocolo)
  await entregar('novo comprovante depois do cancelamento', '135', {}, outraEntrega)

  const tomadorExemplo = clone().destinatario.documento
  const contestado = await novo()
  const desacordo = (nome: string, cstat: string, extra: Payload = {}) =>
    esperar(nome, { chaveAcesso: contestado, documentoTomador: tomadorExemplo, observacao: 'Valor cobrado acima do combinado', ...extra }, cstat, '/cte/desacordo')
  await desacordo('desacordo por quem nao e o tomador', '755', { documentoTomador: '11222333000181' })
  await desacordo('desacordo com observacao curta', '630', { observacao: 'curta' })
  await desacordo('desacordo de CT-e substituido', '664', { chaveAcesso: orig.chaveAcesso })
  const registrado = await desacordo('desacordo', '135')
  const cancelarDesacordo = (nome: string, cstat: string, protocoloEvento: string) =>
    esperar(nome, { chaveAcesso: contestado, documentoTomador: tomadorExemplo, protocoloEvento }, cstat, '/cte/desacordo/cancelar')
  await cancelarDesacordo('cancelar desacordo com protocolo inexistente', '866', '999999999999999')
  await cancelarDesacordo('cancelar desacordo', '135', registrado.protocolo)
  await cancelarDesacordo('cancelar desacordo de novo', '866', registrado.protocolo)

  // CT-e Simplificado (NT 2024.002, item 2.3)
  const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(2, 7).replace('-', '')
  const chave = (modelo: string, numero: number, aamm = hoje) => {
    const c = `35${aamm}11222333000181${modelo}001${String(numero).padStart(9, '0')}112345678`
    return c + calcularDvModulo11(c)
  }
  const { remetente, destinatario } = clone()
  const simp = (alterar: (p: Payload) => void = () => {}): Payload => {
    const p: Payload = {
      emitente: clone().emitente,
      tomador: remetente,
      cfop: '6353',
      rntrc: '12345678',
      icms: { cst: '00', pICMS: 7 },
      carga: { valorCarga: 50000, produtoPredominante: 'ELETRONICOS', pesoKg: 1200 },
      entregas: [
        { origem: { codMunicipio: '3548500', municipio: 'SANTOS' }, destino: { codMunicipio: '5108402', municipio: 'VARZEA GRANDE' }, valor: 1000.33, componentes: [{ nome: 'FRETE PESO', valor: 1000.33 }], nfes: [chave('55', 1), chave('55', 2)] },
        { origem: { codMunicipio: '3548500', municipio: 'SANTOS' }, destino: { codMunicipio: '5103403', municipio: 'CUIABA' }, valor: 500.5, valorReceber: 400, nfes: [chave('55', 3)] },
      ],
    }
    alterar(p)
    return p
  }
  const ROTA_SIMP = '/cte/simplificado/emitir'
  const simplificado = (nome: string, cstat: string, alterar?: (p: Payload) => void) => esperar(`simplificado: ${nome}`, simp(alterar), cstat, ROTA_SIMP)
  // Troca as NF-e por CT-e anteriores (subcontratacao, com o tomador sendo o emissor deles).
  const subcontratado = (p: Payload) => {
    p.tpServico = '1'
    p.tomador = { ...remetente, documento: '11222333000181' }
    p.entregas.forEach((e: Payload, i: number) => { delete e.nfes; e.ctesAnteriores = [{ chave: chave('57', 900 + i) }] })
  }
  const anterior = (alterar: (c: Payload) => void) => (p: Payload) => { subcontratado(p); alterar(p.entregas[0].ctesAnteriores[0]) }
  const s1 = await simplificado('duas entregas', '100')
  for (const trecho of ['<cteSimpProc', '<tpCTe>5</tpCTe>', '<det nItem="2">', '<vTPrest>1500.83</vTPrest><vTRec>1400.33</vTRec><IBSCBSTot>']) {
    if (!String(s1.xml).includes(trecho)) { falhas++; console.log('FALHA XML do Simplificado sem', trecho) }
  }
  await simplificado('subcontratacao', '100', subcontratado)
  await simplificado('entrega sem NF-e', '941', (p) => delete p.entregas[1].nfes)
  await simplificado('subcontratacao sem CT-e anterior', '942', (p) => { subcontratado(p); delete p.entregas[1].ctesAnteriores })
  await simplificado('NF-e e CT-e anterior na mesma entrega', '215', (p) => (p.entregas[0].ctesAnteriores = [{ chave: chave('57', 900) }]))
  await simplificado('NF-e repetida em outra entrega', '527', (p) => (p.entregas[1].nfes = [p.entregas[0].nfes[0]]))
  await simplificado('chave de NF-e invalida', '843', (p) => (p.entregas[0].nfes = [CHAVE_DV_ERRADO]))
  await simplificado('NF-e com mais de 6 meses', '943', (p) => (p.entregas[0].nfes = [chave('55', 1, '2501')]))
  await simplificado('CT-e anterior repetido', '543', (p) => { subcontratado(p); p.entregas[1].ctesAnteriores = p.entregas[0].ctesAnteriores })
  await simplificado('CT-e anterior invalido', '844', anterior((c) => (c.chave = CHAVE_DV_ERRADO)))
  await simplificado('CT-e anterior de outro emissor', '944', (p) => { subcontratado(p); p.tomador = destinatario })
  await simplificado('CT-e anterior com mais de 6 meses', '945', anterior((c) => (c.chave = chave('57', 1, '2501'))))
  await simplificado('prestacao parcial sem NF-e', '946', anterior((c) => (c.tpPrest = '2')))
  await simplificado('prestacao total com NF-e', '947', anterior((c) => (c.nfes = [chave('55', 1)])))
  await simplificado('NF-e parcial repetida', '948', anterior((c) => { c.tpPrest = '2'; c.nfes = [chave('55', 1), chave('55', 1)] }))
  await simplificado('NF-e parcial invalida', '949', anterior((c) => { c.tpPrest = '2'; c.nfes = [CHAVE_DV_ERRADO] }))
  await simplificado('NF-e parcial com mais de 6 meses', '950', anterior((c) => { c.tpPrest = '2'; c.nfes = [chave('55', 1, '2501')] }))
  await simplificado('CT-e anterior cancelado', '750', (p) => { subcontratado(p); p.tomador = { ...remetente, documento: p.emitente.documento }; p.entregas[0].ctesAnteriores[0].chave = paraCancelar.chaveAcesso })
  await simplificado('subcontratacao com outro municipio de termino', '832', (p) => { subcontratado(p); p.tomador = { ...remetente, documento: p.emitente.documento }; p.entregas = [{ ...p.entregas[1], ctesAnteriores: [{ chave: entregue }] }] })
  await simplificado('6932 com inicio na UF do emitente', '954', (p) => (p.cfop = '6932'))
  await simplificado('entrega em outra UF', '414', (p) => (p.entregas[1].destino = { codMunicipio: '3304557', municipio: 'RIO DE JANEIRO' }))
  await simplificado('CNPJ do tomador invalido', '444', (p) => (p.tomador = { ...remetente, documento: cnpjInvalido }))
  await simplificado('valor a receber maior', '531', (p) => (p.entregas[0].valorReceber = 5000))
  await simplificado('RNTRC invalido', '580', (p) => (p.rntrc = '1'))
  await simplificado('sem entregas', '400', (p) => (p.entregas = []))
  const substituir = (chaveReferenciada: string, alterar: (p: Payload) => void = () => {}) => (p: Payload) => { p.tpCTe = '6'; p.chaveReferenciada = chaveReferenciada; alterar(p) }
  await simplificado('substituicao sem desacordo', '739', substituir(s1.chaveAcesso))
  await esperar('desacordo do Simplificado', { chaveAcesso: s1.chaveAcesso, documentoTomador: remetente.documento, observacao: 'Valor cobrado acima do combinado' }, '135', '/cte/desacordo')
  await simplificado('substituicao de CT-e inexistente', '568', substituir(CHAVE_CTE_INEXISTENTE))
  await simplificado('substituicao de CT-e comum', '955', substituir(entregue))
  await simplificado('substituicao com outras NF-e', '734', substituir(s1.chaveAcesso, (p) => p.entregas[0].nfes.pop()))
  await simplificado('substituicao com outro papel do tomador', '738', substituir(s1.chaveAcesso, (p) => (p.papelTomador = 'destinatario')))
  await simplificado('alteracao de tomador sem alterar', '742', substituir(s1.chaveAcesso, (p) => (p.alteraTomador = true)))
  const s2 = await simplificado('substituicao', '100', substituir(s1.chaveAcesso, (p) => { p.alteraTomador = true; p.tomador = destinatario }))
  await simplificado('substituido duas vezes', '570', substituir(s1.chaveAcesso))
  await cancelar('cancelar Simplificado substituido', s1.chaveAcesso, '576')
  await cancelar('cancelar a substituicao', s2.chaveAcesso, '574')
  await esperar('CT-e comum substituindo Simplificado', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = s2.chaveAcesso }), '571')
  const s3 = await simplificado('para cancelar', '100')
  await esperar('entrega do Simplificado', { chaveAcesso: s3.chaveAcesso, recebedor: { nome: 'FULANO DE TESTE', documento: '123' }, imagemBase64: 'aW1n', nfes: [chave('55', 3)] }, '135', '/cte/comprovante-entrega')
  await cancelar('cancelar Simplificado entregue', s3.chaveAcesso, '862')
  await cancelar('cancelar Simplificado', (await post(ROTA_SIMP, simp())).chaveAcesso, '101')

  // Status do servico (MOC, item 4.6)
  for (const [consulta, cstat] of [['', '107'], ['?_simular=108', '108'], ['?_simular=109&uf=MT', '109'], ['?uf=XX', '400']]) {
    const r = await fetch(`${BASE}/cte/status${consulta}`)
    const corpo = (await r.json()) as Payload
    const obtido = r.status === 200 ? corpo.cstat : String(r.status)
    if (obtido !== cstat) falhas++
    console.log(`${obtido === cstat ? 'OK   ' : 'FALHA'} ${cstat.padEnd(4)} status do servico ${consulta}`)
  }

  // CT-e em MDF-e autorizado (528), liberado ao encerrar ou cancelar o MDF-e
  for (const acao of ['encerrar', 'cancelar']) {
    const cte = await esperar(`CT-e para MDF-e (${acao})`, clone(), '100')
    const mdfe = await post('/mdfe/emitir', { ...EXEMPLO_EMITIR_MDFE, documentos: [{ ...EXEMPLO_EMITIR_MDFE.documentos[0], chave: cte.chaveAcesso }] })
    if (mdfe.cstat !== '100') { falhas++; console.log('FALHA emissao do MDF-e:', mdfe.cstat, mdfe.mensagem ?? mdfe.message) }
    await cancelar('CT-e em MDF-e autorizado', cte.chaveAcesso, '528')
    await post(`/mdfe/${acao}`, { chaveAcesso: mdfe.chaveAcesso, justificativa: 'Cancelamento de teste das rejeicoes', ufEncerramento: 'MT', municipioEncerramento: '5108402' })
    await cancelar(`CT-e apos ${acao} o MDF-e`, cte.chaveAcesso, '101')
  }

  // XML: grupos do leiaute 4.00 (conferidos contra o XSD oficial PL_CTe_400)
  const contem = async (nome: string, corpo: Payload, ...trechos: string[]) => {
    const r = await esperar(nome, corpo, '100')
    for (const trecho of trechos) if (!String(r.xml).includes(trecho)) { falhas++; console.log(`FALHA ${nome}: XML sem ${trecho}`) }
  }
  await contem('XML do exemplo', clone(), '<ide><cUF>', '<cMunEnv>', '<toma3><toma>3</toma></toma3>', '<ICMS00>', '<IBSCBS>', '<indIEToma>9<')
  await contem('XML com toma4', com((p) => { p.tomador = 'outros'; p.tomadorOutros = { ...p.remetente, documento: '11444777000161', ie: '110042490114' } }), '<toma4><toma>4</toma><CNPJ>11444777000161<', '<enderToma>', '<indIEToma>1<')
  await contem('XML do ICMS isento', com((p) => (p.icms = { cst: '40' })), '<ICMS45><CST>40</CST></ICMS45>')
  await contem('XML do Simples Nacional', com((p) => (p.icms = { cst: 'SN' })), '<ICMSSN><CST>90</CST><indSN>1</indSN></ICMSSN>', '<CRT>1</CRT>')
  await contem('XML do ICMS com BC reduzida', com((p) => (p.icms = { cst: '20', pRedBC: 20, vBC: 100, pICMS: 7 })), '<ICMS20><CST>20</CST><pRedBC>20.00</pRedBC><vBC>100.00</vBC><pICMS>7.00</pICMS><vICMS>7.00</vICMS></ICMS20>')
  await contem('XML com caracteres reservados', com((p) => (p.emitente.nome = 'A & B <"C">')), '<xNome>A &amp; B &lt;&quot;C&quot;&gt;</xNome>')
  await contestar(substituto.chaveAcesso)
  await contem('XML do substituto', com((p) => { p.tpCTe = '3'; p.chaveReferenciada = substituto.chaveAcesso }), `<infCteSub><chCte>${substituto.chaveAcesso}</chCte></infCteSub>`)
  await esperar('CST do ICMS inexistente', com((p) => (p.icms.cst = '99')), '215')
  await esperar('CST 20 sem pRedBC', com((p) => (p.icms.cst = '20')), '215')
  await esperar('UF inexistente', com((p) => (p.destinatario.endereco.uf = 'XX')), '215')
  await esperar('ICMS com diferenca de exatos 1 centavo', com((p) => (p.icms = { cst: '00', vBC: 1000, pICMS: 7, vICMS: 70.01 })), '100')
  await esperar('termino deduzido do destinatario valida o CFOP', com((p) => { delete p.terminoPrestacao; p.cfop = '5353' }), '519')
  await esperar('serie nao numerica', com((p) => (p.serie = 'ABC')), '400')
  await esperar('valor maior que o campo do leiaute', com((p) => (p.valorTotal = 1e15)), '400')

  await esperar('_simular servico paralisado', com((p) => (p._simular = '108')), '108')
  await esperar('_simular codigo que nao existe', com((p) => (p._simular = '0000')), '400')
  const juntos = await Promise.all(Array.from({ length: 10 }, () => post('/cte/emitir', clone())))
  if (new Set(juntos.map((r) => r.chaveAcesso?.slice(22, 34))).size !== 10) { falhas++; console.log('FALHA emissoes simultaneas repetiram a numeracao') }

  // Documento cancelado na base do sandbox
  const nfe = await post('/nfe/emitir', EXEMPLO_EMITIR_NFE)
  await post('/nfe/cancelar', { chaveAcesso: nfe.chaveAcesso, justificativa: 'Cancelamento de teste das rejeicoes' })
  await esperar('NF-e cancelada transportada', com((p) => (p.documentos = [{ tipo: 'NFE', chave: nfe.chaveAcesso }])), '652')

  // Duplicidade
  // Numero numa serie sorteada, para o script poder rodar varias vezes no mesmo banco.
  const serie = 100 + Math.floor(Math.random() * 700)
  const numero = 1 + Math.floor(Math.random() * 1e8)
  await esperar('numero manual (primeiro)', com((p) => { p.serie = serie; p.numero = numero }), '100')
  await esperar('mesmo numero de novo', com((p) => { p.serie = serie; p.numero = numero }), '204')
  await esperar('mesmo numero com zeros a esquerda', com((p) => { p.serie = String(serie); p.numero = `00${numero}` }), '204')

  // _simular com o texto oficial
  const sim = await esperar('_simular 306 (texto oficial IBS/CBS)', com((p) => (p._simular = '306')), '306')
  if (!String(sim.mensagem).includes('CBS')) { falhas++; console.log('FALHA mensagem do 306 nao e a oficial:', sim.mensagem) }

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTodos os cenarios passaram')
  process.exit(falhas ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
