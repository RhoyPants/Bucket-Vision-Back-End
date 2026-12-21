import { BomTableTemplate, Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { BomError } from "../shared/bom.error";
import { parseTemplate, publishProblems, TemplateInput } from "./report-template.validation";

// No BOM records exist yet. When they do, count them here: used templates cannot be deleted.
const toDto = (template: BomTableTemplate) => ({ ...template, usedIn: 0 });

const toData = (input: TemplateInput) => ({ ...input, columns: input.columns as unknown as Prisma.InputJsonValue });

const assertPublishable = (input: TemplateInput) => {
  const problems = publishProblems(input);
  if (problems.length) throw new BomError(problems.join(" "), 422);
};

const find = async (id: string) => {
  const template = await prisma.bomTableTemplate.findUnique({ where: { id } });
  if (!template) throw new BomError("Template not found.", 404);
  return template;
};

/** Refuses to write over a change the caller has not seen. */
const update = async (id: string, updatedAt: unknown, data: Prisma.BomTableTemplateUpdateManyMutationInput) => {
  const seen = new Date(String(updatedAt));
  if (Number.isNaN(seen.getTime())) throw new BomError("updatedAt is required.");
  const { count } = await prisma.bomTableTemplate.updateMany({ where: { id, updatedAt: seen }, data });
  if (!count) throw new BomError("Someone else changed this template. Reload the page and try again.", 409);
  return toDto(await find(id));
};

export const templateService = {
  async list() {
    const templates = await prisma.bomTableTemplate.findMany({ orderBy: { updatedAt: "desc" } });
    return templates.map(toDto);
  },

  async get(id: string) {
    return toDto(await find(id));
  },

  async create(body: any, userId: string) {
    const input = parseTemplate(body);
    if (body.publish === true) assertPublishable(input);
    const template = await prisma.bomTableTemplate.create({
      data: { ...toData(input), status: body.publish === true ? "PUBLISHED" : "DRAFT", createdById: userId, updatedById: userId },
    });
    return toDto(template);
  },

  /** Saves a draft, publishes a draft, or publishes the next version of a published template. */
  async save(id: string, body: any, userId: string) {
    const current = await find(id);
    const input = parseTemplate(body);
    const publish = body.publish === true;
    if (current.status === "ARCHIVED") throw new BomError("Restore this template before editing it.", 409);
    if (current.status === "PUBLISHED" && !publish) {
      throw new BomError("A published template can only be changed by publishing a new version.", 409);
    }
    if (publish) assertPublishable(input);
    return update(id, body.updatedAt, {
      ...toData(input),
      status: publish ? "PUBLISHED" : "DRAFT",
      version: current.status === "PUBLISHED" ? current.version + 1 : current.version,
      updatedById: userId,
    });
  },

  /** Archive, or restore an archived template as a draft. */
  async setArchived(id: string, body: any, userId: string) {
    await find(id);
    if (typeof body?.archived !== "boolean") throw new BomError("archived must be true or false.");
    return update(id, body.updatedAt, { status: body.archived ? "ARCHIVED" : "DRAFT", updatedById: userId });
  },

  async remove(id: string) {
    await find(id);
    await prisma.bomTableTemplate.delete({ where: { id } });
  },
};
