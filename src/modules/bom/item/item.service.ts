import { BomItem, BomItemPrice, Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { BomError } from "../shared/bom.error";
import { currentPrice } from "../price-list/price.current";
import { parsePaging } from "../shared/bom.paging";
import { parseItem } from "./item.validation";

/** The item as a BOM sees it: its details plus the price in effect today. */
export const toItemDto = ({ prices, syncedAt, ...item }: BomItem & { prices: BomItemPrice[] }) => {
  const price = currentPrice(prices, item.unit);
  return {
    ...item,
    unit: price?.unit ?? item.unit,
    internalUnitCost: price ? Number(price.price) : 0,
    fluctuationRate: price ? Number(price.fluctuationRate) : 0,
    hasPrice: Boolean(price),
    imported: Boolean(syncedAt),
  };
};

export const findItems = async (where?: Prisma.BomItemWhereInput) => {
  const items = await prisma.bomItem.findMany({ where, include: { prices: true }, orderBy: { itemCode: "asc" } });
  return items.map(toItemDto);
};

/** "priced" keeps only items that can be added to a BOM: active, with a price in effect. */
const listWhere = (search: string, priced: boolean): Prisma.BomItemWhereInput => {
  const now = new Date();
  const contains = { contains: search, mode: "insensitive" as const };
  return {
    ...(search ? { OR: [{ itemCode: contains }, { name: contains }, { itemClass: contains }, { itemGroup: contains }] } : {}),
    ...(priced ? { isActive: true, prices: { some: { isActive: true, effectiveFrom: { lte: now }, AND: { OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] } } } } : {}),
  };
};

export const itemService = {
  async list(query: any) {
    const { page, pageSize, search, skip } = parsePaging(query);
    const where = listWhere(search, query?.priced === "true");
    const [items, total] = await Promise.all([
      prisma.bomItem.findMany({ where, include: { prices: true }, orderBy: { itemCode: "asc" }, skip, take: pageSize }),
      prisma.bomItem.count({ where }),
    ]);
    return { rows: items.map(toItemDto), total, page, pageSize };
  },

  async create(body: any) {
    return toItemDto(await prisma.bomItem.create({ data: parseItem(body), include: { prices: true } }));
  },

  // Items are switched off instead of deleted, because saved structures point at them.
  async update(id: string, body: any) {
    const found = await prisma.bomItem.findUnique({ where: { id }, select: { syncedAt: true } });
    if (!found) throw new BomError("Item not found.", 404);
    if (found.syncedAt) throw new BomError("This item comes from the Item Master. Change it there, then sync.", 409);
    return toItemDto(await prisma.bomItem.update({ where: { id }, data: parseItem(body), include: { prices: true } }));
  },
};
