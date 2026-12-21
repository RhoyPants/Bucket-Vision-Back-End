import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { findItems } from "../item/item.service";
import { itemIds, newItems, parseFields, parseStructure, StructureNode } from "./structure-template.validation";
import { BomError } from "../shared/bom.error";
import { planApproval, startApproval } from "../approval/approval.submit";
import { actionableRows } from "../approval/approval.rules";

/** "Name", then "Name (2)", "Name (3)" and so on, so the dropdown never shows two alike. */
export async function freeName(tx: Prisma.TransactionClient, wanted: string, exceptId?: string) {
  const base = wanted.trim().slice(0, 140);
  let name = base;
  for (let copy = 2; await tx.bomStructureTemplate.count({ where: { name, id: exceptId ? { not: exceptId } : undefined } }); copy++) {
    name = `${base} (${copy})`;
  }
  return name;
}

const find = async (id: string) => {
  const template = await prisma.bomStructureTemplate.findFirst({ where: { id, deletedAt: null } });
  if (!template) throw new BomError("Template not found.", 404);
  return template;
};

/** The name and rows a template may be saved with. exceptId is the template being edited. */
async function parseTemplateBody(body: any, exceptId?: string) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 150) throw new BomError("Template name is required and must be at most 150 characters.");
  if ((await freeName(prisma, name, exceptId)) !== name.slice(0, 140)) throw new BomError("Another template already has that name.", 409);
  const fields = parseFields(body.fields);
  const nodes = parseStructure(body.nodes, { fields });
  const ids = [...new Set(itemIds(nodes))];
  if ((await prisma.bomItem.count({ where: { id: { in: ids } } })) !== ids.length) {
    throw new BomError("Some items are no longer in the Item Master.");
  }
  return { name, nodes: nodes as unknown as Prisma.InputJsonValue, fields: fields as unknown as Prisma.InputJsonValue };
}

/** Rows as the screens need them: item rows with the current Item Master record, and who it waits for. */
async function present(where: Prisma.BomStructureTemplateWhereInput) {
  const templates = await prisma.bomStructureTemplate.findMany({
    where: { ...where, deletedAt: null },
    orderBy: { name: "asc" },
    include: { approvals: { include: { approver: { select: { name: true } } } } },
  });
  const ids = templates.flatMap((template) => itemIds(template.nodes as unknown as StructureNode[]));
  const byId = new Map((await findItems({ id: { in: ids } })).map((item) => [item.id, item]));
  const hydrate = (nodes: StructureNode[]): unknown[] =>
    nodes.map((node) => ({ ...node, item: node.itemId ? byId.get(node.itemId) : undefined, children: hydrate(node.children) }));

  return templates.map(({ approvals, deletedAt, ...template }) => {
    const latest = Math.max(0, ...approvals.map((row) => row.round));
    const waiting = template.status === "FOR_APPROVAL" ? actionableRows(approvals.filter((row) => row.round === latest)) : [];
    return { ...template, nodes: hydrate(template.nodes as unknown as StructureNode[]), waitingFor: waiting.map((row) => row.approver.name) };
  });
}

// Templates come from awarded projects (see project.service), or are made or duplicated by hand.
export const structureService = {
  /** Item rows come back with the current Item Master record, so a template never carries old prices. */
  list: () => present({}),

  async get(id: string) {
    await find(id);
    return (await present({ id }))[0];
  },

  /** Sends a draft to the BOM Template approval workflow. */
  async submit(id: string, userId: string) {
    const template = await find(id);
    if (template.status !== "DRAFT") throw new BomError("Only a draft template can be submitted.", 409);
    const nodes = template.nodes as unknown as StructureNode[];
    if (!itemIds(nodes).length && !newItems(nodes).length) throw new BomError("Add at least one item before submitting.", 422);
    const subject = { type: "TEMPLATE" as const, id, name: template.name };
    const plan = await planApproval({ ...subject, createdById: template.createdById }, userId);
    return prisma.$transaction(async (tx) => {
      // Matching the old status stops two people from submitting it twice.
      const { count } = await tx.bomStructureTemplate.updateMany({ where: { id, status: "DRAFT" }, data: { status: "FOR_APPROVAL" } });
      if (!count) throw new BomError("This template was already updated. Reload the page.", 409);
      const done = await startApproval(tx, subject, plan, userId);
      if (done) await tx.bomStructureTemplate.update({ where: { id }, data: { status: "APPROVED" } });
      return { status: done ? "APPROVED" : "FOR_APPROVAL" };
    });
  },

  async create(body: any, userId: string) {
    const template = await prisma.bomStructureTemplate.create({ data: { ...(await parseTemplateBody(body)), createdById: userId } });
    return { id: template.id, updatedAt: template.updatedAt };
  },

  /** Renames and replaces the rows. Existing projects keep their own copy. */
  async save(id: string, body: any) {
    if ((await find(id)).status === "FOR_APPROVAL") throw new BomError("This template is waiting for approval. An approver has to return it before it can be changed.", 409);
    const data = await parseTemplateBody(body, id);
    const seen = new Date(String(body.updatedAt));
    if (Number.isNaN(seen.getTime())) throw new BomError("updatedAt is required.");
    const { count } = await prisma.bomStructureTemplate.updateMany({
      where: { id, updatedAt: seen, status: { not: "FOR_APPROVAL" } },
      // A changed template has not been approved in its new form.
      data: { ...data, status: "DRAFT" },
    });
    if (!count) throw new BomError("Someone else changed this template. Reload the page and try again.", 409);
    return { id, updatedAt: (await find(id)).updatedAt };
  },

  async duplicate(id: string, userId: string) {
    const source = await find(id);
    const copy = await prisma.bomStructureTemplate.create({
      data: {
        name: await freeName(prisma, `${source.name} (copy)`),
        nodes: source.nodes as Prisma.InputJsonValue,
        fields: source.fields as Prisma.InputJsonValue,
        createdById: userId,
      },
    });
    return { id: copy.id };
  },

  async remove(id: string) {
    if ((await find(id)).status === "FOR_APPROVAL") throw new BomError("This template is waiting for approval and cannot be deleted yet.", 409);
    // Approval history stays on record, so such a template is only hidden.
    if (await prisma.bomApproval.count({ where: { templateId: id } })) {
      await prisma.bomStructureTemplate.update({ where: { id }, data: { deletedAt: new Date() } });
    } else await prisma.bomStructureTemplate.delete({ where: { id } });
  },
};
