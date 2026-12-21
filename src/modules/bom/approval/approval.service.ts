import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { BomError } from "../shared/bom.error";
import { parsePaging } from "../shared/bom.paging";
import { actionableRows, closedByApproval, isRequestorOrApprover } from "./approval.rules";
import { notifyApprovers, notifySubmitter } from "./approval.notify";
import { noun, Subject, subjectKey } from "./approval.subject";
import { queueItemRequests } from "../project/item-request";

const approver = { approver: { select: { name: true } } };

/** Locks the BOM or template row, so two approvers acting at once are handled one after the other. */
async function lockSubject(tx: Prisma.TransactionClient, subject: Subject) {
  if (subject.type === "BOM") {
    await tx.$queryRaw`SELECT "id" FROM "BomProject" WHERE "id" = ${subject.id} FOR UPDATE`;
    return tx.bomProject.findUnique({ where: { id: subject.id }, select: { name: true, status: true } });
  }
  await tx.$queryRaw`SELECT "id" FROM "BomStructureTemplate" WHERE "id" = ${subject.id} FOR UPDATE`;
  return tx.bomStructureTemplate.findFirst({ where: { id: subject.id, deletedAt: null }, select: { name: true, status: true } });
}

async function finish(tx: Prisma.TransactionClient, subject: Subject, status: "DRAFT" | "APPROVED", userId: string) {
  if (subject.type === "TEMPLATE") {
    await tx.bomStructureTemplate.update({ where: { id: subject.id }, data: { status } });
    return;
  }
  await tx.bomProject.update({ where: { id: subject.id }, data: { status, updatedById: userId } });
  if (status === "APPROVED") await queueItemRequests(tx, subject.id);
}

/** Approve or return, in one transaction. */
async function act(subject: Subject, userId: string, decision: "APPROVE" | "RETURN", remarks: string) {
  return prisma.$transaction(async (tx) => {
    const found = await lockSubject(tx, subject);
    if (!found) throw new BomError(`${noun(subject)} not found.`, 404);
    if (found.status !== "FOR_APPROVAL") throw new BomError(`This ${noun(subject)} is no longer waiting for approval. Reload the page.`, 409);
    const named = { ...subject, name: found.name };

    const key = subjectKey(subject);
    const latest = await tx.bomApproval.aggregate({ where: key, _max: { round: true } });
    const rows = await tx.bomApproval.findMany({ where: { ...key, round: latest._max.round ?? 0 } });
    const mine = actionableRows(rows).find((row) => row.approverId === userId);
    if (!mine) throw new BomError(`It is not your turn to act on this ${noun(subject)}.`, 403);
    if (decision === "RETURN" && !mine.canReject) throw new BomError(`Your approval step cannot return a ${noun(subject)}.`, 403);

    const now = new Date();
    await tx.bomApproval.update({ where: { id: mine.id }, data: { status: decision === "APPROVE" ? "APPROVED" : "REJECTED", remarks: remarks || null, actedAt: now } });

    if (decision === "RETURN") {
      // Nothing stays pending, so nobody can approve something that was already returned.
      await tx.bomApproval.updateMany({ where: { ...key, status: "PENDING" }, data: { status: "CANCELLED", actedAt: now } });
      await finish(tx, subject, "DRAFT", userId);
      await notifySubmitter(tx, named, mine, userId, remarks);
      return { status: "DRAFT" };
    }

    await tx.bomApproval.updateMany({ where: { id: { in: closedByApproval(rows, mine) } }, data: { status: "CANCELLED", actedAt: now, remarks: "Not needed: one approval was enough" } });
    const waiting = actionableRows(await tx.bomApproval.findMany({ where: { ...key, round: mine.round } }));
    if (waiting.length) {
      await notifyApprovers(tx, named, waiting, userId);
      return { status: "FOR_APPROVAL" };
    }
    await finish(tx, subject, "APPROVED", userId);
    await notifySubmitter(tx, named, mine, userId, null);
    return { status: "APPROVED" };
  });
}

