// ─────────────────────────────────────────────
// Schema da NFC-e (modelo 65): o da NF-e, com consumidor opcional e pagamento obrigatorio.
// tpNF, idDest, finNFe, indFinal e chaveReferenciada continuam aceitos so para treinar as
// rejeicoes 706, 707, 715, 716 e 708.
// ─────────────────────────────────────────────

import { z } from 'zod'
import { schemaParticipante } from '../../shared/schemas/comuns'
import { schemaCancelarNfe, schemaEmitirNfe } from '../nfe/nfe.schemas'

const valor = z.number().nonnegative().max(99999999999)

export const schemaEmitirNfce = schemaEmitirNfe.extend({
  naturezaOperacao: z.string().trim().min(1).max(60).default('VENDA AO CONSUMIDOR'),
  destinatario: schemaParticipante.partial({ nome: true }).optional().describe('Consumidor. Opcional ate R$ 10.000,00'),
  indPres: z.enum(['0', '1', '2', '3', '4', '5', '9']).default('1').describe('1 = operacao presencial'),
  pagamentos: z
    .array(
      z.object({
        meio: z
          .string()
          .regex(/^\d{2}$/)
          .describe('tPag: 01=Dinheiro 02=Cheque 03=Cartao de credito 04=Cartao de debito 05=Credito loja 10=Vale alimentacao 11=Vale refeicao 17=PIX 18=Transferencia'),
        descricao: z.string().trim().min(2).max(60).optional(),
        valor,
        cartao: z
          .object({
            integracao: z.enum(['1', '2']).default('2').describe('tpIntegra: 1 = integrado (TEF), 2 = nao integrado (POS)'),
            cnpj: z.string().optional().describe('CNPJ da instituicao de pagamento'),
            bandeira: z.string().regex(/^\d{2}$/).optional().describe('tBand: 01=Visa 02=Mastercard...'),
            autorizacao: z.string().trim().min(1).max(128).optional().describe('cAut'),
          })
          .optional()
          .describe('Obrigatorio para cartao e PIX'),
      }),
    )
    .min(1)
    .max(100),
  troco: valor.optional(),
  contingencia: z
    .object({
      dataHoraEntrada: z.string().datetime({ offset: true }).describe('dhCont: quando a loja entrou em contingencia'),
      justificativa: z.string().trim().min(15).max(256).describe('xJust da entrada em contingencia'),
    })
    .optional()
    .describe('Emissao em contingencia off-line (tpEmis 9), usada quando a SEFAZ esta fora do ar'),
})
export type DadosEmitirNfce = z.infer<typeof schemaEmitirNfce>

export const schemaCancelarSubstituicaoNfce = schemaCancelarNfe.extend({
  chaveSubstituta: z.string().min(44).describe('Chave da NFC-e emitida em contingencia que ficou no lugar da cancelada'),
})
export type DadosCancelarSubstituicaoNfce = z.infer<typeof schemaCancelarSubstituicaoNfce>
