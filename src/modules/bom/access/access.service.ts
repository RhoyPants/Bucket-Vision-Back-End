import prisma from "../../../config/prisma";
import { BomError } from "../shared/bom.error";
import { defaultKeys, META_CONFIGURED, resolveConfig, SCOPE_ALL, SCOPE_BUSINESS_UNIT, SCOPE_OWN, scopeWhere, storableKeys } from "./access.rules";

export interface Viewer {
  id: string;
  roleId: string;
}

const roleWithKeys = { id: true, name: true, bomAccess: { select: { key: true } } } as const;

const effective = (stored: string[]) => {
  const configured = stored.includes(META_CONFIGURED);
  return { configured, keys: configured ? stored.filter((key) => key !== META_CONFIGURED) : defaultKeys() };
};

async function findRole(roleId: string) {
  const role = await prisma.role.findUnique({ where: { id: roleId }, select: roleWithKeys });
  if (!role) throw new BomError("Role not found.", 404);
  return role;
}

async function view(roleId: string) {
  const role = await findRole(roleId);
  const { configured, keys } = effective(role.bomAccess.map((row) => row.key));
  return { roleId: role.id, roleName: role.name, configured, keys: [SCOPE_OWN, ...keys] };
}

async function rulesFor(viewer: Viewer) {
  const [role, person] = await Promise.all([
    prisma.role.findUnique({ where: { id: viewer.roleId }, select: roleWithKeys }),
    prisma.user.findUnique({ where: { id: viewer.id }, select: { businessUnit: { select: { entity: true, name: true } } } }),
  ]);
  // An unknown role gets the most careful answer: only the person's own BOMs.
  const config = resolveConfig(role ? effective(role.bomAccess.map((row) => row.key)).keys : []);
  return { config, where: scopeWhere(config, viewer.id, person?.businessUnit ?? null) };
}

async function apply(roleId: string, requested: string[], actor: Viewer, action: string) {
  const role = await findRole(roleId);
  const allowed = storableKeys();
  const wanted = requested.filter((key) => key !== SCOPE_OWN);
  const unknown = wanted.filter((key) => !allowed.has(key));
  if (unknown.length) throw new BomError(`Unknown BOM access setting: ${unknown.join(", ")}`);
  const keys = new Set(wanted);
  if (keys.has(SCOPE_ALL)) keys.add(SCOPE_BUSINESS_UNIT);

  // Never leave the portal without a role that sees every BOM, or let people lock themselves out.
  const before = effective(role.bomAccess.map((row) => row.key));
  if (!keys.has(SCOPE_ALL)) {
    if (actor.roleId === roleId && before.keys.includes(SCOPE_ALL)) throw new BomError('You cannot remove "All BOMs" from your own role.');
    const others = await prisma.role.findMany({ where: { id: { not: roleId } }, select: roleWithKeys });
    if (!others.some((other) => effective(other.bomAccess.map((row) => row.key)).keys.includes(SCOPE_ALL))) throw new BomError('At least one role must keep "All BOMs".');
  }

  const stored = role.bomAccess.map((row) => row.key);
  const desired = new Set([...keys, META_CONFIGURED]);
  const toAdd = [...desired].filter((key) => !stored.includes(key));
  const toRemove = stored.filter((key) => !desired.has(key));

  await prisma.$transaction(async (tx) => {
    // Only the differences are written.
    if (toRemove.length) await tx.roleBomAccess.deleteMany({ where: { roleId, key: { in: toRemove } } });
    if (toAdd.length) await tx.roleBomAccess.createMany({ data: toAdd.map((key) => ({ roleId, key })), skipDuplicates: true });
    await tx.activityLog.create({
      data: { action, entityType: "ROLE_BOM_ACCESS", entityId: roleId, userId: actor.id, metadata: { role: role.name, before: before.keys, after: [...keys], wasConfigured: before.configured } },
    });
  });
  return view(roleId);
}

export const bomAccessService = {
  view,

  save(roleId: string, keys: unknown, actor: Viewer) {
    if (!Array.isArray(keys) || keys.some((key) => typeof key !== "string")) throw new BomError("keys must be a list of settings.");
    return apply(roleId, keys as string[], actor, "BOM_ACCESS_UPDATED");
  },

  /** Back to the defaults. */
  sync: (roleId: string, actor: Viewer) => apply(roleId, defaultKeys(), actor, "BOM_ACCESS_SYNCED"),

  /** What the BOM Dashboard lists for this person. */
  async listWhere(viewer: Viewer) {
    const { config, where } = await rulesFor(viewer);
    return { AND: [where, { status: { in: config.listStatuses } }] };
  },

  /** Stops someone opening or changing a BOM outside their access, whatever link they used. */
  async assertVisible(projectId: string, viewer: Viewer) {
    const { where } = await rulesFor(viewer);
    if (await prisma.bomProject.count({ where: { AND: [{ id: projectId }, where] } })) return;
    if (!(await prisma.bomProject.count({ where: { id: projectId } }))) throw new BomError("Project not found.", 404);
    throw new BomError("Your role does not have access to this BOM.", 403);
  },
};
