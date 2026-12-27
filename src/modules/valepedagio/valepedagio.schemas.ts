// ─────────────────────────────────────────────
// Schemas de validacao estrutural do Vale-Pedagio Obrigatorio (ANTT).
// ─────────────────────────────────────────────

import { z } from 'zod'
import { cnpjValido, somenteDigitos } from '../../shared/utils/validadores'

export const schemaEmitirVp = z.object({
  contratante: z.object({
    cnpj: z.string().min(11), // embarcador/contratante
    nome: z.string().trim().min(1),
  }),
  transportador: z.object({
    documento: z.string().min(11),
    nome: z.string().trim().min(1),
  }),
  veiculo: z.object({
    // Normaliza (maiusculas, sem hifen/espaco) e exige o padrao antigo ou
    // Mercosul. Placa vazia ou eixos=0 -> rejeicao VP-104.
    placa: z
      .string()
      .transform((p) => p.toUpperCase().replace(/[^A-Z0-9]/g, ''))
      .refine((p) => p === '' || /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p), 'Placa fora do padrao AAA9999 ou AAA9A99'),
    eixos: z.number().int().nonnegative(),
  }),
  rota: z.object({
    // Vazios -> rejeicao VP-105.
    origem: z.string().trim(),
    destino: z.string().trim(),
  }),
  valor: z.number().nonnegative().max(9_999_999_999_999.99), // vValePed do MDF-e (13,2)
  // Modelo de fornecimento: TAG, OCR ou LEITURA DE PLACA. Qualquer outro
  // (especie, cartao, cupom...) -> rejeicao VP-103.
  formaPagamento: z.string().trim().min(1),
  // Fornecedor habilitado. O padrao e um CNPJ FICTICIO (nao e empresa real) e
  // vale para o JSON, o PDF e o MDF-e, onde o CNPJForn e obrigatorio.
  cnpjFornecedor: z.string().default('99999999000191').refine(cnpjValido, 'CNPJ do fornecedor invalido').transform(somenteDigitos),
  // Deve ser fornecido ate o embarque. Se informado e ja passou -> rejeita.
  dataEmbarque: z.string().datetime({ offset: true }).optional(),
  _simular: z.string().optional(),
})
export type DadosEmitirVp = z.infer<typeof schemaEmitirVp>

export const schemaCancelarVp = z.object({
  codigo: z.string().min(1),
  justificativa: z.string().optional(),
  _simular: z.string().optional(),
})
export type DadosCancelarVp = z.infer<typeof schemaCancelarVp>
