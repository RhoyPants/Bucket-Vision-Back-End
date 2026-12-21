import { ApprovalRequestType, Prisma } from "@prisma/client";
import prisma from "../../../config/prisma";
import { approvalService } from "../../approval/approval.service";
import { BomError } from "../shared/bom.error";
import { actionableRows, selfApproval, SelfApprovalMode } from "./approval.rules";
import { notifyApprovers } from "./approval.notify";
import { NamedSubject, subjectKey } from "./approval.subject";

export interface ApprovalRequest extends NamedSubject {
  createdById: string;
  /** Business unit used to find a BU Head; empty uses the creator's own. */
  businessUnit?: string;
}

const FLOW_TYPE: Record<NamedSubject["type"], { type: ApprovalRequestType; label: string }> = {
  BOM: { type: "BOM", label: "BOM" },
  TEMPLATE: { type: "BOM_TEMPLATE", label: "BOM Template" },
};

/** The active flow of this kind with its approvers resolved. Fails before anything is written. */
export async function planApproval(request: ApprovalRequest, submitterId: string) {
  const { type, label } = FLOW_TYPE[request.type];
  const flow = await prisma.approvalFlow.findFirst({
    where: { requestType: type, isDefault: true, isActive: true },
    include: { steps: { orderBy: { order: "asc" }, include: { assignedUsers: true } } },
  });
  if (!flow?.steps.length) throw new BomError(`No active ${label} approval workflow. Set one in Settings > Approval Flows.`, 422);

  const creator = await prisma.user.findUnique({ where: { id: request.createdById }, select: { businessUnitId: true } });
  const context = { businessUnit: request.businessUnit, owner: { businessUnitId: creator?.businessUnitId } };
  const last = await prisma.bomApproval.aggregate({ where: subjectKey(request), _max: { round: true } });
  const round = (last._max.round ?? 0) + 1;

  const rows: Prisma.BomApprovalCreateManyInput[] = [];
  for (const step of flow.steps) {
    let approverIds: string[];
    try {
      approverIds = await approvalService.resolveStepApproverIds(step, context);
    } catch (error: any) {
      throw new BomError(error.message, 422);
    }
    approverIds.forEach((approverId, position) =>
      rows.push({
        ...subjectKey(request),
        round,
        stepOrder: step.order,
        position,
        stepLabel: step.role || step.approverSource.replace(/_/g, " "),
        flowName: flow.name,
        sequential: step.stepExecutionMode === "SEQUENTIAL",
        requiresAll: step.requiresAll === 1,
        canReject: step.canReject,
        approverId,
        submittedById: submitterId,
      }),
    );
  }
  return { rows, round, selfApprovalMode: flow.selfApprovalMode as SelfApprovalMode };
}

/** Writes the planned rows. Returns true when self approval already finished the whole flow. */
export async function startApproval(tx: Prisma.TransactionClient, subject: NamedSubject, plan: Awaited<ReturnType<typeof planApproval>>, submitterId: string) {
  await tx.bomApproval.createMany({ data: plan.rows });
  const where = { ...subjectKey(subject), round: plan.round };
  const created = await tx.bomApproval.findMany({ where });
  const self = selfApproval(created, submitterId, plan.selfApprovalMode);
  const now = new Date();
  if (self.approved.length) {
    await tx.bomApproval.updateMany({ where: { id: { in: self.approved } }, data: { status: "APPROVED", actedAt: now, remarks: "Auto-approved: submitter is an approver" } });
    await tx.bomApproval.updateMany({ where: { id: { in: self.skipped } }, data: { status: "CANCELLED", actedAt: now, remarks: "Skipped: submitter approves at this or a later step" } });
  }

  const rows = await tx.bomApproval.findMany({ where });
  const waiting = actionableRows(rows);
  await notifyApprovers(tx, subject, waiting, submitterId);
  return !waiting.length;
}
