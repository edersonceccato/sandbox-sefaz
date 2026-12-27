// ─────────────────────────────────────────────
// Teste de ponta a ponta do CIOT e do Vale-Pedagio (servidor precisa estar no
// ar). Emite, cancela e confere os arquivos. Pode rodar varias vezes no mesmo
// banco: nada aqui depende de numeracao fixa.
//
//   BASE_URL=http://localhost:3333 npx tsx scripts/testar-ciot-vpo.ts
// ─────────────────────────────────────────────

import { EXEMPLO_EMITIR_CIOT, EXEMPLO_EMITIR_CTE, EXEMPLO_EMITIR_MDFE, EXEMPLO_EMITIR_VP } from '../src/docs/exemplos'

const BASE = process.env.BASE_URL ?? 'http://localhost:3333'
type Payload = Record<string, any>

const HORA = 60 * 60 * 1000
const daquiA = (horas: number) => new Date(Date.now() + horas * HORA).toISOString()
// Data (AAAA-MM-DD) em Brasilia, deslocada em dias.
const dataBrasilia = (dias: number) => new Date(Date.now() - 3 * HORA + dias * 24 * HORA).toISOString().slice(0, 10)

// Exemplos do Swagger, com a viagem sempre 5 dias a frente.
const ciot = (alterar: (p: Payload) => void = () => {}): Payload => {
  const p = { ...structuredClone(EXEMPLO_EMITIR_CIOT), inicioViagem: daquiA(120) }
  alterar(p)
  return p
}
const vp = (alterar: (p: Payload) => void = () => {}): Payload => {
  const p: Payload = { ...structuredClone(EXEMPLO_EMITIR_VP), formaPagamento: 'TAG' }
  alterar(p)
  return p
}

