// ─────────────────────────────────────────────
// Calculo do piso minimo de frete (Resolucao ANTT 5.867/2020, art. 5):
//   piso = distancia x CCD + CC  (+ 92% do CCD x distancia do retorno vazio, quando obrigatorio)
// ─────────────────────────────────────────────

import { COEFICIENTES_PISO_MINIMO, EIXOS_PISO_MINIMO, PORTARIA_PISO_MINIMO, TIPOS_CARGA_ANTT } from '../../catalogos/piso-minimo'
import { DadosPisoMinimo } from './ciot.schemas'

export function calcularPisoMinimo(d: DadosPisoMinimo) {
  const tabela = d.altoDesempenho ? (d.apenasTracao ? 'D' : 'C') : d.apenasTracao ? 'B' : 'A'
  const [ccds, ccs] = COEFICIENTES_PISO_MINIMO[tabela][d.tipoCarga]
  // Paragrafo 5: eixos sem coeficiente usam a quantidade imediatamente inferior e, se nao houver, a superior.
  const inferior = EIXOS_PISO_MINIMO.reduce((achada, eixos, i) => (eixos <= d.eixos && ccds[i] !== null ? i : achada), -1)
  const coluna = inferior >= 0 ? inferior : ccds.findIndex((ccd) => ccd !== null)
  const ccd = ccds[coluna]!
  const cc = ccs[coluna]!
  return {
    pisoMinimo: Number((d.distanciaKm * ccd + cc + 0.92 * ccd * (d.retornoVazioKm ?? 0)).toFixed(2)),
    tabela,
    tipoCarga: TIPOS_CARGA_ANTT[d.tipoCarga],
    eixosConsiderados: EIXOS_PISO_MINIMO[coluna],
    ccd,
    cc,
    fonte: PORTARIA_PISO_MINIMO,
  }
}
