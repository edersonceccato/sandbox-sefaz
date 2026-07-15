// ─────────────────────────────────────────────
// Schemas de validacao estrutural da NFS-e (padrao NACIONAL) - Zod.
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'

export const schemaEmitirNfse = z.object({
  prestador: schemaParticipante.extend({
    inscricaoMunicipal: z.string().optional(),
    optanteSimples: z.boolean().optional(),
  }),
  tomador: schemaParticipante,
  // Municipio de emissao/incidencia
  municipio: z.string().min(1), // nome (ex.: "Itajai")
  codMunicipio: z.string().min(1), // IBGE (ex.: "4208203")
  competencia: z.string().optional(), // AAAA-MM-DD (default: hoje)
  serieDps: z.string().optional(),
  servico: z.object({
    codTribNacional: z.string().min(1), // cTribNac (ex.: "160201")
    descricaoTributacao: z.string().optional(),
    descricao: z.string().min(1),
    codMunPrestacao: z.string().optional(),
  }),
  valores: z.object({
    valorServico: z.number().positive(),
    aliquota: z.number().nonnegative().default(0),
    issRetido: z.boolean().optional(),
  }),
  _simular: z.string().optional(),
})
export type DadosEmitirNfse = z.infer<typeof schemaEmitirNfse>

export const schemaCancelarNfse = z.object({
  chaveAcesso: z.string().min(1), // chave de 50 digitos OU "numero-codigoVerificacao"
  justificativa: z.string().optional(),
  _simular: z.string().optional(),
})
export type DadosCancelarNfse = z.infer<typeof schemaCancelarNfse>
