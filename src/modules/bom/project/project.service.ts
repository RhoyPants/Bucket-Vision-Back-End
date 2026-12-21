import { BomProject, BomProjectStatus, Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { findItems } from "../item/item.service";
import { freeName } from "../structure-template/structure-template.service";
import { CustomField, itemIds, missingRequired, newItems, parseFields, parseStructure, StructureNode } from "../structure-template/structure-template.validation";
import { BomError } from "../shared/bom.error";
import { assignTags, NEW_ITEM_FLUCTUATION, queueItemRequests } from "./item-request";
import { parsePaging } from "../shared/bom.paging";
import { actionableRows, isRequestorOrApprover } from "../approval/approval.rules";
import { planApproval, startApproval } from "../approval/approval.submit";
import { bomAccessService, Viewer } from "../access/access.service";

/** Which status each status may move to. */
const NEXT: Record<BomProjectStatus, BomProjectStatus[]> = {
  DRAFT: ["FOR_APPROVAL"],
  // Approve and return go through the approval flow (approval/). DRAFT here is only for projects
  // submitted before the flow existed, which have nobody assigned.
  FOR_APPROVAL: ["DRAFT"],
  // Awarded or not is tagged through setOutcome.
  APPROVED: [],
  AWARDED: [],
  NOT_AWARDED: [],
};

/** Copies the current Item Master record into each item row. Prices are never taken from the client. */
async function priced(nodes: StructureNode[]) {
  const byId = new Map((await findItems({ id: { in: itemIds(nodes) } })).map((item) => [item.id, item]));
  const walk = (list: StructureNode[]): object[] =>
    list.map((node, index) => {
      const item = node.itemId ? byId.get(node.itemId) : undefined;
      if (node.itemId && !item) throw new BomError("An item is no longer in the Item Master. Remove it and add it again.");
      // A new item keeps what the user typed; only the client price is worked out here.
      if (node.kind === "ITEM" && !node.itemId) {
        const internal = node.internalUnitCost ?? 0;
        return { ...node, id: `ITEM-${index}-${Math.random().toString(36).slice(2, 10)}`, description: "", externalUnitCost: Math.round(internal * (100 + NEW_ITEM_FLUCTUATION)) / 100, children: [] };
      }
      if (item && !item.hasPrice) throw new BomError(`${item.itemCode} has no current price. Add one in the Price List.`);
      return {
        ...node,
        id: `${node.kind}-${index}-${Math.random().toString(36).slice(2, 10)}`,
        name: item?.name ?? node.name,
        itemCode: item?.itemCode ?? "",
        description: item?.description ?? "",
        unit: item?.unit ?? "",
        internalUnitCost: item?.internalUnitCost ?? 0,
        externalUnitCost: item ? Math.round(item.internalUnitCost * (100 + item.fluctuationRate)) / 100 : 0,
        children: walk(node.children),
      };
    });
  return walk(nodes) as unknown as Prisma.InputJsonValue;
}

async function parseProject(body: any, stored: StructureNode[] = []) {
  const form = body?.form;
  if (!form || typeof form !== "object" || JSON.stringify(form).length > 50_000) throw new BomError("Project details are missing or too long.");
  const name = String(form.details?.name ?? "").trim().slice(0, 200);
  const customFields = parseFields(form.customFields);
  const nodes = parseStructure(body.nodes, { allowEmpty: true, fields: customFields });
  await assignTags(nodes, stored);
  return { name: name || "Untitled project", form: { ...form, customFields } as Prisma.InputJsonValue, nodes: await priced(nodes) };
}

const find = async (id: string) => {
  const project = await prisma.bomProject.findUnique({ where: { id } });
  if (!project) throw new BomError("Project not found.", 404);
  return project;
};

const assertSubmittable = (project: BomProject) => {
  const form = project.form as any;
  if (!form?.details?.name || !form?.structureName?.trim()) throw new BomError("Complete the project name and template name first.", 422);
  const nodes = project.nodes as unknown as StructureNode[];
  const added = newItems(nodes);
  if (!itemIds(nodes).length && !added.length) throw new BomError("Add at least one item before submitting.", 422);
  const gap = missingRequired(nodes, parseFields(form.customFields));
  if (gap) throw new BomError(gap, 422);
  const incomplete = added.find((node) => !node.unit || !node.internalUnitCost);
  if (incomplete) throw new BomError(`Enter the unit and unit cost of the new item "${incomplete.name}".`, 422);
};

const withoutTags = (nodes: StructureNode[]): StructureNode[] =>
  nodes.map((node) => ({ ...node, itemCode: undefined, children: withoutTags(node.children) }));

/** A new item's unit has to be one of the maintained units, so the Item Master can take it. */
const assertKnownUnits = async (project: BomProject) => {
  const added = newItems(project.nodes as unknown as StructureNode[]);
  if (!added.length) return;
  const known = new Set((await prisma.bomUom.findMany({ where: { isActive: true }, select: { name: true } })).map((unit) => unit.name));
  const wrong = added.find((node) => !known.has(node.unit ?? ""));
  if (wrong) throw new BomError(`"${wrong.unit}" is not an active unit of measure. Choose another for "${wrong.name}".`, 422);
};

/**
 * An awarded project becomes a reusable template. A project built from a saved template adds none,
 * and sourceProjectId keeps one project from ever saving twice.
 */
async function saveTemplate(tx: Prisma.TransactionClient, project: BomProject, userId: string) {
  const form = project.form as any;
  if (form?.templateId && (await tx.bomStructureTemplate.count({ where: { id: String(form.templateId) } }))) return;
  const name = await freeName(tx, String(form?.structureName || project.name));
  const fields: CustomField[] = parseFields(form?.customFields);
  await tx.bomStructureTemplate.create({
    data: {
      name,
      nodes: withoutTags(parseStructure(project.nodes, { fields })) as unknown as Prisma.InputJsonValue,
      fields: fields as unknown as Prisma.InputJsonValue,
      sourceProjectId: project.id,
      createdById: userId,
      status: "APPROVED",
    },
  });
}

export const projectService = {
  /** The dashboard: what the role's BOM Access lets this person monitor. */
  async list(viewer: Viewer) {
    const userId = viewer.id;
    const projects = await prisma.bomProject.findMany({
      where: await bomAccessService.listWhere(viewer),
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, status: true, updatedAt: true, createdAt: true, createdById: true, approvals: { select: { round: true, status: true, approverId: true, submittedById: true } } },
    });
    return projects.map(({ approvals, createdById, ...project }) => ({
      ...project,
      pendingApprovals: approvals.filter((row) => row.status === "PENDING").length,
      canTagOutcome: project.status === "APPROVED" && isRequestorOrApprover(createdById, approvals, userId),
    }));
  },

  /** BOMs the caller requested (created or submitted), every status, with who it is waiting for. */
  async myRequests(userId: string, query: any) {
    const { page, pageSize, search, skip } = parsePaging(query);
    const status = Object.values(BomProjectStatus).find((value) => value === query?.status);
    const where: Prisma.BomProjectWhereInput = {
      OR: [{ createdById: userId }, { approvals: { some: { submittedById: userId } } }],
      ...(status ? { status } : {}),
      ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
    };
    const [projects, total] = await Promise.all([
      prisma.bomProject.findMany({
        where,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        skip,
        take: pageSize,
        select: { id: true, name: true, status: true, updatedAt: true, createdAt: true, createdById: true, approvals: { include: { approver: { select: { name: true } } } } },
      }),
      prisma.bomProject.count({ where }),
    ]);
    const rows = projects.map(({ approvals, createdById, ...project }) => {
      const latest = Math.max(0, ...approvals.map((row) => row.round));
      return {
        ...project,
        waitingFor: project.status === "FOR_APPROVAL" ? actionableRows(approvals.filter((row) => row.round === latest)).map((row) => row.approver.name) : [],
        canTagOutcome: project.status === "APPROVED" && isRequestorOrApprover(createdById, approvals, userId),
      };
    });
    return { total, page, pageSize, rows };
  },

  /** The caller's own drafts only. */
  async myDrafts(userId: string) {
    return prisma.bomProject.findMany({
      where: { createdById: userId, status: "DRAFT" },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, status: true, updatedAt: true, createdAt: true },
    });
  },

  /** Only your own draft can be deleted. Anything submitted stays on record. */
  async removeDraft(id: string, userId: string) {
    if (await prisma.bomApproval.count({ where: { projectId: id } })) throw new BomError("This BOM was submitted before, so it stays on record with its approval history.", 409);
    const { count } = await prisma.bomProject.deleteMany({ where: { id, createdById: userId, status: "DRAFT" } });
    if (!count) throw new BomError("Only your own draft can be deleted.", 409);
  },

  /** With the creator's name, so a reviewer knows whose project it is. */
  async get(id: string, viewer: Viewer) {
    await bomAccessService.assertVisible(id, viewer);
    const project = await find(id);
    const creator = await prisma.user.findUnique({ where: { id: project.createdById }, select: { name: true } });
    return { ...project, createdByName: creator?.name ?? "" };
  },

  async create(body: any, userId: string) {
    return prisma.bomProject.create({ data: { ...(await parseProject(body)), createdById: userId, updatedById: userId } });
  },

  /** Only drafts can be edited. */
  async save(id: string, body: any, viewer: Viewer) {
    const userId = viewer.id;
    await bomAccessService.assertVisible(id, viewer);
    const stored = await find(id);
    const data = await parseProject(body, stored.nodes as unknown as StructureNode[]);
    const { count } = await prisma.bomProject.updateMany({ where: { id, status: "DRAFT" }, data: { ...data, updatedById: userId } });
    if (!count) throw new BomError("Only a draft can be edited.", 409);
    return find(id);
  },

  async setStatus(id: string, body: any, viewer: Viewer) {
    const userId = viewer.id;
    await bomAccessService.assertVisible(id, viewer);
    const project = await find(id);
    const status = body?.status as BomProjectStatus;
    if (!NEXT[project.status].includes(status)) throw new BomError("That status change is not allowed.", 409);
    if (project.status === "FOR_APPROVAL" && (await prisma.bomApproval.count({ where: { projectId: id, status: "PENDING" } }))) {
      throw new BomError("Approvers are assigned to this BOM. One of them has to return it.", 409);
    }
    if (status === "FOR_APPROVAL") {
      assertSubmittable(project);
      await assertKnownUnits(project);
    }
    const subject = { type: "BOM" as const, id: project.id, name: project.name };
    const plan = status === "FOR_APPROVAL" ? await planApproval({ ...subject, createdById: project.createdById, businessUnit: (project.form as any)?.details?.businessUnit }, userId) : null;
    return prisma.$transaction(async (tx) => {
      // Matching the old status stops two people from moving the same project twice.
      const { count } = await tx.bomProject.updateMany({ where: { id, status: project.status }, data: { status, updatedById: userId } });
      if (!count) throw new BomError("This project was already updated. Reload the page.", 409);
      // When the flow is already satisfied by the submitter, it is approved right away.
      if (plan && (await startApproval(tx, subject, plan, userId))) {
        await tx.bomProject.update({ where: { id }, data: { status: "APPROVED" } });
        await queueItemRequests(tx, id);
      }
      return tx.bomProject.findUniqueOrThrow({ where: { id } });
    });
  },

  /** Awarded or not, on an approved BOM. Allowed by who you are on this BOM, not by module permission. */
  async setOutcome(id: string, body: any, userId: string) {
    const project = await find(id);
    const status = body?.status;
    if (status !== "AWARDED" && status !== "NOT_AWARDED") throw new BomError("Choose Awarded or Not awarded.");
    const rows = await prisma.bomApproval.findMany({ where: { projectId: id }, select: { round: true, approverId: true, submittedById: true } });
    if (!isRequestorOrApprover(project.createdById, rows, userId)) throw new BomError("Only the requestor or an approver of this BOM can do this.", 403);
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.bomProject.updateMany({ where: { id, status: "APPROVED" }, data: { status, updatedById: userId } });
      if (!count) throw new BomError("Only an approved BOM that is not yet tagged can be updated. Reload the page.", 409);
      if (status === "AWARDED") await saveTemplate(tx, project, userId);
      return tx.bomProject.findUniqueOrThrow({ where: { id } });
    });
  },
};
