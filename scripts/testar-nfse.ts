// ─────────────────────────────────────────────
// Teste de ponta a ponta da NFS-e Nacional (servidor precisa estar no ar).
// Emite, rejeita com os codigos oficiais (Anexos I e II do Sistema Nacional
// NFS-e), confere XML, chave, calculos e numeracao, e cancela.
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-nfse.ts
//
// Com SALVAR_EM=/pasta, grava os XML e PDF gerados (para validar no XSD oficial).
// ─────────────────────────────────────────────

import { writeFileSync } from 'node:fs'
import { EXEMPLO_EMITIR_NFSE, EXEMPLO_EMITIR_NFE } from '../src/docs/exemplos'
import { calcularDvModulo11 } from '../src/shared/utils/chave-acesso'

const BASE = process.env.BASE_URL ?? 'http://localhost:3333'
type Payload = Record<string, any>

const clone = (): Payload => JSON.parse(JSON.stringify(EXEMPLO_EMITIR_NFSE))
const com = (alterar: (p: Payload) => void): Payload => {
  const p = clone()
  alterar(p)
  return p
}
// Prestador nao optante, para as regras que nao valem para o Simples.
const naoOptante = (alterar: (p: Payload) => void = () => {}): Payload =>
  com((p) => { p.prestador.optanteSimples = false; alterar(p) })

let falhas = 0
let total = 0
function conferir(nome: string, ok: boolean, detalhe: unknown = '') {
  total++
  if (!ok) falhas++
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${nome}${ok ? '' : ` -> ${detalhe}`}`)
}

async function post(rota: string, corpo: unknown): Promise<Payload> {
  const r = await fetch(`${BASE}${rota}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  return { http: r.status, ...((await r.json()) as object) }
}

async function esperar(nome: string, corpo: Payload, cstat: string, rota = '/nfse/emitir'): Promise<Payload> {
  const r = await post(rota, corpo)
  const obtido = r.http === 200 ? r.cstat : String(r.http)
  const sucessoCoerente = r.http !== 200 || r.sucesso === cstat.startsWith('A')
  conferir(`${cstat.padEnd(5)} ${nome}`, obtido === cstat && sucessoCoerente, `obtido ${obtido} ${r.mensagem ?? r.message ?? ''}`)
  if (r.xml && process.env.SALVAR_EM) {
    const arquivo = `${process.env.SALVAR_EM}/${String(total).padStart(3, '0')}`
    writeFileSync(`${arquivo}.xml`, r.xml)
    writeFileSync(`${arquivo}.pdf`, Buffer.from(r.pdfBase64, 'base64'))
  }
  return r
}

const tag = (xml: string, nome: string) => xml?.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1]
function conferirXml(nome: string, r: Payload, esperado: Record<string, string | undefined>) {
  const erros = Object.entries(esperado).filter(([t, v]) => tag(r.xml, t) !== v).map(([t, v]) => `${t}=${tag(r.xml, t)} (esperado ${v})`)
  conferir(`      ${nome}`, erros.length === 0, erros.join(', '))
}

