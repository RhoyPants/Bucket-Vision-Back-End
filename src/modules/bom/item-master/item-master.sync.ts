import prisma from "../../../config/prisma";
import { BomError } from "../shared/bom.error";
import { readItemMaster } from "./item-master.source";

/**
 * Copies items and prices from the Item Master. Nothing is deleted: what is gone at the source is
 * only switched off, and items or prices typed in the BOM Portal are left alone.
 */
export async function syncItemMaster() {
  const { items, prices, uoms, source } = await readItemMaster();
  // An empty read is far more likely a problem at the source than everything being withdrawn.
  if (!items.length || !prices.length) throw new BomError("The Item Master returned nothing. Nothing was changed.", 502);

  const syncedAt = new Date();
  const counts = { itemsAdded: 0, itemsUpdated: 0, pricesAdded: 0, pricesUpdated: 0, uomsAdded: 0, uomsUpdated: 0 };

  await prisma.$transaction(
    async (tx) => {
      // A unit typed in the BOM Portal with the same code or name becomes the Item Master's one.
      const units = await tx.bomUom.findMany();
      for (const source of uoms) {
        const code = (source.code ?? "").trim().toUpperCase();
        const name = (source.name ?? "").trim().toUpperCase();
        if (!code || !name) continue;
        const data = { code, name, isActive: true, syncedAt };
        const known = units.find((unit) => unit.code === code) ?? units.find((unit) => unit.name === name);
        if (known) {
          await tx.bomUom.update({ where: { id: known.id }, data });
          Object.assign(known, data);
          counts.uomsUpdated += 1;
        } else {
          units.push(await tx.bomUom.create({ data }));
          counts.uomsAdded += 1;
        }
      }
      if (uoms.length) await tx.bomUom.updateMany({ where: { syncedAt: { lt: syncedAt }, isActive: true }, data: { isActive: false } });

      const knownItems = new Map((await tx.bomItem.findMany({ select: { id: true, itemCode: true } })).map((item) => [item.itemCode, item.id]));
      for (const source of items) {
        const data = {
          name: (source.name ?? "").trim() || source.itemCode,
          itemClass: source.itemClass ?? "",
          itemGroup: source.itemGroup ?? "",
          unit: (source.unit ?? "").trim(),
          isActive: true,
          syncedAt,
        };
        const id = knownItems.get(source.itemCode);
        if (id) {
          await tx.bomItem.update({ where: { id }, data });
          counts.itemsUpdated += 1;
        } else {
          knownItems.set(source.itemCode, (await tx.bomItem.create({ data: { ...data, itemCode: source.itemCode } })).id);
          counts.itemsAdded += 1;
        }
      }
      await tx.bomItem.updateMany({ where: { syncedAt: { lt: syncedAt }, isActive: true }, data: { isActive: false } });

      const knownPrices = new Set((await tx.bomItemPrice.findMany({ where: { sourceId: { not: null } }, select: { sourceId: true } })).map((price) => price.sourceId));
      for (const source of prices) {
        const itemId = knownItems.get(source.itemCode);
        if (!itemId) continue;
        const data = {
          itemId,
          unit: source.unit.trim(),
          price: source.price,
          fluctuationRate: source.fluctuationRate ?? 0,
          effectiveFrom: source.effectiveFrom,
          effectiveTo: source.effectiveTo,
          isActive: true,
        };
        await tx.bomItemPrice.upsert({ where: { sourceId: source.sourceId }, create: { ...data, sourceId: source.sourceId }, update: data });
        counts[knownPrices.has(source.sourceId) ? "pricesUpdated" : "pricesAdded"] += 1;
      }
      await tx.bomItemPrice.updateMany({ where: { sourceId: { notIn: prices.map((price) => price.sourceId) } }, data: { isActive: false } });
    },
    { timeout: 180_000 },
  );

  return { ...counts, source };
}
