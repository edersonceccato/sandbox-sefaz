// ─────────────────────────────────────────────
// Geracao de XML SIMULADO seguindo a nomenclatura de tags oficial
// de cada documento (versao simplificada - NAO e o XSD completo).
// Todo XML carrega o atributo tpAmb=2 (homologacao/treinamento) e um
// comentario de aviso deixando claro que nao tem valor fiscal.
// ─────────────────────────────────────────────

const AVISO_XML = '<!-- AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL - NAO TRANSMITIDO A SEFAZ/ANTT -->'

// Escapa caracteres especiais de XML.
function escapar(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// Monta uma tag simples <nome>conteudo</nome>. Ignora se conteudo for nulo.
function tag(nome: string, conteudo: unknown): string {
  if (conteudo === undefined || conteudo === null || conteudo === '') return ''
  return `<${nome}>${escapar(conteudo)}</${nome}>`
}

// ── NF-e (modelo 55) ──
export function montarXmlNfe(d: any): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
${AVISO_XML}
<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
  <infNFe Id="NFe${d.chaveAcesso}" versao="4.00">
    <ide>
      ${tag('cUF', d.cUF)}${tag('natOp', d.naturezaOperacao)}${tag('mod', '55')}${tag('serie', d.serie)}${tag('nNF', d.numero)}
      ${tag('finNFe', d.finNFe)}${tag('tpAmb', '2')}${tag('dhEmi', d.emitidoEm)}
    </ide>
    <emit>
      ${tag('CNPJ', d.emitenteCnpj)}${tag('xNome', d.emitenteNome)}
    </emit>
    <dest>
      ${tag(d.destinatarioDoc && d.destinatarioDoc.length === 14 ? 'CNPJ' : 'CPF', d.destinatarioDoc)}${tag('xNome', d.destinatarioNome)}
    </dest>
    <total>
      <ICMSTot>${tag('vNF', d.valorTotal)}</ICMSTot>
    </total>
    ${tag('infAdic', 'Documento emitido em ambiente de treinamento, sem valor fiscal')}
  </infNFe>
  <protNFe><infProt>${tag('chNFe', d.chaveAcesso)}${tag('nProt', d.protocolo)}${tag('cStat', d.cstat)}${tag('xMotivo', d.motivo)}</infProt></protNFe>
</NFe>`
}

// ── CT-e (modelo 57) ──
export function montarXmlCte(d: any): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
${AVISO_XML}
<CTe xmlns="http://www.portalfiscal.inf.br/cte">
  <infCte Id="CTe${d.chaveAcesso}" versao="4.00">
    <ide>
      ${tag('cUF', d.cUF)}${tag('mod', '57')}${tag('serie', d.serie)}${tag('nCT', d.numero)}
      ${tag('tpCTe', d.tpCTe)}${tag('tpServ', d.tpServico)}${tag('tpAmb', '2')}${tag('dhEmi', d.emitidoEm)}
    </ide>
    <emit>${tag('CNPJ', d.emitenteCnpj)}${tag('xNome', d.emitenteNome)}</emit>
    <rem>${tag('CNPJ', d.remetenteDoc)}${tag('xNome', d.remetenteNome)}</rem>
    <dest>${tag('CNPJ', d.destinatarioDoc)}${tag('xNome', d.destinatarioNome)}</dest>
    <vPrest>${tag('vTPrest', d.valorTotal)}</vPrest>
    ${d.chaveReferenciada ? `<infCteComp>${tag('chCTe', d.chaveReferenciada)}</infCteComp>` : ''}
    ${tag('infAdic', 'Documento emitido em ambiente de treinamento, sem valor fiscal')}
  </infCte>
  <protCTe><infProt>${tag('chCTe', d.chaveAcesso)}${tag('nProt', d.protocolo)}${tag('cStat', d.cstat)}${tag('xMotivo', d.motivo)}</infProt></protCTe>
</CTe>`
}

