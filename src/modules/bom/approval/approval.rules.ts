// Pure rules of a BOM approval: whose turn it is and what an action closes. No database here.
export interface ApprovalRow {
  id: string;
  stepOrder: number;
  /** Order inside the step, used when the step is sequential. */
  position: number;
  sequential: boolean;
  requiresAll: boolean;
  approverId: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
}

export type SelfApprovalMode = "OWN_STEP" | "THROUGH_HIGHEST_STEP";

/** The rows that can be acted on now: the lowest unfinished step, one at a time if it is sequential. */
export function actionableRows<T extends ApprovalRow>(rows: T[]): T[] {
  const pending = rows.filter((row) => row.status === "PENDING");
  if (!pending.length) return [];
  const step = Math.min(...pending.map((row) => row.stepOrder));
  const current = pending.filter((row) => row.stepOrder === step).sort((a, b) => a.position - b.position);
  return current[0].sequential ? current.slice(0, 1) : current;
}

/** Other pending rows that an approval settles, when one approver is enough for the step. */
export function closedByApproval(rows: ApprovalRow[], approved: ApprovalRow): string[] {
  if (approved.requiresAll) return [];
  return rows.filter((row) => row.status === "PENDING" && row.id !== approved.id && row.stepOrder === approved.stepOrder).map((row) => row.id);
}

/**
 * Who may tag an approved BOM as awarded or not: its requestor (creator or submitter) and the
 * approvers of its latest submission.
 */
export function isRequestorOrApprover(createdById: string, rows: Array<{ round: number; approverId: string; submittedById: string }>, userId: string) {
  if (createdById === userId) return true;
  const latest = Math.max(0, ...rows.map((row) => row.round));
  return rows.some((row) => row.round === latest && (row.approverId === userId || row.submittedById === userId));
}

/**
 * What happens at submit when the submitter is also an approver. OWN_STEP approves only their step;
 * THROUGH_HIGHEST_STEP also skips every step up to the highest one they are in.
 */
export function selfApproval(rows: ApprovalRow[], submitterId: string, mode: SelfApprovalMode) {
  const own = rows.filter((row) => row.approverId === submitterId);
  if (!own.length) return { approved: [] as string[], skipped: [] as string[] };
  const approved = own.map((row) => row.id);
  const highest = Math.max(...own.map((row) => row.stepOrder));
  const settled = (row: ApprovalRow) =>
    mode === "OWN_STEP"
      ? !row.requiresAll && own.some((mine) => mine.stepOrder === row.stepOrder)
      : row.stepOrder <= highest;
  return { approved, skipped: rows.filter((row) => row.approverId !== submitterId && settled(row)).map((row) => row.id) };
}
