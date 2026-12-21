import { Prisma } from "@prisma/client";
import { notificationService } from "../../notification/notification.service";
import { NamedSubject, noun } from "./approval.subject";

const target = (subject: NamedSubject) =>
  subject.type === "BOM" ? { resourceType: "BOM_PROJECT", bomProjectId: subject.id } : { resourceType: "BOM_TEMPLATE", bomTemplateId: subject.id };

const prefix = (subject: NamedSubject) => (subject.type === "BOM" ? "BOM" : "BOM_TEMPLATE");

export async function notifyApprovers(tx: Prisma.TransactionClient, subject: NamedSubject, rows: Array<{ id: string; approverId: string }>, actorId: string) {
  for (const row of rows) {
    await notificationService.create(tx, {
      recipientId: row.approverId,
      type: `${prefix(subject)}_APPROVAL_ASSIGNED`,
      category: "APPROVAL",
      priority: "HIGH",
      title: `${noun(subject)} approval assigned`,
      message: `The ${noun(subject)} "${subject.name}" is waiting for your approval.`,
      actorId,
      target: target(subject),
      // One notice per approval row, however often this runs.
      eventKey: `BOM_APPROVAL_ASSIGNED:${row.id}`,
    });
  }
}

export async function notifySubmitter(tx: Prisma.TransactionClient, subject: NamedSubject, row: { id: string; submittedById: string }, actorId: string, returned: string | null) {
  if (row.submittedById === actorId) return;
  await notificationService.create(tx, {
    recipientId: row.submittedById,
    type: `${prefix(subject)}_APPROVAL_${returned === null ? "APPROVED" : "RETURNED"}`,
    category: "APPROVAL",
    priority: returned === null ? "NORMAL" : "HIGH",
    title: `${noun(subject)} ${returned === null ? "approved" : "returned"}`,
    message: returned === null ? `The ${noun(subject)} "${subject.name}" was approved.` : `The ${noun(subject)} "${subject.name}" was returned: ${returned}`,
    actorId,
    target: target(subject),
    eventKey: `BOM_APPROVAL_DONE:${row.id}`,
  });
}
