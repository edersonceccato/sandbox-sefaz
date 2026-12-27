-- CreateTable
CREATE TABLE "documentos_eventos" (
    "id" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "tpEvento" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "sequencia" INTEGER NOT NULL,
    "protocolo" TEXT NOT NULL,
    "cstat" TEXT NOT NULL,
    "xml" TEXT,
    "dados" JSONB NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documentos_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documentos_eventos_documentoId_tpEvento_sequencia_key" ON "documentos_eventos"("documentoId", "tpEvento", "sequencia");

-- AddForeignKey
ALTER TABLE "documentos_eventos" ADD CONSTRAINT "documentos_eventos_documentoId_fkey" FOREIGN KEY ("documentoId") REFERENCES "documentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
