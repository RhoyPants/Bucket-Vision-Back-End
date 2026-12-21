-- BOM Portal: mark items copied from the Item Master database. Additive only: one nullable column.
ALTER TABLE "BomItem" ADD COLUMN "syncedAt" TIMESTAMP(3);
