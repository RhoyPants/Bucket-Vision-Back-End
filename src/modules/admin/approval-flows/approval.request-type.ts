import { ApprovalRequestType } from "@prisma/client";

/** Reads a request type from input. Missing means VISION projects, the original meaning of a flow. */
export function parseRequestType(value: unknown): ApprovalRequestType {
  if (value === undefined || value === null || value === "") return ApprovalRequestType.VISION_PROJECT;
  if (Object.values(ApprovalRequestType).includes(value as ApprovalRequestType)) return value as ApprovalRequestType;
  throw new Error(`Invalid request type "${String(value)}"`);
}
