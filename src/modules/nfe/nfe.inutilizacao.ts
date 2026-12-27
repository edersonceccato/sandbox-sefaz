// ─────────────────────────────────────────────
// Inutilizacao de numeracao da NF-e e da NFC-e (NFeInutilizacao4).
// Regras I02a a I08 do MOC 7.0 - Visao Geral, item 5.3:
//   https://www.confaz.fazenda.gov.br/legislacao/arquivo-manuais/moc7-visao-geral.pdf
// Depois de inutilizado, o numero nao pode mais ser emitido (206) e a numeracao automatica pula a faixa.
// ─────────────────────────────────────────────

import { CATALOGO_NFE } from '../../catalogos/nfe'
import { umPorVez } from '../../shared/motor/fila'
import { AVISO_TREINAMENTO, conferirSucessoSimulado, rejeicaoCancelamento, resolverSimulacao } from '../../shared/motor/motor'
import { justificativaValida } from '../../shared/motor/cancelamento'
import { gerarProtocolo } from '../../shared/utils/chave-acesso'
import { codigoUfPorSigla } from '../../shared/utils/uf'
import { cnpjValido, limparDocumento } from '../../shared/utils/validadores'
import { dataHoraSefaz } from '../../shared/xml/base-xml'
import { montarXmlInutilizacao } from '../../shared/xml/nfe.xml'
import { nfeRepo } from './nfe.repository'
import { DadosInutilizar } from './nfe.schemas'
import { PerfilNota } from './nfe.service'

const HOMOLOGADA = '102'
const LIMITE_NUMEROS = 10000

export function inutilizarNumeracao(dados: DadosInutilizar, modelo: PerfilNota['modelo']) {
  const cnpj = limparDocumento(dados.cnpj)
  const pedido = { ...dados, modelo, cnpj, serie: String(Number(dados.serie)), ano: dados.ano ?? anoAtual() }
  // Mesma fila da emissao: ninguem usa um numero da faixa enquanto ela e inutilizada.
  return umPorVez(`${modelo === '65' ? 'NFCE' : 'NFE'}|${cnpj}`, async () => {
    const simulado = resolverSimulacao(CATALOGO_NFE, dados._simular)
    conferirSucessoSimulado(simulado, HOMOLOGADA)
    if (simulado && !simulado.sucesso) return rejeicaoCancelamento(simulado)
    const cstat = simulado ? null : await regraViolada(pedido)
    if (cstat) return rejeicaoCancelamento(CATALOGO_NFE[cstat])

    const protocolo = gerarProtocolo()
    const { mensagem } = CATALOGO_NFE[HOMOLOGADA]
    const xml = montarXmlInutilizacao({ ...pedido, cUF: codigoUfPorSigla(dados.uf), dhRecbto: dataHoraSefaz(new Date()), protocolo, cstat: HOMOLOGADA, xMotivo: mensagem })
    await nfeRepo.gravarInutilizacao({
      modelo,
      cnpj,
      serie: pedido.serie,
      numeroInicial: dados.numeroInicial,
      numeroFinal: dados.numeroFinal,
      ano: pedido.ano,
      justificativa: dados.justificativa,
      protocolo,
      xml,
    })
    return { sucesso: true, cstat: HOMOLOGADA, mensagem, protocolo, xml, aviso: AVISO_TREINAMENTO }
  })
}

const anoAtual = () => Number(dataHoraSefaz(new Date()).slice(2, 4))

async function regraViolada(p: DadosInutilizar & { modelo: PerfilNota['modelo']; serie: string; ano: number }): Promise<string | null> {
  const { modelo, cnpj, serie, ano, numeroInicial, numeroFinal } = p
  if (!cnpjValido(cnpj)) return '207'
  if (!justificativaValida(p.justificativa)) return '215'
  if (Number(serie) >= 910 && Number(serie) <= 969) return '266' // series de emitente pessoa fisica
  if (ano > anoAtual()) return '453'
  if (ano < 6) return '454'
  if (numeroInicial > numeroFinal) return '224'
  if (numeroFinal - numeroInicial + 1 > LIMITE_NUMEROS) return '201'
  const faixa = await nfeRepo.buscarInutilizacao(modelo, cnpj, serie, numeroInicial, numeroFinal)
  if (faixa) return faixa.numeroInicial === numeroInicial && faixa.numeroFinal === numeroFinal ? '563' : '256'
  return (await nfeRepo.buscarNotaNaFaixa(modelo === '65' ? 'NFCE' : 'NFE', cnpj, serie, numeroInicial, numeroFinal)) ? '241' : null
}