// ── MDF-e (modelo 58) ──
export function montarXmlMdfe(d: any): string {
  const docsVinculados = (d.vinculos ?? [])
    .map((v: any) => `      <${v.tipoDocumento === 'CTE' ? 'infCTe' : 'infNFe'}>${tag('chave', v.chaveDocumento)}</${v.tipoDocumento === 'CTE' ? 'infCTe' : 'infNFe'}>`)
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
${AVISO_XML}
<MDFe xmlns="http://www.portalfiscal.inf.br/mdfe">
  <infMDFe Id="MDFe${d.chaveAcesso}" versao="3.00">
    <ide>
      ${tag('cUF', d.cUF)}${tag('mod', '58')}${tag('serie', d.serie)}${tag('nMDF', d.numero)}
      ${tag('modal', d.modal ?? '1')}${tag('tpAmb', '2')}${tag('dhEmi', d.emitidoEm)}${tag('UFIni', d.ufInicio)}${tag('UFFim', d.ufFim)}
    </ide>
    <emit>${tag('CNPJ', d.emitenteCnpj)}${tag('xNome', d.emitenteNome)}</emit>
    <infDoc>
${docsVinculados}
    </infDoc>
    ${tag('infAdic', 'Documento emitido em ambiente de treinamento, sem valor fiscal')}
  </infMDFe>
  <protMDFe><infProt>${tag('chMDFe', d.chaveAcesso)}${tag('nProt', d.protocolo)}${tag('cStat', d.cstat)}${tag('xMotivo', d.motivo)}</infProt></protMDFe>
</MDFe>`
}

// ── NFS-e (padrao ABRASF) ──
export function montarXmlNfse(d: any): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
${AVISO_XML}
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      ${tag('Numero', d.numero)}${tag('CodigoVerificacao', d.codigoVerificacao)}${tag('DataEmissao', d.emitidoEm)}
      <PrestadorServico>
        <IdentificacaoPrestador>${tag('Cnpj', d.emitenteCnpj)}${tag('InscricaoMunicipal', d.inscricaoMunicipal)}</IdentificacaoPrestador>
        ${tag('RazaoSocial', d.emitenteNome)}
      </PrestadorServico>
      <TomadorServico>
        <IdentificacaoTomador>${tag('CpfCnpj', d.destinatarioDoc)}</IdentificacaoTomador>
        ${tag('RazaoSocial', d.destinatarioNome)}
      </TomadorServico>
      <Servico>
        ${tag('ItemListaServico', d.itemListaServico)}${tag('Discriminacao', d.discriminacao)}${tag('Aliquota', d.aliquota)}
        <Valores>${tag('ValorServicos', d.valorTotal)}${tag('CodigoMunicipio', d.codigoMunicipio)}</Valores>
      </Servico>
    </InfNfse>
  </Nfse>
</CompNfse>`
}

// ── CIOT (ANTT) - XML simulado ──
export function montarXmlCiot(d: any): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
${AVISO_XML}
<OperacaoTransporte>
  ${tag('CIOT', d.chaveAcesso)}${tag('DataRegistro', d.emitidoEm)}${tag('InicioViagem', d.inicioViagem)}
  <Contratante>${tag('CpfCnpj', d.emitenteCnpj)}${tag('Nome', d.contratanteNome)}</Contratante>
  <Contratado>${tag('CpfCnpj', d.destinatarioDoc)}${tag('Nome', d.contratadoNome)}</Contratado>
  <Veiculo>${tag('Placa', d.placaVeiculo)}</Veiculo>
  <Carga>${tag('Origem', d.origem)}${tag('Destino', d.destino)}${tag('PesoKg', d.pesoKg)}</Carga>
  <Frete>${tag('Valor', d.valorTotal)}${tag('FormaPagamento', d.formaPagamento)}</Frete>
  ${tag('Observacao', 'Registro em ambiente de treinamento, sem valor fiscal/legal')}
</OperacaoTransporte>`
}

// ── Vale-Pedagio Obrigatorio (ANTT) - XML simulado ──
export function montarXmlValePedagio(d: any): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
${AVISO_XML}
<ValePedagioObrigatorio>
  ${tag('Codigo', d.chaveAcesso)}${tag('DataEmissao', d.emitidoEm)}
  <Contratante>${tag('Cnpj', d.emitenteCnpj)}${tag('Nome', d.contratanteNome)}</Contratante>
  <Transportador>${tag('CpfCnpj', d.destinatarioDoc)}${tag('Nome', d.transportadorNome)}</Transportador>
  <Veiculo>${tag('Placa', d.placaVeiculo)}${tag('Eixos', d.eixos)}</Veiculo>
  <Rota>${tag('Origem', d.origem)}${tag('Destino', d.destino)}</Rota>
  ${tag('Valor', d.valorTotal)}${tag('FormaPagamento', d.formaPagamento)}
  ${tag('Observacao', 'Emitido em ambiente de treinamento, sem valor fiscal/legal')}
</ValePedagioObrigatorio>`
}
