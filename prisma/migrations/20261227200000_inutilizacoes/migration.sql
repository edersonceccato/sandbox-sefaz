-- CreateTable
CREATE TABLE "inutilizacoes" (
    "id" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "serie" TEXT NOT NULL,
    "numeroInicial" INTEGER NOT NULL,
    "numeroFinal" INTEGER NOT NULL,
    "ano" INTEGER NOT NULL,
    "justificativa" TEXT NOT NULL,
    "protocolo" TEXT NOT NULL,
    "xml" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inutilizacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inutilizacoes_modelo_cnpj_serie_idx" ON "inutilizacoes"("modelo", "cnpj", "serie");
