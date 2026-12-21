-- Custom item fields a BOM template defines. Values are stored in the item rows (nodes).
ALTER TABLE "BomStructureTemplate" ADD COLUMN "fields" JSONB NOT NULL DEFAULT '[]';
