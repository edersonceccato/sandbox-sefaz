// ─────────────────────────────────────────────
// Schemas de validacao estrutural do MDF-e (Zod) - formato rico.
// Vincula os CT-e/NF-e transportados e carrega dados de veiculo,
// condutor, CIOT, vale-pedagio e seguros (como no MDF-e real).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'

export const schemaEmitirMdfe = z.object({
  emitente: schemaParticipante,
  serie: z.union([z.string(), z.number()]).default('1'),
  // Opcional: se nao informado, o servidor atribui o proximo numero (auto-incremento).
  numero: z.union([z.string(), z.number()]).optional(),
  modal: z.enum(['1', '2', '3', '4']).default('1'), // 1=Rodoviario 2=Aereo 3=Aquaviario 4=Ferroviario
  ufInicio: z.string().length(2),
  ufFim: z.string().length(2),
  municipioCarregamento: z.object({ codMunicipio: z.string().optional(), municipio: z.string().optional() }).optional(),
  percurso: z.array(z.string().length(2)).optional(), // UFs de percurso
  // Documentos transportados (pelo menos 1).
  documentos: z
    .array(
      z.object({
        tipo: z.enum(['CTE', 'NFE']),
        chave: z.string().min(44),
        codMunDescarga: z.string().optional(),
        municipioDescarga: z.string().optional(),
      }),
    )
    .default([]),
  veiculo: z
    .object({
      placa: z.string().optional(),
      renavam: z.string().optional(),
      tara: z.number().optional(),
      uf: z.string().length(2).optional(),
      condutor: z.object({ nome: z.string().optional(), cpf: z.string().optional() }).optional(),
      proprietario: z
        .object({ documento: z.string().optional(), rntrc: z.string().optional(), nome: z.string().optional(), ie: z.string().optional(), uf: z.string().optional() })
        .optional(),
    })
    .optional(),
  rntrc: z.string().optional(),
  // Vinculo com um CIOT/Vale-Pedagio JA EMITIDOS neste sandbox: informe o
  // numero do CIOT / codigo do VPO. O service busca no banco e preenche os
  // grupos infANTT (infCIOT / valePed). Se nao referenciar, sai EM BRANCO.
  ciotRef: z.string().optional(),
  valePedagioRef: z.string().optional(),
  // Preenchimento manual (avancado) - so use se nao quiser referenciar.
  ciot: z.string().optional(),
  valePedagio: z
    .object({ cnpjFornecedor: z.string().optional(), cnpjPagador: z.string().optional(), numeroCompra: z.string().optional(), valor: z.number().optional(), categoria: z.string().optional() })
    .optional(),
  contratante: z.object({ nome: z.string().optional(), documento: z.string().optional() }).optional(),
  seguros: z.array(z.object({ seguradora: z.string().optional(), cnpj: z.string().optional(), apolice: z.string().optional(), averbacao: z.string().optional() })).optional(),
  produtoPredominante: z.string().optional(),
  ncm: z.string().optional(),
  valorCarga: z.number().optional(),
  pesoKg: z.number().optional(),
  inicioViagem: z.string().datetime().optional(),
  observacoes: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosEmitirMdfe = z.infer<typeof schemaEmitirMdfe>

export const schemaCancelarMdfe = z.object({
  chaveAcesso: z.string().min(44),
  justificativa: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosCancelarMdfe = z.infer<typeof schemaCancelarMdfe>

export const schemaEncerrarMdfe = z.object({
  chaveAcesso: z.string().min(44),
  ufEncerramento: z.string().length(2).optional(),
  municipioEncerramento: z.string().optional(),
  _simular: z.union([z.string(), z.number()]).optional(),
})
export type DadosEncerrarMdfe = z.infer<typeof schemaEncerrarMdfe>
