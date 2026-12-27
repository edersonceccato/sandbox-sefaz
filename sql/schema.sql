-- ─────────────────────────────────────────────
-- Schema SQL do Sandbox SEFAZ/ANTT (TREINAMENTO)
-- Equivalente ao schema.prisma. Use este arquivo caso
-- prefira criar as tabelas manualmente em vez de rodar
-- as migracoes do Prisma (prisma migrate deploy).
-- Banco alvo: PostgreSQL.
-- ─────────────────────────────────────────────

-- Tabela principal: guarda todos os tipos de documento.
CREATE TABLE IF NOT EXISTS documentos (
    id                          TEXT PRIMARY KEY,
    tipo                        TEXT NOT NULL,               -- NFE | CTE | MDFE | NFSE | CIOT | VALEPEDAGIO
    "chaveAcesso"               TEXT UNIQUE,                 -- 44 digitos ou identificador proprio
    numero                      TEXT,
    serie                       TEXT,
    status                      TEXT NOT NULL,               -- AUTORIZADO | CANCELADO | ENCERRADO | REJEITADO
    cstat                       TEXT NOT NULL,               -- codigo do catalogo real
    motivo                      TEXT NOT NULL,
    protocolo                   TEXT,
    "finNFe"                    TEXT,                        -- NF-e finalidade
    "tpCTe"                     TEXT,                        -- CT-e tipo
    "tpServico"                 TEXT,                        -- CT-e tipo de servico
    "emitenteCnpj"              TEXT,
    "destinatarioDoc"           TEXT,
    "valorTotal"                NUMERIC(15,2),
    xml                         TEXT,
    "pdfBase64"                 TEXT,
    "xmlEvento"                 TEXT,
    "protocoloCancelamento"     TEXT,
    payload                     JSONB NOT NULL,
    "emitidoEm"                 TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceladoEm"               TIMESTAMP(3),
    "encerradoEm"               TIMESTAMP(3),
    "inicioViagem"              TIMESTAMP(3),
    "justificativaCancelamento" TEXT,
    "criadoEm"                  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_documentos_tipo_status ON documentos (tipo, status);
CREATE INDEX IF NOT EXISTS idx_documentos_emitente ON documentos ("emitenteCnpj");

-- Vinculo MDF-e -> CT-e/NF-e transportados.
CREATE TABLE IF NOT EXISTS documentos_vinculados (
    id               TEXT PRIMARY KEY,
    "mdfeId"         TEXT NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
    "tipoDocumento"  TEXT NOT NULL,        -- CTE | NFE
    "chaveDocumento" TEXT NOT NULL,        -- chave de 44 digitos do documento transportado
    "criadoEm"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_vinculados_chave ON documentos_vinculados ("chaveDocumento");

-- Sequencia de numeracao dos documentos (auto-incremento no servidor).
CREATE TABLE IF NOT EXISTS contadores (
    id             TEXT PRIMARY KEY,
    chave          TEXT NOT NULL UNIQUE,   -- ex.: "CTE|1|11222333000181"
    valor          INTEGER NOT NULL DEFAULT 0,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Eventos do documento (carta de correcao, comprovante de entrega, condutor...).
CREATE TABLE IF NOT EXISTS documentos_eventos (
    id            TEXT PRIMARY KEY,
    "documentoId" TEXT NOT NULL REFERENCES documentos(id) ON DELETE CASCADE,
    "tpEvento"    TEXT NOT NULL,        -- ex.: 110110
    descricao     TEXT NOT NULL,
    sequencia     INTEGER NOT NULL,     -- nSeqEvento
    protocolo     TEXT NOT NULL,
    cstat         TEXT NOT NULL,
    xml           TEXT,
    dados         JSONB NOT NULL,
    "criadoEm"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE ("documentoId", "tpEvento", sequencia)
);

-- Faixas de numeracao inutilizadas da NF-e (55) e da NFC-e (65).
CREATE TABLE IF NOT EXISTS inutilizacoes (
    id              TEXT PRIMARY KEY,
    modelo          TEXT NOT NULL,        -- 55 | 65
    cnpj            TEXT NOT NULL,
    serie           TEXT NOT NULL,
    "numeroInicial" INTEGER NOT NULL,
    "numeroFinal"   INTEGER NOT NULL,
    ano             INTEGER NOT NULL,     -- 2 digitos
    justificativa   TEXT NOT NULL,
    protocolo       TEXT NOT NULL,
    xml             TEXT NOT NULL,        -- ProcInutNFe
    "criadoEm"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_inutilizacoes_faixa ON inutilizacoes (modelo, cnpj, serie);
