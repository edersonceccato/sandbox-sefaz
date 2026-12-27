// ─────────────────────────────────────────────
// CIOT e Vale-Pedagio nao possuem XML/PDF oficiais da SEFAZ. Na pratica,
// as integradoras habilitadas pela ANTT trocam JSON. Aqui reproduzimos o
// formato de RETORNO real (baseado nos exemplos de integracao), que o ERP
// salva como "documento" do CIOT/VPO. Tudo em ambiente de treinamento.
// ─────────────────────────────────────────────

export interface DadosRetornoCiot {
  idViagem: number
  ciot: string
  verificador: string
  senha: string
  dataDeclaracao: string
  numeroDocumento?: string
  tipoCarga?: number
  tipoOperacao: number
  distancia?: number
  aviso?: string
}

// Monta o JSON de retorno do CIOT no formato da integradora ANTT.
export function montarRetornoCiot(d: DadosRetornoCiot): string {
  const objeto = {
    Sucesso: true,
    Mensagem: null,
    Objeto: {
      IdViagem: d.idViagem,
      NumeroDocumento: d.numeroDocumento ?? null,
      Eventos: [],
      CIOT: {
        Resultado: 0,
        Declarado: true,
        Mensagem: d.aviso ?? 'ANTT: Dados cadastrados com sucesso.',
        Dados: {
          Ciot: d.ciot,
          Verificador: d.verificador,
          Senha: d.senha,
          EmContigencia: false,
          DataDeclaracao: d.dataDeclaracao,
          AvisoTransportador: d.aviso ?? 'ANTT: Dados cadastrados com sucesso.',
        },
        DadosAntt: {
          TipoCarga: d.tipoCarga ?? 5,
          TipoOperacao: d.tipoOperacao,
          DistanciaPercorrida: d.distancia ?? 0,
        },
      },
      Pedagio: { Status: 2, Mensagem: null, Valor: null },
      Avisos: null,
    },
    Faults: null,
    _aviso: 'AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL/LEGAL - NAO TRANSMITIDO A ANTT',
  }
  return JSON.stringify(objeto, null, 2)
}

// Retorno do encerramento e da retificacao, no leiaute de saida do DCS da ANTT
// (servicos 05 e 06). 110 e o codigo oficial de sucesso.
export function montarRetornoEventoCiot(d: { ciotComVerificador: string; campoData: 'DataEncerramento' | 'DataRetificacao'; dataHora: string; protocolo: string }): string {
  return JSON.stringify(
    {
      CodigoIdentificacaoOperacao: d.ciotComVerificador,
      [d.campoData]: d.dataHora,
      Protocolo: d.protocolo,
      Codigo: '110',
      Mensagem: 'Dados inseridos com sucesso!',
      _aviso: 'AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL/LEGAL - NAO TRANSMITIDO A ANTT',
    },
    null,
    2,
  )
}

export interface DadosRetornoVpo {
  idViagem: number
  valor: number
  protocoloValePedagio: string
  protocoloRequisicao: number
  protocoloProcessamento: number
  cnpjFornecedor: string
  numeroDocumento?: string
}

// Monta o JSON de retorno do Vale-Pedagio Obrigatorio (VPO).
export function montarRetornoVpo(d: DadosRetornoVpo): string {
  const objeto = {
    Sucesso: true,
    Mensagem: null,
    Objeto: {
      IdViagem: d.idViagem,
      NumeroDocumento: d.numeroDocumento ?? null,
      Eventos: [],
      CIOT: { Resultado: 3, Declarado: false, Mensagem: 'CIOT nao processado nesta operacao.', Dados: null },
      Pedagio: {
        Status: 4,
        Mensagem: 'Sucesso',
        Valor: Number(d.valor.toFixed(2)),
        ProtocoloRequisicao: d.protocoloRequisicao,
        ProtocoloProcessamento: d.protocoloProcessamento,
        ProtocoloValePedagio: d.protocoloValePedagio,
        ProtocoloEnvioValePedagio: d.protocoloValePedagio,
        CnpjFornecedor: d.cnpjFornecedor,
      },
      Avisos: null,
    },
    Faults: null,
    _aviso: 'AMBIENTE DE TREINAMENTO - SEM VALOR FISCAL/LEGAL - NAO TRANSMITIDO A ANTT',
  }
  return JSON.stringify(objeto, null, 2)
}