async function main() {
  const cnpjInvalido = '11222333000182'
  const cpfInvalido = '52998224726'
  const amanha = new Date(Date.now() + 24 * 3600_000).toISOString().slice(0, 10)

  // ── Emissao ──
  const base = await esperar('payload de exemplo (ME/EPP)', clone(), 'A000')
  conferirXml('XML do exemplo', base, { cStat: '100', opSimpNac: '3', regApTribSN: '1', tpRetISSQN: '1', xLocEmi: 'Itajaí', cLocIncid: '4208203', vBC: '4853.65', vISSQN: '97.07', vTotalRet: '0.00', vLiq: '4853.65' })

  const chave = String(base.chaveAcesso)
  conferir('      chave: 50 posicoes com DV modulo 11', /^\d{50}$/.test(chave) && calcularDvModulo11(chave.slice(0, 49)) === Number(chave[49]), chave)
  conferir('      chave: municipio, ambiente, inscricao, numero e serie', chave.startsWith('42082032' + '2' + '11222333000181' + String(base.dados?.nNFSe).padStart(13, '0')) && chave.slice(40, 45) === '01001', chave)
  conferir('      Id da DPS', base.xml?.includes(`Id="DPS4208203211222333000181${'01001'}${String(base.dados?.nDPS).padStart(15, '0')}"`), base.xml?.match(/Id="DPS[^"]*"/)?.[0])

  await esperar('payload minimo', { prestador: { documento: '11222333000181', nome: 'P' }, tomador: { documento: '52998224725', nome: 'T' }, municipio: 'Itajai', codMunicipio: '4208203', servico: { codTribNacional: '010101', descricao: 'x' }, valores: { valorServico: 0.01 } }, 'A000')
  const semTomador = await esperar('sem tomador', com((p) => delete p.tomador), 'A000')
  conferir('      XML sem o grupo toma', !semTomador.xml?.includes('<toma>'))
  await esperar('tomador CNPJ, com mascara', com((p) => (p.tomador.documento = '11.444.777/0001-61')), 'A000')
  await esperar('tomador sem endereco', com((p) => delete p.tomador.endereco), 'A000')
  const pf = await esperar('prestador pessoa fisica', naoOptante((p) => (p.prestador.documento = '11144477735')), 'A000')
  conferir('      chave e DPS com tipo de inscricao 1 (CPF)', pf.chaveAcesso?.slice(8, 23) === '100011144477735' && pf.xml?.includes('Id="DPS4208203100011144477735'), pf.chaveAcesso)

  const retido = await esperar('ISSQN retido', naoOptante((p) => { p.valores = { valorServico: 1000, aliquota: 5, issRetido: true } }), 'A000')
  conferirXml('retencao no XML e no liquido', retido, { opSimpNac: '1', regApTribSN: undefined, tpRetISSQN: '2', pAliq: undefined, vISSQN: '50.00', vTotalRet: '50.00', vLiq: '950.00' })
  const retidoSn = await esperar('ISSQN retido de ME/EPP', com((p) => (p.valores.issRetido = true)), 'A000')
  conferirXml('aliquota obrigatoria na DPS', retidoSn, { tpRetISSQN: '2', pAliq: '2.00' })
  const descontos = await esperar('descontos e deducoes', naoOptante((p) => { p.servico.codTribNacional = '170101'; p.valores = { valorServico: 1000, aliquota: 5, issRetido: true, descontoIncondicionado: 100, descontoCondicionado: 50, deducoes: 200 } }), 'A000')
  conferirXml('base e liquido fecham', descontos, { vDescIncond: '100.00', vDescCond: '50.00', vAjusteBCISSQN: '200.00', vBC: '700.00', vISSQN: '35.00', vTotalRet: '35.00', vLiq: '815.00' })
  const centavos = await esperar('arredondamento 100,50 x 1%', naoOptante((p) => { p.valores = { valorServico: 100.5, aliquota: 1 } }), 'A000')
  conferirXml('1,005 arredonda para 1,01', centavos, { vISSQN: '1.01' })
  await esperar('valor maximo da coluna', naoOptante((p) => { p.valores = { valorServico: 9999999999999.99, aliquota: 5 } }), 'A000')

  const mei = await esperar('MEI', com((p) => { p.prestador.opSimpNac = '2'; p.valores = { valorServico: 100 } }), 'A000')
  conferirXml('MEI: cStat 107 e so vLiq', mei, { cStat: '107', opSimpNac: '2', regApTribSN: undefined, indTotTrib: '0', vBC: undefined, vISSQN: undefined, vLiq: '100.00' })

  const outroLocal = await esperar('ISSQN devido no local da prestacao', com((p) => (p.servico.codMunPrestacao = '3550308')), 'A000')
  conferirXml('incidencia no municipio da prestacao (16.02.01)', outroLocal, { cLocPrestacao: '3550308', xLocPrestacao: 'São Paulo', cLocIncid: '3550308', xLocIncid: 'São Paulo', xLocEmi: 'Itajaí' })
  const noPrestador = await esperar('ISSQN devido no prestador', com((p) => { p.servico.codTribNacional = '010101'; p.servico.codMunPrestacao = '3550308' }), 'A000')
  conferirXml('incidencia no municipio do prestador (01.01.01)', noPrestador, { cLocIncid: '4208203', xLocPrestacao: 'São Paulo', xTribNac: 'Análise e desenvolvimento de sistemas.' })
  const noTomador = await esperar('ISSQN devido no tomador', com((p) => (p.servico.codTribNacional = '17.05.01')), 'A000')
  conferirXml('incidencia no municipio do tomador (17.05.01)', noTomador, { cLocIncid: '3518800', xLocIncid: 'Guarulhos' })
  await esperar('aguas maritimas', com((p) => (p.servico.codMunPrestacao = '0000000')), 'A000')

  const obra = await esperar('servico com obra', com((p) => { p.servico.codTribNacional = '070201'; p.servico.obra = { codigo: '123456789012' } }), 'A000')
  conferirXml('grupo obra', obra, { cObra: '123456789012' })
  const evento = await esperar('servico com atividade/evento', com((p) => { p.servico.codTribNacional = '120101'; p.servico.evento = { nome: 'Feira', dataInicio: '2026-01-10', dataFim: '2026-01-12', identificacao: 'EVT1' } }), 'A000')
  conferirXml('grupo atvEvento', evento, { dtIni: '2026-01-10', idAtvEvt: 'EVT1' })

  const especiais = await esperar('acentos e caracteres reservados', com((p) => { p.servico.descricao = `Ação & <b>"teste"</b> 'ç' – fim\nlinha 2`; p.tomador.nome = 'Irmãos & Cia <Ltda>' }), 'A000')
  conferir('      caracteres reservados escapados', especiais.xml?.includes('Ação &amp; &lt;b&gt;&quot;teste&quot;&lt;/b&gt;') && especiais.xml?.includes('Irmãos &amp; Cia &lt;Ltda&gt;'))
  await esperar('descricao de 2000 caracteres', com((p) => (p.servico.descricao = 'Transporte de carga '.repeat(100).trim())), 'A000')

  // ── Numeracao ──
  const lote = await Promise.all(Array.from({ length: 10 }, () => post('/nfse/emitir', clone())))
  const numeros = lote.map((r) => Number(r.dados?.nNFSe)).sort((a, b) => a - b)
  conferir('10 emissoes simultaneas com numeros seguidos e unicos', new Set(lote.map((r) => r.chaveAcesso)).size === 10 && numeros[9] - numeros[0] === 9, numeros)

  // ── Rejeicoes: DPS e prestador ──
  await esperar('serie fora da faixa de aplicativo proprio', com((p) => (p.serieDps = '70000')), 'E0010')
  await esperar('competencia futura', com((p) => (p.competencia = amanha.slice(0, 4) + '-12-31' > amanha ? amanha.slice(0, 4) + '-12-31' : `${Number(amanha.slice(0, 4)) + 1}-12-31`)), 'E0015')
  await esperar('municipio emissor inexistente', com((p) => (p.codMunicipio = '9999999')), 'E0037')
  await esperar('CNPJ do prestador invalido', com((p) => (p.prestador.documento = cnpjInvalido)), 'E0080')
  await esperar('CPF do prestador invalido', com((p) => (p.prestador.documento = cpfInvalido)), 'E0096')
  await esperar('ME/EPP de outro municipio', com((p) => (p.prestador.endereco.codMunicipio = '3550308')), 'E0041')
  await esperar('nao optante de outro municipio', naoOptante((p) => (p.prestador.endereco.codMunicipio = '3550308')), 'E0084')

  await esperar('CEP do prestador incompleto', com((p) => (p.prestador.endereco.cep = '883')), 'E1235')

  // ── Tomador ──
  await esperar('CNPJ do tomador invalido', com((p) => (p.tomador.documento = cnpjInvalido)), 'E0188')
  await esperar('CPF do tomador invalido', com((p) => (p.tomador.documento = cpfInvalido)), 'E0206')
  await esperar('tomador igual ao prestador', com((p) => (p.tomador.documento = p.prestador.documento)), 'E0202')
  await esperar('ISSQN retido sem tomador', com((p) => { delete p.tomador; p.valores.issRetido = true }), 'E0204')
  await esperar('ISSQN retido sem endereco do tomador', com((p) => { delete p.tomador.endereco; p.valores.issRetido = true }), 'E0237')
  await esperar('municipio do tomador inexistente', com((p) => (p.tomador.endereco.codMunicipio = '3518801')), 'E0238')
  await esperar('17.05.01 sem endereco do tomador', com((p) => { p.servico.codTribNacional = '170501'; delete p.tomador.endereco }), 'E0241')
  const semCep = await esperar('endereco do tomador sem CEP', com((p) => delete p.tomador.endereco.cep), 'E1235')
  conferir('      a mensagem aponta o campo', String(semCep.mensagem).includes('toma/end/endNac/CEP'), semCep.mensagem)

  // ── Servico ──
  await esperar('local da prestacao inexistente', com((p) => (p.servico.codMunPrestacao = '1234567')), 'E0302')
  await esperar('codigo de tributacao inexistente', com((p) => (p.servico.codTribNacional = '999')), 'E0310')
  await esperar('servico sem incidencia (99.01.01)', com((p) => (p.servico.codTribNacional = '990101')), 'E0532')
  await esperar('codigo de tributacao fora da lista', com((p) => (p.servico.codTribNacional = '160299')), 'E0310')
  await esperar('construcao sem o grupo obra', com((p) => (p.servico.codTribNacional = '070201')), 'E0370')
  await esperar('obra em servico de transporte', com((p) => (p.servico.obra = { codigo: '1' })), 'E0372')
  await esperar('espetaculo sem o grupo evento', com((p) => (p.servico.codTribNacional = '120101')), 'E0390')
  await esperar('evento em servico de transporte', com((p) => (p.servico.evento = { nome: 'F', dataInicio: '2026-01-10', dataFim: '2026-01-12', identificacao: '1' })), 'E0392')

  // ── Valores e ISSQN ──
  await esperar('desconto incondicionado igual ao servico', com((p) => (p.valores.descontoIncondicionado = p.valores.valorServico)), 'E0431')
  await esperar('desconto condicionado igual ao servico', com((p) => (p.valores.descontoCondicionado = p.valores.valorServico)), 'E0432')
  await esperar('desconto + deducao acima do servico', naoOptante((p) => { p.valores = { valorServico: 100, aliquota: 5, descontoIncondicionado: 60, deducoes: 50 } }), 'E0427')
  await esperar('descontos + ISSQN retido acima do servico', naoOptante((p) => { p.valores = { valorServico: 100, aliquota: 5, issRetido: true, descontoCondicionado: 99 } }), 'E0428')
  await esperar('deducao por MEI', com((p) => { p.prestador.opSimpNac = '2'; p.valores = { valorServico: 100, deducoes: 10 } }), 'E0436')
  await esperar('deducao por ME/EPP em servico nao admitido', com((p) => { p.servico.codTribNacional = '010101'; p.valores.deducoes = 10 }), 'E0455')
  await esperar('deducao derruba o ISSQN abaixo de 2%', naoOptante((p) => { p.servico.codTribNacional = '010101'; p.valores = { valorServico: 100, aliquota: 2, deducoes: 10 } }), 'E0447')
  await esperar('mesma deducao em servico excetuado', naoOptante((p) => { p.valores = { valorServico: 100, aliquota: 2, deducoes: 10 } }), 'A000')
  await esperar('aliquota de 5% (limite)', com((p) => (p.valores.aliquota = 5)), 'A000')
  await esperar('aliquota de 5,01%', com((p) => (p.valores.aliquota = 5.01)), 'E0595')
  await esperar('MEI com aliquota', com((p) => (p.prestador.opSimpNac = '2')), 'E0600')
  await esperar('MEI com ISSQN retido', com((p) => { p.prestador.opSimpNac = '2'; p.valores = { valorServico: 100, issRetido: true } }), 'E0583')
  await esperar('ME/EPP com retencao e sem aliquota', com((p) => { p.valores.issRetido = true; delete p.valores.aliquota }), 'E0621')

  // ── Corpo invalido (HTTP 400) ──
  await esperar('corpo vazio', {}, '400')
  await esperar('valor zero', com((p) => (p.valores.valorServico = 0)), '400')
  await esperar('valor negativo', com((p) => (p.valores.valorServico = -1)), '400')
  await esperar('valor com 3 casas', com((p) => (p.valores.valorServico = 10.005)), '400')
  await esperar('valor acima da coluna', com((p) => (p.valores.valorServico = 1e20)), '400')
  await esperar('competencia fora do formato', com((p) => (p.competencia = '12/2026')), '400')
  await esperar('competencia inexistente', com((p) => (p.competencia = '2026-02-30')), '400')
  await esperar('serie nao numerica', com((p) => (p.serieDps = 'A1')), '400')
  await esperar('descricao so com espacos', com((p) => (p.servico.descricao = '   ')), '400')
  await esperar('descricao com 2001 caracteres', com((p) => (p.servico.descricao = 'x'.repeat(2001))), '400')

  // ── _simular ──
  const simulado = await esperar('_simular E0855 (IBS/CBS obrigatorio)', com((p) => (p._simular = 'E0855')), 'E0855')
  conferir('      rejeicao simulada nao grava documento', !simulado.chaveAcesso && String(simulado.mensagem).includes('IBS/CBS'), simulado.mensagem)
  await esperar('_simular com codigo inexistente', com((p) => (p._simular = 'E001')), '400')
  await esperar('_simular A000 ignora as validacoes', com((p) => { p._simular = 'A000'; p.prestador.documento = cnpjInvalido }), 'A000')

  // ── Cancelamento ──
  const justificativa = 'Cancelamento de teste da NFS-e'
  const cancelar = (nome: string, corpo: Payload, cstat: string) => esperar(nome, { chaveAcesso: chave, justificativa, ...corpo }, cstat, '/nfse/cancelar')
  await cancelar('sem justificativa', { justificativa: undefined }, 'E1235')
  await cancelar('justificativa de 14 caracteres', { justificativa: 'x'.repeat(14) }, 'E1235')
  await cancelar('justificativa de 256 caracteres', { justificativa: 'x'.repeat(256) }, 'E1235')
  await cancelar('chave inexistente', { chaveAcesso: '9'.repeat(50) }, 'E1831')
  const nfe = await post('/nfe/emitir', EXEMPLO_EMITIR_NFE)
  conferir('      NF-e auxiliar emitida', Boolean(nfe.chaveAcesso), nfe.mensagem ?? nfe.message)
  await cancelar('chave de uma NF-e', { chaveAcesso: nfe.chaveAcesso ?? '0' }, 'E1831')
  await cancelar('_simular prazo expirado', { _simular: 'E0822' }, 'E0822')
  await cancelar('codigo de motivo invalido', { codigoMotivo: '3' }, '400')
  const cancelada = await cancelar('cancelamento', { codigoMotivo: '1' }, 'A001')
  const repetida = await cancelar('cancelamento repetido', {}, 'E0840')
  conferir('      mensagem sem o marcador da planilha', !String(repetida.mensagem).includes('<'), repetida.mensagem)

  const xmlEvento = await (await fetch(`${BASE}/documentos/${chave}/evento`)).text()
  if (process.env.SALVAR_EM) writeFileSync(`${process.env.SALVAR_EM}/evento.xml`, xmlEvento)
  conferir('      link do evento na resposta', Boolean(cancelada.arquivos?.evento))
  conferir('      ids do evento e101101', xmlEvento.includes(`Id="EVT${chave}101101001"`) && xmlEvento.includes(`Id="PRE${chave}101101"`))
  conferirXml('evento de cancelamento', { xml: xmlEvento }, { chNFSe: chave, xDesc: 'Cancelamento de NFS-e', cMotivo: '1', xMotivo: justificativa, CNPJAutor: '11222333000181' })

  const pdf = await fetch(`${BASE}/documentos/${chave}/pdf`)
  conferir('DANFSe baixado', pdf.headers.get('content-type') === 'application/pdf' && Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString() === '%PDF-')

  console.log(falhas ? `\n${falhas} falha(s) em ${total} verificacoes` : `\nTodas as ${total} verificacoes passaram`)
  process.exit(falhas ? 1 : 0)
}

main().catch((erro) => {
  console.error(erro)
  process.exit(1)
})
