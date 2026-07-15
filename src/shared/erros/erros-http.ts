// ─────────────────────────────────────────────
// Erros HTTP padronizados.
// Usados apenas para falhas ESTRUTURAIS (payload malformado, rota, etc.).
// As rejeicoes FISCAIS (cStat) NAO sao erros HTTP: elas voltam com
// status 200 e { sucesso: false, cstat, mensagem }, imitando o
// comportamento real dos webservices da SEFAZ/ANTT.
// ─────────────────────────────────────────────

export class ErroHttp extends Error {
  statusCode: number
  constructor(statusCode: number, mensagem: string) {
    super(mensagem)
    this.statusCode = statusCode
  }
}

export class BadRequest extends ErroHttp {
  constructor(mensagem = 'Dados invalidos') {
    super(400, mensagem)
  }
}

export class NaoEncontrado extends ErroHttp {
  constructor(mensagem = 'Recurso nao encontrado') {
    super(404, mensagem)
  }
}
