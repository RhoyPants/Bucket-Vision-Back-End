import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";

/**
 * One page of the prices in effect today, one per item. Same rule as currentPrice(), done in the
 * database so only the requested page is read. Dates are stored as UTC.
 */
export async function findCurrentPriceIds(search: string, skip: number, take: number) {
  const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const current = Prisma.sql`
    SELECT DISTINCT ON (p."itemId") p."id", i."itemCode"
    FROM "BomItemPrice" p
    JOIN "BomItem" i ON i."id" = p."itemId"
    WHERE p."isActive"
      AND p."effectiveFrom" <= (NOW() AT TIME ZONE 'UTC')
      AND (p."effectiveTo" IS NULL OR p."effectiveTo" > (NOW() AT TIME ZONE 'UTC'))
      AND (i."itemCode" ILIKE ${like} OR i."name" ILIKE ${like})
    ORDER BY p."itemId", (LOWER(p."unit") = LOWER(i."unit")) DESC, p."effectiveFrom" DESC, p."createdAt" DESC`;

  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM (${current}) c ORDER BY "itemCode" LIMIT ${take} OFFSET ${skip}`,
    prisma.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS total FROM (${current}) c`,
  ]);
  return { ids: rows.map((row) => row.id), total: counted[0]?.total ?? 0 };
}
