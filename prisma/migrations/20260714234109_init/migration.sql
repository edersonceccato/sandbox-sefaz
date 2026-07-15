-- CreateTable
CREATE TABLE "documentos" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "chaveAcesso" TEXT,
    "numero" TEXT,
    "serie" TEXT,
    "status" TEXT NOT NULL,
    "cstat" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "protocolo" TEXT,
    "finNFe" TEXT,
    "tpCTe" TEXT,
    "tpServico" TEXT,
    "emitenteCnpj" TEXT,
    "destinatarioDoc" TEXT,
    "valorTotal" DECIMAL(15,2),
    "xml" TEXT,
    "payload" JSONB NOT NULL,
    "emitidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceladoEm" TIMESTAMP(3),
    "encerradoEm" TIMESTAMP(3),
    "inicioViagem" TIMESTAMP(3),
    "justificativaCancelamento" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos_vinculados" (
    "id" TEXT NOT NULL,
    "mdfeId" TEXT NOT NULL,
    "tipoDocumento" TEXT NOT NULL,
    "chaveDocumento" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documentos_vinculados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documentos_chaveAcesso_key" ON "documentos"("chaveAcesso");

-- CreateIndex
CREATE INDEX "documentos_tipo_status_idx" ON "documentos"("tipo", "status");

-- CreateIndex
CREATE INDEX "documentos_emitenteCnpj_idx" ON "documentos"("emitenteCnpj");

-- CreateIndex
CREATE INDEX "documentos_vinculados_chaveDocumento_idx" ON "documentos_vinculados"("chaveDocumento");

-- AddForeignKey
ALTER TABLE "documentos_vinculados" ADD CONSTRAINT "documentos_vinculados_mdfeId_fkey" FOREIGN KEY ("mdfeId") REFERENCES "documentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
