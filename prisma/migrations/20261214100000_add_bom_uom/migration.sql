CREATE TABLE "BomUom" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "syncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BomUom_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BomUom_code_key" ON "BomUom"("code");
CREATE UNIQUE INDEX "BomUom_name_key" ON "BomUom"("name");
