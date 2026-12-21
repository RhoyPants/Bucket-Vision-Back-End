import { BomProjectStatus, Prisma } from "@prisma/client";

/**
 * BOM Access: which BOMs a role can see, set on Settings > Roles. Works like Project Access.
 *  - scope.*       : which BOMs, beyond the person's own (created, submitted or assigned to approve).
 *  - list.status.* : which statuses the BOM Dashboard lists.
 *  - meta.configured : the role was saved or synced on purpose. Without it the defaults apply, which
 *                      are "everything", how the portal behaved before this setting existed.
 */
export const SCOPE_OWN = "scope.own"; // always on, never stored
export const SCOPE_BUSINESS_UNIT = "scope.business_unit";
export const SCOPE_ALL = "scope.all";
export const META_CONFIGURED = "meta.configured";

export const ALL_STATUSES = Object.values(BomProjectStatus) as BomProjectStatus[];
export const listStatusKey = (status: string) => `list.status.${status}`;

const STATUS_LABELS: Record<BomProjectStatus, string> = {
  DRAFT: "Draft",
  FOR_APPROVAL: "For approval",
  APPROVED: "Approved",
  AWARDED: "Awarded",
  NOT_AWARDED: "Not awarded",
};

export const definitions = () => [
  {
    id: "scope",
    title: "Which BOMs can this role see?",
    description: "Choose how far this role can see beyond the BOMs its people requested or approve.",
    items: [
      { key: SCOPE_OWN, label: "BOMs they requested or are an approver of", description: "Always on.", locked: true },
      { key: SCOPE_BUSINESS_UNIT, label: "BOMs of their business unit", description: "Every BOM of the business unit the person belongs to, whoever made it." },
      { key: SCOPE_ALL, label: "All BOMs", description: "Every BOM in the system.", implies: [SCOPE_BUSINESS_UNIT] },
    ],
  },
  {
    id: "list",
    title: "Which statuses are listed on the BOM Dashboard?",
    description: "What this role sees when monitoring BOMs on the dashboard. My Requests, My Drafts and My Approvals are not affected.",
    items: ALL_STATUSES.map((status) => ({ key: listStatusKey(status), label: STATUS_LABELS[status], description: "" })),
  },
];

/** Keys an admin can switch. */
export const storableKeys = () => new Set(definitions().flatMap((group) => group.items.filter((item) => !("locked" in item)).map((item) => item.key)));

export const defaultKeys = () => [...storableKeys()];

export interface BomAccessConfig {
  scopeAll: boolean;
  scopeBusinessUnit: boolean;
  listStatuses: BomProjectStatus[];
}

export function resolveConfig(keys: Iterable<string>): BomAccessConfig {
  const set = new Set(keys);
  const scopeAll = set.has(SCOPE_ALL);
  return {
    scopeAll,
    scopeBusinessUnit: scopeAll || set.has(SCOPE_BUSINESS_UNIT),
    listStatuses: ALL_STATUSES.filter((status) => set.has(listStatusKey(status))),
  };
}

/** The BOMs a person may open. A BOM records its business unit by entity and name. */
export function scopeWhere(config: BomAccessConfig, userId: string, unit: { entity: string; name: string } | null): Prisma.BomProjectWhereInput {
  if (config.scopeAll) return {};
  const any: Prisma.BomProjectWhereInput[] = [{ createdById: userId }, { approvals: { some: { OR: [{ approverId: userId }, { submittedById: userId }] } } }];
  if (config.scopeBusinessUnit && unit) {
    any.push({ AND: [{ form: { path: ["details", "entity"], equals: unit.entity } }, { form: { path: ["details", "businessUnit"], equals: unit.name } }] });
  }
  return { OR: any };
}
