-- BOM Portal: price list per item. Additive only; no column or row is removed.
ALTER TABLE "BomItem" ADD COLUMN "itemClass" TEXT NOT NULL DEFAULT '',
ADD COLUMN "itemGroup" TEXT NOT NULL DEFAULT '',
ALTER COLUMN "internalUnitCost" SET DEFAULT 0;

CREATE TABLE "BomItemPrice" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "price" DECIMAL(19,6) NOT NULL,
    "fluctuationRate" DECIMAL(9,4) NOT NULL DEFAULT 0,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sourceId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BomItemPrice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BomItemPrice_sourceId_key" ON "BomItemPrice"("sourceId");
CREATE INDEX "BomItemPrice_itemId_idx" ON "BomItemPrice"("itemId");
ALTER TABLE "BomItemPrice" ADD CONSTRAINT "BomItemPrice_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "BomItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Carry over prices typed on the item before the price list existed.
INSERT INTO "BomItemPrice" ("id", "itemId", "unit", "price", "fluctuationRate", "effectiveFrom", "updatedAt")
SELECT gen_random_uuid()::text, "id", "unit", "internalUnitCost", "fluctuationRate", "createdAt", CURRENT_TIMESTAMP
FROM "BomItem" WHERE "internalUnitCost" > 0;
