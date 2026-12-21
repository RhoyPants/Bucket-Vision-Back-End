import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { BomError } from "../shared/bom.error";
import { parsePaging } from "../shared/bom.paging";
import { text } from "../shared/bom.parse";

const toDto = ({ syncedAt, ...uom }: { id: string; code: string; name: string; isActive: boolean; syncedAt: Date | null }) => ({ ...uom, imported: Boolean(syncedAt) });

async function parseUom(body: any, exceptId?: string) {
  const data = {
    code: text(body?.code, "UOM code", 20).toUpperCase(),
    name: text(body?.name, "UOM name", 20).toUpperCase(),
    isActive: body?.isActive !== false,
  };
  const taken = await prisma.bomUom.count({ where: { id: exceptId ? { not: exceptId } : undefined, OR: [{ code: data.code }, { name: data.name }] } });
  if (taken) throw new BomError("That UOM code or name is already used.", 409);
  return data;
}

export const uomService = {
  /** "active" keeps only units that can be picked. */
  async list(query: any) {
    const { page, pageSize, search, skip } = parsePaging(query);
    const contains = { contains: search, mode: "insensitive" as const };
    const where: Prisma.BomUomWhereInput = {
      ...(search ? { OR: [{ code: contains }, { name: contains }] } : {}),
      ...(query?.active === "true" ? { isActive: true } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.bomUom.findMany({ where, orderBy: { name: "asc" }, skip, take: pageSize }),
      prisma.bomUom.count({ where }),
    ]);
    return { rows: rows.map(toDto), total, page, pageSize };
  },

  async create(body: any) {
    return toDto(await prisma.bomUom.create({ data: await parseUom(body) }));
  },

  async update(id: string, body: any) {
    const found = await prisma.bomUom.findUnique({ where: { id } });
    if (!found) throw new BomError("Unit not found.", 404);
    if (found.syncedAt) throw new BomError("This unit comes from the Item Master. Change it there, then sync.", 409);
    return toDto(await prisma.bomUom.update({ where: { id }, data: await parseUom(body, id) }));
  },
};
