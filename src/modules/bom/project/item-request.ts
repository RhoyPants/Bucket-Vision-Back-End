import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { newItems, StructureNode } from "../structure-template/structure-template.validation";

/** Markup of an item that has no price list entry yet, in percent. */
export const NEW_ITEM_FLUCTUATION = 20;

/**
 * Gives every new item its tag. A tag is kept only if this project already had it, and only on one
 * row, so a tag cannot be copied from elsewhere or shared by two items.
 */
export async function assignTags(nodes: StructureNode[], stored: StructureNode[]) {
  const known = new Set(newItems(stored).map((node) => node.itemCode).filter(Boolean));
  const untagged = newItems(nodes).filter((node) => !(node.itemCode && known.delete(node.itemCode)));
  if (!untagged.length) return;
  const numbers = await prisma.$queryRaw<Array<{ value: bigint }>>`SELECT nextval('"BomItemTagSeq"') AS value FROM generate_series(1, ${untagged.length})`;
  untagged.forEach((node, index) => (node.itemCode = `TBT-${String(numbers[index].value).padStart(6, "0")}`));
}

/** Queues the new items of an approved BOM for the Item Master Portal. Safe to run twice. */
export async function queueItemRequests(tx: Prisma.TransactionClient, projectId: string) {
  const project = await tx.bomProject.findUniqueOrThrow({ where: { id: projectId }, select: { nodes: true } });
  const data = newItems(project.nodes as unknown as StructureNode[]).map((node) => ({
    tag: node.itemCode as string,
    projectId,
    name: node.name,
    unit: node.unit ?? "",
    internalUnitCost: node.internalUnitCost ?? 0,
  }));
  if (data.length) await tx.bomItemRequest.createMany({ data, skipDuplicates: true });
}