async function post(rota: string, corpo: Payload): Promise<Payload> {
  const r = await fetch(`${BASE}${rota}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  return { http: r.status, ...((await r.json()) as Payload) }
}

let falhas = 0
let total = 0
function conferir(nome: string, ok: boolean, detalhe: unknown = '') {
  total++
  if (!ok) falhas++
  console.log(`${ok ? 'OK   ' : 'FALHA'} ${nome}${ok ? '' : ` -> ${String(detalhe)}`}`)
}
async function esperar(rota: string, nome: string, corpo: Payload, cstat: string) {
  const r = await post(rota, corpo)
  const obtido = r.http === 200 ? r.cstat : String(r.http)
  conferir(`${cstat.padEnd(8)} ${nome}`, obtido === cstat, `obtido ${obtido} ${r.mensagem ?? JSON.stringify(r.errors ?? r.message)}`)
  return r
}
const eCiot = (nome: string, corpo: Payload, cstat: string) => esperar('/ciot/emitir', `CIOT ${nome}`, corpo, cstat)
const cCiot = (nome: string, corpo: Payload, cstat: string) => esperar('/ciot/cancelar', `CIOT ${nome}`, corpo, cstat)
const eVp = (nome: string, corpo: Payload, cstat: string) => esperar('/vale-pedagio/emitir', `VPO ${nome}`, corpo, cstat)
const cVp = (nome: string, corpo: Payload, cstat: string) => esperar('/vale-pedagio/cancelar', `VPO ${nome}`, corpo, cstat)

async function testarCiot() {
  const completo = await eCiot('exemplo do Swagger', ciot((p) => (p.numero = 'CTRC-77')), 'CIOT-000')
  const json = JSON.parse(completo.xml)
  const dadosCiot = json.Objeto.CIOT.Dados
  conferir('CIOT com 12 digitos e verificador com 4', /^\d{12}$/.test(completo.chaveAcesso) && /^\d{4}$/.test(completo.dados.verificador))
  conferir('CIOT no JSON igual ao da resposta', dadosCiot.Ciot === completo.chaveAcesso && dadosCiot.Verificador === completo.dados.verificador)
  conferir('CIOT numero e distancia no JSON', json.Objeto.NumeroDocumento === 'CTRC-77' && json.Objeto.CIOT.DadosAntt.DistanciaPercorrida === EXEMPLO_EMITIR_CIOT.distanciaKm)

  const minimo = ciot((p) => { delete p.distanciaKm; delete p.carga.pesoKg; delete p.frete.pisoMinimo })
  await eCiot('payload minimo', minimo, 'CIOT-000')
  await eCiot('contratado CNPJ', ciot((p) => (p.contratado.documento = '11444777000161')), 'CIOT-000')
  await eCiot('acentos e simbolos', ciot((p) => (p.contratante.nome = `AÇÚCAR & <FILHOS> "D'ÁVILA" LTDA`)), 'CIOT-000')
  await eCiot('placa antiga com hifen', ciot((p) => (p.veiculo.placa = 'abc-1234')), 'CIOT-000')
  await eCiot('frete igual ao piso, com centavos', ciot((p) => { delete p.distanciaKm; p.frete.valor = 5000.55; p.frete.pisoMinimo = 5000.55 }), 'CIOT-000')

  // Piso calculado pela tabela da ANTT (Portaria SUROC 22/2026): 1345 km x 7,5347 + 671,93 = 10.806,10
  const comPiso = await eCiot('frete igual ao piso calculado', ciot((p) => (p.frete.valor = 10806.1)), 'CIOT-000')
  conferir('CIOT piso calculado na resposta e tipo de carga no JSON', comPiso.dados.pisoMinimo === 10806.1 && JSON.parse(comPiso.xml).Objeto.CIOT.DadosAntt.TipoCarga === 5, JSON.stringify(comPiso.dados))
  await eCiot('frete 1 centavo abaixo do piso calculado', ciot((p) => (p.frete.valor = 10806.09)), 'CIOT-102')
  await eCiot('piso informado menor nao vale mais que a tabela', ciot((p) => { p.frete.valor = 9000; p.frete.pisoMinimo = 100 }), 'CIOT-102')
  await eCiot('alto desempenho tem piso menor', ciot((p) => { p.frete.valor = 9000; p.altoDesempenho = true }), 'CIOT-000')
  await eCiot('retorno vazio aumenta o piso', ciot((p) => (p.retornoVazioKm = 1345)), 'CIOT-102')
  await eCiot('tipo de carga inexistente', ciot((p) => (p.carga.tipoCarga = 13)), '400')
  const piso = async (consulta: string) => (await fetch(`${BASE}/ciot/piso-minimo?${consulta}`)).json() as Promise<Payload>
  const conferirPiso = async (nome: string, consulta: string, valor: number, tabela: string, eixos: number) => {
    const r = await piso(consulta)
    conferir(`CIOT piso ${nome}`, r.pisoMinimo === valor && r.tabela === tabela && r.eixosConsiderados === eixos, JSON.stringify(r))
  }
  await conferirPiso('tabela A', 'distanciaKm=100&eixos=6&tipoCarga=5', 1425.4, 'A', 6)
  await conferirPiso('tabela B, so a tracao', 'distanciaKm=100&eixos=6&tipoCarga=5&apenasTracao=true', 1287.62, 'B', 6)
  await conferirPiso('tabela C, alto desempenho', 'distanciaKm=100&eixos=6&tipoCarga=5&altoDesempenho=true', 880.41, 'C', 6)
  await conferirPiso('tabela D', 'distanciaKm=100&eixos=6&tipoCarga=5&altoDesempenho=true&apenasTracao=true', 806.68, 'D', 6)
  await conferirPiso('8 eixos usa a coluna de 7', 'distanciaKm=100&eixos=8&tipoCarga=5', 1658.93, 'A', 7)
  await conferirPiso('conteiner com 2 eixos usa a de 3', 'distanciaKm=100&eixos=2&tipoCarga=4', 1067.57, 'A', 3)
  await conferirPiso('retorno vazio a 92%', 'distanciaKm=100&eixos=6&tipoCarga=5&retornoVazioKm=100', 2118.59, 'A', 6)
  conferir('CIOT piso sem distancia -> 400', Array.isArray((await piso('eixos=6&tipoCarga=5')).errors))

  await eCiot('CNPJ do contratante invalido', ciot((p) => (p.contratante.documento = '11222333000182')), 'CIOT-100')
  await eCiot('CPF do contratado invalido', ciot((p) => (p.contratado.documento = '52998224726')), 'CIOT-101')
  await eCiot('frete 1 centavo abaixo do piso', ciot((p) => { delete p.distanciaKm; p.frete.valor = 4999.99; p.frete.pisoMinimo = 5000 }), 'CIOT-102')
  await eCiot('fracionada abaixo do piso (piso so vale na lotacao)', ciot((p) => { p.tipoOperacao = 2; p.frete.valor = 100 }), 'CIOT-000')
  await eCiot('tipo de operacao nao simulado', ciot((p) => (p.tipoOperacao = 3)), '400')
  await eCiot('placa vazia', ciot((p) => (p.veiculo.placa = ' ')), 'CIOT-103')
  await eCiot('destino vazio', ciot((p) => (p.carga.destino = '  ')), 'CIOT-104')
  await eCiot('forma de pagamento vazia', ciot((p) => (p.frete.formaPagamento = '')), 'CIOT-105')
  await eCiot('especie para TAC', ciot((p) => (p.frete.formaPagamento = 'Espécie')), 'CIOT-204')
  await eCiot('carta-frete para TAC', ciot((p) => (p.frete.formaPagamento = 'CARTA-FRETE')), 'CIOT-204')
  await eCiot('cartao para TAC', ciot((p) => (p.frete.formaPagamento = 'CARTAO')), 'CIOT-000')
  await eCiot('placa fora do padrao', ciot((p) => (p.veiculo.placa = 'AB12345')), 'CIOT-205')
  await eCiot('peso zero', ciot((p) => (p.carga.pesoKg = 0)), 'CIOT-226')
  await eCiot('frete zero', ciot((p) => { p.frete.valor = 0; delete p.frete.pisoMinimo }), 'CIOT-319')

  // Datas: a ANTT compara o dia no horario de Brasilia.
  await eCiot('viagem hoje 00:00 (Brasilia)', ciot((p) => (p.inicioViagem = `${dataBrasilia(0)}T00:00:00-03:00`)), 'CIOT-000')
  await eCiot('viagem ontem 23:59 (Brasilia)', ciot((p) => (p.inicioViagem = `${dataBrasilia(-1)}T23:59:59-03:00`)), 'CIOT-208')
  await eCiot('viagem em 30 dias, 23:59', ciot((p) => { delete p.fimViagem; p.inicioViagem = `${dataBrasilia(30)}T23:59:59-03:00` }), 'CIOT-000')
  await eCiot('viagem em 31 dias', ciot((p) => (p.inicioViagem = `${dataBrasilia(31)}T00:00:00-03:00`)), 'CIOT-271')

  await eCiot('corpo vazio', {}, '400')
  await eCiot('frete negativo', ciot((p) => (p.frete.valor = -1)), '400')
  await eCiot('frete maior que o campo da ANTT', ciot((p) => (p.frete.valor = 1e15)), '400')
  await eCiot('distancia negativa', ciot((p) => (p.distanciaKm = -5)), '400')
  await eCiot('data invalida', ciot((p) => (p.inicioViagem = '31/12/2026')), '400')
  await eCiot('_simular rejeicao', ciot((p) => (p._simular = 'CIOT-102')), 'CIOT-102')
  await eCiot('_simular inexistente', ciot((p) => (p._simular = 'CIOT-999')), '400')

  // Cancelamento
  const justificativa = 'Carga desistida'
  await cCiot('cancelar sem motivo', { ciot: completo.chaveAcesso }, 'CIOT-229')
  await cCiot('cancelar com verificador errado', { ciot: completo.chaveAcesso + (completo.dados.verificador === '0000' ? '0001' : '0000'), justificativa }, 'CIOT-106')
  await cCiot('cancelar com 16 digitos', { ciot: completo.chaveAcesso + completo.dados.verificador, justificativa }, 'CIOT-001')
  await cCiot('cancelar de novo', { ciot: completo.chaveAcesso, justificativa }, 'CIOT-108')
  await cCiot('cancelar inexistente', { ciot: '000000000000', justificativa }, 'CIOT-106')
  const perto = await eCiot('viagem em menos de 24h', ciot((p) => (p.inicioViagem = daquiA(23.9))), 'CIOT-000')
  await cCiot('cancelar a menos de 24h', { ciot: perto.chaveAcesso, justificativa }, 'CIOT-107')
  const longe = await eCiot('viagem em mais de 24h', ciot((p) => (p.inicioViagem = daquiA(24.1))), 'CIOT-000')
  await cCiot('cancelar a mais de 24h', { ciot: longe.chaveAcesso, justificativa }, 'CIOT-001')
}

async function testarEncerramentoCiot() {
  const eEnc = (nome: string, corpo: Payload, cstat: string) => esperar('/ciot/encerrar', `CIOT ${nome}`, corpo, cstat)
  const eRet = (nome: string, corpo: Payload, cstat: string) => esperar('/ciot/retificar', `CIOT ${nome}`, corpo, cstat)
  const consultar = async (chave: string): Promise<Payload> => (await (await fetch(`${BASE}/documentos/${chave}`)).json()) as Payload
  const listarEventos = async (chave: string): Promise<Payload> => (await (await fetch(`${BASE}/documentos/${chave}/eventos`)).json()) as Payload
  const hoje = `${dataBrasilia(0)}T23:59:59-03:00`
  const pesoKg = 15000
  const justificativa = 'Carga desistida'

  // Termino previsto na emissao
  await eCiot('termino no mesmo dia do inicio', ciot((p) => { p.inicioViagem = hoje; p.fimViagem = `${dataBrasilia(0)}T00:00:00-03:00` }), 'CIOT-000')
  await eCiot('termino na vespera do inicio', ciot((p) => { p.inicioViagem = `${dataBrasilia(2)}T00:00:00-03:00`; p.fimViagem = `${dataBrasilia(1)}T23:59:59-03:00` }), 'CIOT-270')
  await eCiot('termino em 90 dias', ciot((p) => { p.inicioViagem = hoje; p.fimViagem = `${dataBrasilia(90)}T12:00:00-03:00` }), 'CIOT-000')
  await eCiot('termino em 91 dias', ciot((p) => { p.inicioViagem = hoje; p.fimViagem = `${dataBrasilia(91)}T00:00:00-03:00` }), 'CIOT-234')

  // Encerramento da lotacao
  const lotacao = await eCiot('lotacao que comeca hoje', ciot((p) => { p.inicioViagem = hoje; p.fimViagem = daquiA(48) }), 'CIOT-000')
  await eEnc('encerrar lotacao sem peso', { ciot: lotacao.chaveAcesso }, 'CIOT-239')
  await eEnc('encerrar com peso zero', { ciot: lotacao.chaveAcesso, pesoKg: 0 }, 'CIOT-226')
  await eEnc('encerrar com verificador errado', { ciot: lotacao.chaveAcesso + (lotacao.dados.verificador === '0000' ? '0001' : '0000'), pesoKg }, 'CIOT-106')
  await eEnc('encerrar _simular rejeicao', { ciot: lotacao.chaveAcesso, pesoKg, _simular: 'CIOT-263' }, 'CIOT-263')
  await eRet('retificar lotacao', { ciot: lotacao.chaveAcesso, pesoKg }, 'CIOT-320')
  const encerrado = await eEnc('encerrar com 16 digitos', { ciot: lotacao.chaveAcesso + lotacao.dados.verificador, pesoKg }, 'CIOT-002')
  const retorno = JSON.parse(encerrado.xml ?? '{}')
  conferir('CIOT retorno do encerramento no leiaute da ANTT', retorno.CodigoIdentificacaoOperacao === lotacao.chaveAcesso + lotacao.dados.verificador && retorno.Codigo === '110' && retorno.Protocolo === encerrado.protocolo && Boolean(retorno.DataEncerramento))
  const gravado = await consultar(lotacao.chaveAcesso)
  conferir('CIOT gravado como ENCERRADO', gravado.status === 'ENCERRADO' && Boolean(gravado.encerradoEm), gravado.status)
  conferir('CIOT com 1 evento na lista', (await listarEventos(lotacao.chaveAcesso)).total === 1)
  await eEnc('encerrar de novo', { ciot: lotacao.chaveAcesso, pesoKg }, 'CIOT-109')
  await cCiot('cancelar encerrado', { ciot: lotacao.chaveAcesso, justificativa }, 'CIOT-109')
  await eEnc('encerrar inexistente', { ciot: '000000000000', pesoKg }, 'CIOT-106')
  await eEnc('encerrar sem CIOT', { pesoKg }, '400')

  const futuro = await eCiot('viagem futura', ciot(), 'CIOT-000')
  await eEnc('encerrar antes do inicio', { ciot: futuro.chaveAcesso, pesoKg }, 'CIOT-263')
  await cCiot('cancelar viagem futura', { ciot: futuro.chaveAcesso, justificativa }, 'CIOT-001')
  await eEnc('encerrar cancelado', { ciot: futuro.chaveAcesso, pesoKg }, 'CIOT-108')
  await eEnc('encerrar cancelado com sucesso forcado', { ciot: futuro.chaveAcesso, pesoKg, _simular: 'CIOT-002' }, 'CIOT-108')
  conferir('CIOT cancelado continua CANCELADO', (await consultar(futuro.chaveAcesso)).status === 'CANCELADO')

  // Fracionada: retificacao e encerramento
  const fracionada = await eCiot('fracionada que comeca hoje, sem termino', ciot((p) => { p.tipoOperacao = 2; p.inicioViagem = hoje }), 'CIOT-000')
  await eRet('retificar sem nenhum campo', { ciot: fracionada.chaveAcesso }, '400')
  await eRet('retificar com frete zero', { ciot: fracionada.chaveAcesso, valorFrete: 0 }, 'CIOT-319')
  await eRet('retificar com peso zero', { ciot: fracionada.chaveAcesso, pesoKg: 0 }, 'CIOT-226')
  await Promise.all([
    eRet('retificar o frete', { ciot: fracionada.chaveAcesso, valorFrete: 12345.67 }, 'CIOT-003'),
    eRet('retificar o peso ao mesmo tempo', { ciot: fracionada.chaveAcesso, pesoKg: 9000 }, 'CIOT-003'),
  ])
  const retificado = await consultar(fracionada.chaveAcesso)
  conferir('CIOT retificado mantem as duas mudancas', Number(retificado.valorTotal) === 12345.67 && retificado.payload.carga.pesoKg === 9000, JSON.stringify(retificado.payload))
  conferir('CIOT retificado tem PDF novo', retificado.pdfBase64 !== fracionada.pdfBase64 && retificado.status === 'AUTORIZADO')
  await eEnc('encerrar fracionada com peso', { ciot: fracionada.chaveAcesso, pesoKg }, 'CIOT-274')
  const juntos = await Promise.all(Array.from({ length: 5 }, () => post('/ciot/encerrar', { ciot: fracionada.chaveAcesso })))
  conferir('5 encerramentos simultaneos: so um passa', juntos.filter((r) => r.cstat === 'CIOT-002').length === 1 && juntos.filter((r) => r.cstat === 'CIOT-109').length === 4)
  await eRet('retificar encerrado', { ciot: fracionada.chaveAcesso, pesoKg: 1 }, 'CIOT-109')

  // Encerramento automatico: _simular de sucesso permite emitir com datas passadas.
  const noPassado = (diasFim: number) => ciot((p) => { p._simular = 'CIOT-000'; p.inicioViagem = `${dataBrasilia(-10)}T08:00:00-03:00`; p.fimViagem = `${dataBrasilia(diasFim)}T08:00:00-03:00` })
  const noPrazo = await eCiot('terminou ha 5 dias', noPassado(-5), 'CIOT-000')
  await eEnc('encerrar no ultimo dia do prazo', { ciot: noPrazo.chaveAcesso, pesoKg }, 'CIOT-002')
  const vencido = await eCiot('terminou ha 6 dias', noPassado(-6), 'CIOT-000')
  await eEnc('encerrar fora do prazo (ja encerrado automaticamente)', { ciot: vencido.chaveAcesso, pesoKg }, 'CIOT-109')
  const automatico = await listarEventos(vencido.chaveAcesso)
  conferir('CIOT vencido ENCERRADO por evento automatico', (await consultar(vencido.chaveAcesso)).status === 'ENCERRADO' && automatico.total === 1 && automatico.eventos[0].dados.automatico === true)
}

async function testarVpo() {
  const completo = await eVp('exemplo do Swagger', vp(), 'VP-000')
  conferir('VPO codigo aceito no nCompra do MDF-e (1 a 20 digitos)', /^\d{1,20}$/.test(completo.chaveAcesso), completo.chaveAcesso)
  const pedagio = JSON.parse(completo.xml).Objeto.Pedagio
  conferir('VPO valor e protocolo no JSON', pedagio.Valor === EXEMPLO_EMITIR_VP.valor && pedagio.ProtocoloValePedagio === completo.dados.protocoloValePedagio)

  const semFornecedor = await eVp('sem fornecedor', vp((p) => delete p.cnpjFornecedor), 'VP-000')
  conferir('VPO sem fornecedor usa CNPJ ficticio', JSON.parse(semFornecedor.xml).Objeto.Pedagio.CnpjFornecedor === '99999999000191')
  for (const forma of ['OCR', 'Leitura de placa', 'leitura_de_placa']) await eVp(`modelo "${forma}"`, vp((p) => (p.formaPagamento = forma)), 'VP-000')
  await eVp('embarque futuro com fuso', vp((p) => (p.dataEmbarque = `${dataBrasilia(2)}T08:00:00-03:00`)), 'VP-000')
  await eVp('CNPJ do contratante invalido', vp((p) => (p.contratante.cnpj = '11222333000182')), 'VP-100')
  await eVp('CPF do transportador invalido', vp((p) => (p.transportador.documento = '52998224726')), 'VP-101')
  await eVp('embarque ja ocorrido', vp((p) => (p.dataEmbarque = daquiA(-0.1))), 'VP-102')
  for (const forma of ['ESPECIE', 'Espécie', ' dinheiro ', 'EM ESPECIE', 'CARTAO', 'CUPOM', 'PIX']) await eVp(`pagamento "${forma}"`, vp((p) => (p.formaPagamento = forma)), 'VP-103')
  await eVp('sem eixos', vp((p) => (p.veiculo.eixos = 0)), 'VP-104')
  await eVp('origem vazia', vp((p) => (p.rota.origem = ' ')), 'VP-105')
  await eVp('valor zero', vp((p) => (p.valor = 0)), 'VP-106')
  await eVp('valor que arredonda para zero', vp((p) => (p.valor = 0.001)), 'VP-106')
  await eVp('corpo vazio', {}, '400')
  await eVp('valor acima do limite', vp((p) => (p.valor = 1e15)), '400')
  await eVp('placa fora do padrao', vp((p) => (p.veiculo.placa = 'AB12345')), '400')
  await eVp('CNPJ do fornecedor invalido', vp((p) => (p.cnpjFornecedor = '123')), '400')

  await cVp('cancelar', { codigo: completo.chaveAcesso }, 'VP-001')
  await cVp('cancelar de novo', { codigo: completo.chaveAcesso }, 'VP-108')
  await cVp('cancelar inexistente', { codigo: 'NAO-EXISTE' }, 'VP-107')
}

async function testarIntegracao() {
  const c = await eCiot('para o MDF-e', ciot(), 'CIOT-000')
  const v = await eVp('para o MDF-e', vp(), 'VP-000')
  await cVp('identificador de CIOT no cancelamento de VPO', { codigo: c.chaveAcesso }, 'VP-107')
  await cCiot('identificador de VPO no cancelamento de CIOT', { ciot: v.chaveAcesso, justificativa: 'teste' }, 'CIOT-106')

  // O MDF-e exige chaves de CT-e (modelo 57) e, com um documento so, os dados
  // da carga lotacao (726): emite dois CT-e antes.
  const ctes = [await post('/cte/emitir', EXEMPLO_EMITIR_CTE), await post('/cte/emitir', EXEMPLO_EMITIR_CTE)]
  const documentos = ctes.map((cte) => ({ ...EXEMPLO_EMITIR_MDFE.documentos[0], tipo: 'CTE', chave: cte.chaveAcesso }))
  // Sem proprietario (igual ao emitente e rejeitado, 740) e com placa sorteada:
  // MDF-e anterior ainda aberto para a mesma placa e rejeitado (611).
  const veiculo = { ...EXEMPLO_EMITIR_MDFE.veiculo, proprietario: undefined, placa: `TST${Date.now().toString().slice(-4)}` }
  const mdfe = await esperar('/mdfe/emitir', 'MDF-e com CIOT e VPO vinculados', { ...EXEMPLO_EMITIR_MDFE, veiculo, documentos, ciotRef: c.chaveAcesso, valePedagioRef: v.chaveAcesso }, '100')
  conferir('infCIOT e valePed no XML do MDF-e', String(mdfe.xml).includes(`<CIOT>${c.chaveAcesso}</CIOT>`) && String(mdfe.xml).includes(`<nCompra>${v.chaveAcesso}</nCompra>`))

  for (const doc of [c, v]) {
    const pdf = await fetch(`${BASE}/documentos/${doc.chaveAcesso}/pdf`)
    const bytes = Buffer.from(await pdf.arrayBuffer())
    conferir(`PDF de ${doc.chaveAcesso}`, pdf.status === 200 && bytes.subarray(0, 5).toString() === '%PDF-')
    const arquivo = await fetch(`${BASE}/documentos/${doc.chaveAcesso}/xml`)
    conferir(`JSON de ${doc.chaveAcesso}`, (arquivo.headers.get('content-type') ?? '').includes('json') && (await arquivo.text()) === doc.xml)
  }

  const lote = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? post('/ciot/emitir', ciot()) : post('/vale-pedagio/emitir', vp()))))
  conferir('20 emissoes simultaneas com identificadores unicos', lote.every((r) => r.sucesso) && new Set(lote.map((r) => r.chaveAcesso)).size === 20)
}

async function main() {
  await testarCiot()
  await testarEncerramentoCiot()
  await testarVpo()
  await testarIntegracao()
  console.log(falhas ? `\n${falhas} falha(s) em ${total}` : `\nTodos os ${total} cenarios passaram`)
  process.exit(falhas ? 1 : 0)
}

main().catch((erro) => {
  console.error(erro)
  process.exit(1)
})