const subjectSelect = { select: { id: true, name: true, status: true } };
const withPending = { select: { ...subjectSelect.select, approvals: { where: { status: "PENDING" as const } } } };

export const bomApprovalService = {
  approve: (subject: Subject, userId: string, body: any) => act(subject, userId, "APPROVE", text(body)),

  async returnToDraft(subject: Subject, userId: string, body: any) {
    const remarks = text(body);
    if (!remarks) throw new BomError(`Say why the ${noun(subject)} is being returned.`);
    return act(subject, userId, "RETURN", remarks);
  },

  /** Every submission, newest first, and what the caller may do now. */
  async history(subject: Subject, userId: string) {
    const rows = await prisma.bomApproval.findMany({ where: subjectKey(subject), include: approver, orderBy: [{ round: "desc" }, { stepOrder: "asc" }, { position: "asc" }] });
    const waiting = actionableRows(rows.filter((row) => row.round === rows[0]?.round));
    const mine = waiting.find((row) => row.approverId === userId);
    // Only a BOM has an awarded or not-awarded result.
    const project = subject.type === "BOM" ? await prisma.bomProject.findUnique({ where: { id: subject.id }, select: { status: true, createdById: true } }) : null;
    return {
      canTagOutcome: project?.status === "APPROVED" && isRequestorOrApprover(project.createdById, rows, userId),
      canApprove: Boolean(mine),
      canReturn: Boolean(mine?.canReject),
      rows: rows.map(({ approver: person, ...row }) => ({ ...row, approverName: person.name, isWaiting: waiting.some((entry) => entry.id === row.id) })),
    };
  },

  /** My Approvals: "pending" is what waits for me now; otherwise what I already decided. */
  async mine(userId: string, query: any) {
    const { page, pageSize, search, skip } = parsePaging(query);
    const named = search ? { name: { contains: search, mode: "insensitive" as const } } : {};
    let rows;
    let total: number;

    if (query?.state === "done") {
      const where: Prisma.BomApprovalWhereInput = { approverId: userId, status: { in: ["APPROVED", "REJECTED"] }, OR: [{ project: { is: named } }, { template: { is: named } }] };
      [rows, total] = await Promise.all([
        prisma.bomApproval.findMany({ where, include: { project: subjectSelect, template: subjectSelect }, orderBy: [{ actedAt: "desc" }, { id: "asc" }], skip, take: pageSize }),
        prisma.bomApproval.count({ where }),
      ]);
    } else {
      // Whose turn it is depends on the other rows of the same subject. One person's queue is short.
      const waiting = { ...named, status: "FOR_APPROVAL" as const };
      const candidates = await prisma.bomApproval.findMany({
        where: { approverId: userId, status: "PENDING", OR: [{ project: { is: waiting } }, { template: { is: { ...waiting, deletedAt: null } } }] },
        include: { project: withPending, template: withPending },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      const due = candidates.filter((row) => actionableRows((row.project ?? row.template)!.approvals).some((entry) => entry.id === row.id));
      total = due.length;
      rows = due.slice(skip, skip + pageSize);
    }

    const people = await prisma.user.findMany({ where: { id: { in: rows.map((row) => row.submittedById) } }, select: { id: true, name: true } });
    const names = new Map(people.map((person) => [person.id, person.name]));
    return {
      total,
      page,
      pageSize,
      rows: rows.map((row) => ({
        id: row.id,
        type: row.projectId ? "BOM" : "TEMPLATE",
        subjectId: (row.projectId ?? row.templateId)!,
        name: (row.project ?? row.template)!.name,
        stepLabel: row.stepLabel,
        status: row.status,
        remarks: row.remarks,
        submittedByName: names.get(row.submittedById) ?? "",
        submittedAt: row.createdAt,
        actedAt: row.actedAt,
      })),
    };
  },
};

function text(body: any) {
  const value = typeof body?.remarks === "string" ? body.remarks.trim() : "";
  if (value.length > 2000) throw new BomError("Remarks can be at most 2000 characters.");
  return value;
}
