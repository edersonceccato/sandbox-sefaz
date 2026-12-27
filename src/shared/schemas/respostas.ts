// ─────────────────────────────────────────────
// Schemas (Zod) das RESPOSTAS da API.
// Existem para DOCUMENTAR o contrato no Swagger/OpenAPI: cada rota declara
// o que devolve em cada status, e o Swagger UI mostra o corpo esperado.
// Nao sao usados para serializar (ver o comentario do serializer em app.ts),
// entao nenhum campo e removido da resposta real.
// ─────────────────────────────────────────────

import { z } from 'zod'

// Marca um schema como "somente documental": o tipo de ENTRADA vira unknown
// (assim o TypeScript aceita devolver o objeto cru do Prisma, com Date e
// Decimal), mas o JSON Schema publicado no Swagger continua completo.
function documental<S extends z.ZodTypeAny>(schema: S) {
  return z.preprocess((valor) => valor, schema)
}

// ── Links dos arquivos gerados ──
// Vao em toda emissao/cancelamento bem-sucedido para o ERP conseguir
// baixar/abrir o que foi gerado sem precisar montar a URL na mao.
export const schemaLinksArquivos = z
  .object({
    visualizar: z.string().describe('Pagina HTML de preview: PDF embutido + XML + botoes de download'),
    pdf: z.string().describe('Abre o PDF no navegador. Acrescente ?download=1 para forcar o download'),
    xml: z.string().describe('Baixa o XML (ou o JSON de integracao, no caso de CIOT e Vale-Pedagio)'),
    evento: z.string().optional().describe('XML do evento de cancelamento/encerramento (so existe depois do evento)'),
  })
  .describe('URLs prontas para baixar/visualizar os arquivos deste documento')

// ── Resposta de emissao ──
// ATENCAO: rejeicao fiscal NAO e erro HTTP. Volta 200 com sucesso=false,
// exatamente como os webservices reais respondem (cStat + xMotivo).
export const schemaRespostaEmissao = z
  .object({
    sucesso: z.boolean().describe('true = documento autorizado/gerado. false = REJEITADO pelo emissor (o cStat explica o motivo)'),
    cstat: z.string().describe('Codigo de status real do documento (cStat da SEFAZ, E-code da NFS-e, CIOT-xxx, VP-xxx)'),
    mensagem: z.string().describe('Mensagem oficial correspondente ao codigo (xMotivo)'),
    documentoId: z.string().uuid().optional().describe('Id interno do documento no sandbox'),
    chaveAcesso: z
      .string()
      .optional()
      .describe('Chave de acesso de 44 digitos (NF-e/CT-e/MDF-e) ou identificador proprio (CIOT, codigo do Vale-Pedagio, chave da NFS-e)'),
    protocolo: z.string().optional().describe('Numero do protocolo de autorizacao simulado'),
    xml: z
      .string()
      .optional()
      .describe('XML completo no layout oficial (nfeProc/cteProc/mdfeProc/NFSe). No CIOT e no Vale-Pedagio vem o JSON de integracao da ANTT'),
    pdfBase64: z.string().optional().describe('Representacao grafica (DANFE/DACTE/DAMDFE/DANFSe/comprovante) em PDF codificado em base64'),
    dados: z.record(z.any()).optional().describe('Campos extras do documento (ex.: verificador e senha do CIOT, nNFSe e nDPS da NFS-e)'),
    arquivos: schemaLinksArquivos.optional(),
    aviso: z.string().describe('Marca d agua textual do ambiente de treinamento'),
  })
  .describe('Retorno da emissao. Rejeicao fiscal tambem volta com HTTP 200, mas com sucesso=false')

// ── Resposta de cancelamento / encerramento ──
export const schemaRespostaCancelamento = z
  .object({
    sucesso: z.boolean().describe('true = evento homologado. false = rejeitado (prazo, dependencia, justificativa, etc.)'),
    cstat: z.string().describe('Codigo real do evento (ex.: 101 cancelamento homologado, 132 encerramento homologado)'),
    mensagem: z.string().describe('Mensagem oficial correspondente ao codigo'),
    protocolo: z.string().optional().describe('Protocolo do evento registrado'),
    arquivos: schemaLinksArquivos.optional(),
    aviso: z.string().describe('Marca d agua textual do ambiente de treinamento'),
  })
  .describe('Retorno do evento. Rejeicao tambem volta com HTTP 200, mas com sucesso=false')

