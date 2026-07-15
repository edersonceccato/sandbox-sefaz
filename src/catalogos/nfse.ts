// ─────────────────────────────────────────────
// Catalogo de codigos da NFS-e - AMBIENTE DE TREINAMENTO
//
// ATENCAO / APROXIMACAO: nao existe tabela NACIONAL unica de codigos
// de erro para NFS-e. Cada prefeitura define a sua. Este catalogo segue
// o padrao ABRASF (o mais adotado no pais), com os codigos da serie "E"
// (erro) e "L" (alerta). Como o texto exato varia por municipio, tratamos
// isto como APROXIMACAO documentada.
//
// Os codigos "A000"/"A001" (sucesso de emissao/cancelamento) sao marcadores
// PROPRIOS DESTE SANDBOX: o padrao ABRASF nao usa codigo numerico de
// sucesso (retorna o XML da CompNfse). Foram criados so para dar uma
// resposta uniforme no treinamento.
// ─────────────────────────────────────────────

import { montarCatalogo } from './tipos'

const MAPA_NFSE: Record<string, string> = {
  // Marcadores de sucesso proprios do sandbox (nao fazem parte do ABRASF)
  'A000': 'NFS-e gerada com sucesso',
  'A001': 'Cancelamento de NFS-e homologado',

  // Erros padrao ABRASF (serie E) - aproximacao
  'E001': 'CNPJ do prestador invalido',
  'E002': 'Mes de competencia superior ao de emissao do RPS ou da Nota',
  'E003': 'Tipo/natureza da operacao nao informado',
  'E004': 'Inscricao municipal do prestador nao informada',
  'E010': 'RPS ja convertido em NFS-e (duplicidade)',
  'E013': 'CPF/CNPJ do tomador invalido',
  'E018': 'Valor do servico deve ser maior que R$ 0,00',
  'E031': 'Item da lista de servico (LC 116) nao informado',
  'E037': 'Aliquota de ISS invalida',
  'E059': 'Discriminacao do servico nao informada',
  'E091': 'Prestador de servico nao cadastrado no municipio',
  'E100': 'Data de emissao do RPS invalida',
  'E145': 'NFS-e ja cancelada',
  'E160': 'Prazo para cancelamento da NFS-e expirado',
  'E161': 'NFS-e nao encontrada na base do municipio',
  'E162': 'Justificativa de cancelamento nao informada',

  // Alertas padrao ABRASF (serie L)
  'L001': 'NFS-e gerada com alerta',
}

export const CATALOGO_NFSE = montarCatalogo(MAPA_NFSE)

// Codigos-chave usados nas regras de negocio da NFS-e.
export const CODIGOS_NFSE = {
  GERADA: 'A000',
  CANCELAMENTO_HOMOLOGADO: 'A001',
  CNPJ_PRESTADOR_INVALIDO: 'E001',
  DOC_TOMADOR_INVALIDO: 'E013',
  VALOR_INVALIDO: 'E018',
  ITEM_SERVICO_NAO_INFORMADO: 'E031',
  DISCRIMINACAO_NAO_INFORMADA: 'E059',
  JA_CANCELADA: 'E145',
  PRAZO_CANCELAMENTO_EXCEDIDO: 'E160',
  NAO_ENCONTRADA: 'E161',
  JUSTIFICATIVA_OBRIGATORIA: 'E162',
} as const
