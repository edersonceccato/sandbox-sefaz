// ─────────────────────────────────────────────
// Gerador de XML do CT-e OS (modelo 67) no layout oficial (cteOSProc).
// Reaproveita do CT-e: ide, emit, ICMS, IBS/CBS, protocolo e QR Code.
// ─────────────────────────────────────────────

import { t, bloco, n2, n4 } from './base-xml'
import { DadosCteXml, camposIde, camposParticipante, digitos, montarComponentes, montarEmit, montarIbsCbs, montarIcms, montarProcCte, tx } from './cte.xml'

export interface DadosCteosXml extends DadosCteXml {
  percurso?: string[]
  servico?: { descricao: string; quantidade?: number }
  tributosFederais?: { pis?: number; cofins?: number; ir?: number; inss?: number; csll?: number }
  modal?: {
    taf?: string
    numeroRegistroEstadual?: string
    veiculo?: { placa: string; renavam?: string; uf?: string }
    fretamento?: { tipo: string; dhViagem?: string }
  }
  documentosReferenciados?: Array<{ chaveBpe?: string; numero?: string; serie?: string; subserie?: string; dataEmissao?: string; valor?: number }>
  seguros?: Array<{ responsavel: string; seguradora?: string; apolice?: string }>
  chaveCteCancelado?: string
  gtves?: Array<{ chave: string; componentes: Array<{ tipo: string; valor: number; nome?: string }> }>
}

const opcional = (tag: string, valor?: number) => (valor === undefined ? '' : t(tag, n2(valor)))

// Grupo rodoOS do modal rodoviario (cteModalRodoviarioOS_v4.00.xsd).
function montarRodoOs(m: DadosCteosXml['modal']): string {
  if (!m) return ''
  const veiculo = m.veiculo ? bloco('veic', t('placa', m.veiculo.placa) + t('RENAVAM', digitos(m.veiculo.renavam)) + t('UF', m.veiculo.uf?.toUpperCase())) : ''
  const fretamento = m.fretamento ? bloco('infFretamento', t('tpFretamento', m.fretamento.tipo) + t('dhViagem', m.fretamento.dhViagem)) : ''
  const registro = m.taf ? t('TAF', m.taf) : t('NroRegEstadual', m.numeroRegistroEstadual)
  return bloco('infModal', bloco('rodoOS', registro + veiculo + fretamento), 'versaoModal="4.00"')
}

export function montarXmlCteos(d: DadosCteosXml): string {
  const local = (sufixo: 'Ini' | 'Fim', cMun?: string, xMun?: string, uf?: string) => {
    const exterior = uf === 'EX'
    return t(`cMun${sufixo}`, exterior ? '9999999' : digitos(cMun)) + tx(`xMun${sufixo}`, exterior ? 'EXTERIOR' : xMun, 60) + t(`UF${sufixo}`, uf)
  }
  const ide = bloco(
    'ide',
    camposIde(d, '67') +
      t('indIEToma', d.indIEToma) +
      local('Ini', d.cMunIni, d.xMunIni, d.ufIni) +
      local('Fim', d.cMunFim, d.xMunFim, d.ufFim) +
      (d.percurso ?? []).map((uf) => bloco('infPercurso', t('UFPer', uf))).join(''),
  )

  const f = d.tributosFederais
  const imp = bloco(
    'imp',
    bloco('ICMS', montarIcms(d.icms)) +
      t('vTotTrib', n2(d.icms.vICMS)) +
      (f ? bloco('infTribFed', opcional('vPIS', f.pis) + opcional('vCOFINS', f.cofins) + opcional('vIR', f.ir) + opcional('vINSS', f.inss) + opcional('vCSLL', f.csll)) : '') +
      montarIbsCbs(d),
  )

  const docRef = (d.documentosReferenciados ?? []).map((x) =>
    bloco(
      'infDocRef',
      x.chaveBpe
        ? t('chBPe', x.chaveBpe)
        : tx('nDoc', x.numero, 20) + tx('serie', x.serie, 3) + tx('subserie', x.subserie, 3) + t('dEmi', x.dataEmissao) + opcional('vDoc', x.valor),
    ),
  )
  const seguros = (d.seguros ?? []).map((s) => bloco('seg', t('respSeg', s.responsavel) + tx('xSeg', s.seguradora, 30) + tx('nApol', s.apolice, 20)))
  const gtves = (d.gtves ?? []).map((g) =>
    bloco('infGTVe', t('chCTe', g.chave) + g.componentes.map((c) => bloco('Comp', t('tpComp', c.tipo) + t('vComp', n2(c.valor)) + tx('xComp', c.nome, 15))).join('')),
  )
  const conteudo =
    d.tpCTe === '1'
      ? bloco('infCteComp', t('chCTe', d.chaveReferenciada))
      : bloco(
          'infCTeNorm',
          bloco('infServico', tx('xDescServ', d.servico?.descricao, 30) + (d.servico?.quantidade === undefined ? '' : bloco('infQ', t('qCarga', n4(d.servico.quantidade))))) +
            docRef.join('') +
            seguros.join('') +
            montarRodoOs(d.modal) +
            (d.tpCTe === '3' ? bloco('infCteSub', t('chCte', d.chaveReferenciada)) : '') +
            t('refCTeCanc', d.chaveCteCancelado) +
            gtves.join(''),
        )

  return montarProcCte(
    d,
    'cteOSProc',
    'CTeOS',
    ide +
      bloco('compl', tx('xObs', d.xObs, 2000)) +
      montarEmit(d) +
      (d.tomador ? bloco('toma', camposParticipante(d.tomador, 'enderToma', true)) : '') +
      bloco('vPrest', t('vTPrest', n2(d.vTPrest)) + t('vRec', n2(d.vRec)) + montarComponentes(d.componentes)) +
      imp +
      conteudo,
    ' versao="4.00"',
  )
}