// ── Resposta dos demais eventos (carta de correcao, entrega, condutor...) ──
export const schemaRespostaEvento = schemaRespostaCancelamento
  .extend({
    tpEvento: z.string().optional().describe('Tipo do evento (ex.: 110110 = carta de correcao)'),
    nSeqEvento: z.number().int().optional().describe('Sequencia do evento, por tipo'),
    xml: z.string().optional().describe('XML do evento registrado'),
  })
  .describe('Retorno do evento. Rejeicao tambem volta com HTTP 200, mas com sucesso=false')

// Evento guardado (GET /documentos/{chave}/eventos).
export const schemaEvento = documental(
  z.object({
    id: z.string().uuid(),
    tpEvento: z.string(),
    descricao: z.string(),
    sequencia: z.number().int().describe('nSeqEvento'),
    protocolo: z.string(),
    cstat: z.string(),
    xml: z.string().nullable(),
    dados: z.any().describe('Payload recebido'),
    criadoEm: z.string().datetime(),
  }),
)

// ── Erros ESTRUTURAIS (payload malformado, rota, rate limit) ──
export const schemaErro = z
  .object({
    message: z.string().describe('Descricao do erro'),
    errors: z
      .array(z.object({ campo: z.string(), mensagem: z.string() }))
      .optional()
      .describe('Lista de campos reprovados na validacao estrutural'),
  })
  .describe('Erro estrutural. Nao confundir com rejeicao fiscal (que volta 200 com sucesso=false)')

// ── Documento guardado no sandbox (usado nas rotas de consulta) ──
export const schemaDocumentoVinculado = z.object({
  id: z.string().uuid(),
  mdfeId: z.string().uuid().describe('Id do MDF-e que transporta o documento'),
  tipoDocumento: z.string().describe('CTE | NFE'),
  chaveDocumento: z.string().describe('Chave de 44 digitos do CT-e/NF-e transportado'),
  criadoEm: z.string().datetime(),
})

export const schemaDocumento = documental(
  z
    .object({
      id: z.string().uuid(),
      tipo: z.enum(['NFE', 'NFCE', 'CTE', 'CTEOS', 'MDFE', 'NFSE', 'CIOT', 'VALEPEDAGIO']).describe('Tipo do documento'),
      chaveAcesso: z.string().nullable().describe('Chave de 44 digitos ou identificador proprio'),
      numero: z.string().nullable(),
      serie: z.string().nullable(),
      status: z.enum(['AUTORIZADO', 'CANCELADO', 'ENCERRADO', 'REJEITADO']).describe('Situacao atual no sandbox'),
      cstat: z.string().describe('Ultimo codigo de status aplicado ao documento'),
      motivo: z.string().describe('Mensagem oficial do ultimo codigo'),
      protocolo: z.string().nullable().describe('Protocolo da autorizacao'),
      finNFe: z.string().nullable().describe('NF-e: 1=Normal 2=Complementar 3=Ajuste 4=Devolucao'),
      tpCTe: z.string().nullable().describe('CT-e: 0=Normal 1=Complemento 2=Anulacao 3=Substituto'),
      tpServico: z.string().nullable().describe('CT-e: 0=Normal 1=Subcontratacao 2=Redespacho 3=Redesp. Intermediario 4=Multimodal'),
      emitenteCnpj: z.string().nullable(),
      destinatarioDoc: z.string().nullable(),
      valorTotal: z.union([z.string(), z.number()]).nullable().describe('Valor total (decimal, serializado como string)'),
      xml: z.string().nullable().describe('XML/JSON completo do documento'),
      pdfBase64: z.string().nullable().describe('PDF em base64'),
      xmlEvento: z.string().nullable().describe('XML do evento de cancelamento/encerramento'),
      protocoloCancelamento: z.string().nullable(),
      payload: z.any().describe('Payload original recebido na emissao (auditoria/treinamento)'),
      emitidoEm: z.string().datetime(),
      canceladoEm: z.string().datetime().nullable(),
      encerradoEm: z.string().datetime().nullable(),
      inicioViagem: z.string().datetime().nullable().describe('CIOT/MDF-e: base do calculo do prazo de cancelamento'),
      justificativaCancelamento: z.string().nullable(),
      criadoEm: z.string().datetime(),
      atualizadoEm: z.string().datetime(),
      vinculos: z.array(schemaDocumentoVinculado).describe('CT-e/NF-e transportados (preenchido quando o documento e um MDF-e)'),
    })
    .describe('Documento como esta guardado na base do sandbox'),
)

// ── Codigo do catalogo ──
export const schemaCodigoCatalogo = z.object({
  cstat: z.string().describe('O proprio codigo'),
  mensagem: z.string().describe('Mensagem oficial'),
  sucesso: z.boolean().describe('false quando o codigo e uma rejeicao/denegacao'),
})
