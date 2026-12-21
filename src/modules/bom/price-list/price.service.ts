import prisma from "../../../config/prisma";
import { BomError } from "../shared/bom.error";
import { parsePaging } from "../shared/bom.paging";
import { currentPrice } from "./price.current";
import { findCurrentPriceIds } from "./price.current-query";
import { parsePrice } from "./price.validation";

export const priceService = {
  /** One page of prices; "isCurrent" marks the one a BOM would use today. */
  async list(query: any) {
    const { page, pageSize, search, skip } = parsePaging(query);
    const include = { item: { include: { prices: true } } };
    let found;
    let total: number;

    if (query?.current === "true") {
      const current = await findCurrentPriceIds(search, skip, pageSize);
      const byId = new Map((await prisma.bomItemPrice.findMany({ where: { id: { in: current.ids } }, include })).map((price) => [price.id, price]));
      found = current.ids.flatMap((id) => byId.get(id) ?? []);
      total = current.total;
    } else {
      const contains = { contains: search, mode: "insensitive" as const };
      const where = search ? { item: { OR: [{ itemCode: contains }, { name: contains }] } } : {};
      [found, total] = await Promise.all([
        prisma.bomItemPrice.findMany({ where, include, orderBy: [{ item: { itemCode: "asc" } }, { effectiveFrom: "desc" }, { id: "asc" }], skip, take: pageSize }),
        prisma.bomItemPrice.count({ where }),
      ]);
    }

    const rows = found.map(({ item, sourceId, ...price }) => ({
      ...price,
      price: Number(price.price),
      fluctuationRate: Number(price.fluctuationRate),
      itemCode: item.itemCode,
      itemName: item.name,
      imported: sourceId !== null,
      isCurrent: price.id === currentPrice(item.prices, item.unit)?.id,
    }));
    return { rows, total, page, pageSize };
  },

  async create(body: any) {
    const data = parsePrice(body);
    if (!(await prisma.bomItem.findUnique({ where: { id: data.itemId }, select: { id: true } }))) throw new BomError("Item not found.", 404);
    const created = await prisma.bomItemPrice.create({ data });
    return { id: created.id };
  },

  // Prices are switched off instead of deleted, to keep the history.
  async update(id: string, body: any) {
    const found = await prisma.bomItemPrice.findUnique({ where: { id }, select: { itemId: true, sourceId: true } });
    if (!found) throw new BomError("Price not found.", 404);
    if (found.sourceId !== null) throw new BomError("This price comes from the Item Master. Add a newer price to override it.", 409);
    await prisma.bomItemPrice.update({ where: { id }, data: { ...parsePrice(body), itemId: found.itemId } });
    return { id };
  },
};
