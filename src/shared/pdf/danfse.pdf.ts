// ─────────────────────────────────────────────
// DANFSe v1.0 - Documento Auxiliar da NFS-e (PADRAO NACIONAL).
// Layout espelhado do DANFSe real (chave, numero/competencia/emissao,
// emitente/prestador, tomador, servico prestado, tributacao municipal e
// federal, valor total). pdfmake + marca d'agua de treinamento.
// ─────────────────────────────────────────────

import { gerarPdfBase64, campo, layoutCaixa, tituloSecao } from './base-pdf'
import { fmtDoc, fmtCep, fmtReal, enderecoLinha } from './formatar'
import { qrSvg } from './codigos-visuais'
import { DadosNfseXml } from '../xml/nfse.xml'

export function gerarDanfse(d: DadosNfseXml): Promise<string> {
  const qr = qrSvg(`https://www.nfse.gov.br/consulta?chave=${d.chaveNfse}&tpAmb=2`, 70)

  const content: any[] = [
    // ── Cabecalho ──
    {
      table: {
        widths: ['*', 70],
        body: [
          [
            {
              stack: [
                { text: 'DANFSe v1.0', bold: true, fontSize: 12, alignment: 'center' },
                { text: 'Documento Auxiliar da NFS-e', fontSize: 7, alignment: 'center' },
                { text: `MUNICIPIO DE ${(d.localEmissao ?? '-').toUpperCase()}`, fontSize: 8, alignment: 'center', bold: true },
              ],
            },
            { svg: qr, width: 70, alignment: 'center' },
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Chave ──
    {
      table: { widths: ['*'], body: [[campo('CHAVE DE ACESSO DA NFS-e', d.chaveNfse)]] },
      layout: layoutCaixa,
    },

    // ── Numeros / datas ──
    {
      table: {
        widths: ['*', '*', '*'],
        body: [
          [
            campo('NUMERO DA NFS-e', d.nNFSe),
            campo('COMPETENCIA', d.competencia),
            campo('DATA/HORA EMISSAO NFS-e', d.dhEmiNfse.replace('T', ' ').slice(0, 19)),
          ],
          [
            campo('NUMERO DA DPS', d.nDPS),
            campo('SERIE DA DPS', d.serie ?? '1'),
            campo('DATA/HORA EMISSAO DPS', d.dhEmiDps.replace('T', ' ').slice(0, 19)),
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Prestador (emitente) ──
    tituloSecao('EMITENTE DA NFS-e (PRESTADOR DO SERVICO)'),
    {
      table: {
        widths: ['*', '*', '*'],
        body: [
          [campo('CNPJ / CPF', fmtDoc(d.prestador.cnpj ?? d.prestador.cpf)), campo('INSCRICAO MUNICIPAL', d.prestador.im), campo('TELEFONE', d.prestador.fone)],
          [campo('NOME / RAZAO SOCIAL', d.prestador.nome, 2), {}, campo('E-MAIL', d.prestador.email)],
          [campo('ENDERECO', enderecoLinha(d.prestador.endereco), 2), {}, campo('CEP', fmtCep(d.prestador.endereco?.cep))],
          [campo('SIMPLES NACIONAL', d.prestador.optanteSimples === '1' ? 'Optante' : 'Nao optante'), campo('MUNICIPIO', d.prestador.endereco ? `${d.localEmissao ?? '-'}` : '-'), campo('UF', d.prestador.endereco?.uf)],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Tomador ──
    tituloSecao('TOMADOR DO SERVICO'),
    {
      table: {
        widths: ['*', '*', '*'],
        body: [
          [campo('CNPJ / CPF', fmtDoc(d.tomador.cnpj ?? d.tomador.cpf)), campo('NOME / RAZAO SOCIAL', d.tomador.nome, 2), {}],
          [campo('ENDERECO', enderecoLinha(d.tomador.endereco), 2), {}, campo('CEP', fmtCep(d.tomador.endereco?.cep))],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Servico prestado ──
    tituloSecao('SERVICO PRESTADO'),
    {
      table: {
        widths: ['*', '*'],
        body: [
          [campo('CODIGO DE TRIBUTACAO NACIONAL', `${d.servico.codTribNacional ?? '-'} - ${d.descTribNac ?? ''}`.trim()), campo('LOCAL DA PRESTACAO', d.localPrestacao ?? d.localEmissao)],
          [campo('DESCRICAO DO SERVICO', d.servico.descricao, 2), {}],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Tributacao ──
    tituloSecao('TRIBUTACAO'),
    {
      table: {
        widths: ['*', '*', '*', '*'],
        body: [
          [
            campo('BC ISSQN', `R$ ${fmtReal(d.valores.vBC ?? d.valores.valorServico)}`),
            campo('ALIQUOTA APLICADA', `${fmtReal(d.valores.aliquota)} %`),
            campo('ISSQN RETIDO', d.valores.issRetido ? 'Sim' : 'Nao'),
            campo('ISSQN APURADO', `R$ ${fmtReal(d.valores.vISSQN ?? 0)}`),
          ],
        ],
      },
      layout: layoutCaixa,
    },

    // ── Valor total ──
    tituloSecao('VALOR TOTAL DA NFS-e'),
    {
      table: {
        widths: ['*', '*', '*'],
        body: [
          [
            campo('VALOR DO SERVICO', `R$ ${fmtReal(d.valores.valorServico)}`),
            campo('ISSQN', `R$ ${fmtReal(d.valores.vISSQN ?? 0)}`),
            { stack: [{ text: 'VALOR LIQUIDO DA NFS-e', fontSize: 5, color: '#555' }, { text: `R$ ${fmtReal(d.valores.vLiquido ?? d.valores.valorServico)}`, fontSize: 10, bold: true }] },
          ],
        ],
      },
      layout: layoutCaixa,
    },
  ]

  return gerarPdfBase64({ content })
}
