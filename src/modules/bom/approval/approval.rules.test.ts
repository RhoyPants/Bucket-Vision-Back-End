import { test } from "node:test";
import assert from "node:assert/strict";
import { actionableRows, ApprovalRow, closedByApproval, isRequestorOrApprover, selfApproval } from "./approval.rules";

const row = (id: string, stepOrder: number, patch: Partial<ApprovalRow> = {}): ApprovalRow => ({
  id, stepOrder, position: 0, sequential: false, requiresAll: true, approverId: id, status: "PENDING", ...patch,
});
const ids = (rows: ApprovalRow[]) => rows.map((r) => r.id);

test("only the lowest unfinished step can act", () => {
  assert.deepEqual(ids(actionableRows([row("a", 1), row("b", 1), row("c", 2)])), ["a", "b"]);
  assert.deepEqual(ids(actionableRows([row("a", 1, { status: "APPROVED" }), row("c", 2)])), ["c"]);
});

test("a sequential step goes one approver at a time", () => {
  const rows = [row("b", 1, { sequential: true, position: 1 }), row("a", 1, { sequential: true, position: 0 })];
  assert.deepEqual(ids(actionableRows(rows)), ["a"]);
});

test("one approval closes the step only when one is enough", () => {
  const all = [row("a", 1), row("b", 1), row("c", 2)];
  assert.deepEqual(closedByApproval(all, all[0]), []);
  const any = [row("a", 1, { requiresAll: false }), row("b", 1, { requiresAll: false }), row("c", 2)];
  assert.deepEqual(closedByApproval(any, any[0]), ["b"]);
});

test("a submitter who is not an approver changes nothing", () => {
  assert.deepEqual(selfApproval([row("a", 1)], "x", "THROUGH_HIGHEST_STEP"), { approved: [], skipped: [] });
});

test("self approval follows the flow setting", () => {
  const rows = [row("a", 1), row("me", 2), row("b", 2), row("c", 3)];
  assert.deepEqual(selfApproval(rows, "me", "OWN_STEP"), { approved: ["me"], skipped: [] });
  assert.deepEqual(selfApproval(rows, "me", "THROUGH_HIGHEST_STEP"), { approved: ["me"], skipped: ["a", "b"] });
});

test("only the requestor and the latest approvers may tag the outcome", () => {
  const rows = [
    { round: 1, approverId: "old", submittedById: "sender" },
    { round: 2, approverId: "boss", submittedById: "sender" },
  ];
  for (const user of ["creator", "sender", "boss"]) assert.equal(isRequestorOrApprover("creator", rows, user), true, user);
  for (const user of ["old", "stranger"]) assert.equal(isRequestorOrApprover("creator", rows, user), false, user);
});
