/**
 * One-off, insert-only. BOM pages now each have their own module key. This creates the missing
 * modules and gives every role the same actions on them that it already has on "bom", so nobody
 * loses access on deploy. Nothing is updated or deleted; running it twice changes nothing.
 * Afterwards, set the final per-page permissions in Settings > Roles.
 *
 *   npx ts-node prisma/bom-split-permissions.ts          (dry run: prints what it would add)
 *   npx ts-node prisma/bom-split-permissions.ts --apply
 */
import { PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";

const pagePaths: Array<{ key: string; path: string }> = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/pagePath.json"), "utf-8"));
const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");
const KEYS = ["bom_dashboard", "bom_projects", "bom_my_requests", "bom_my_drafts", "bom_items", "bom_uoms", "bom_price_list", "bom_templates", "bom_report_templates"];

async function main() {
  const portal = await prisma.module.findUnique({ where: { name: "bom" } });
  if (!portal) throw new Error('Module "bom" does not exist. Run Settings > Modules > Sync first.');

  const existing = new Set((await prisma.module.findMany({ select: { name: true } })).map((m) => m.name));
  const missing = KEYS.filter((key) => !existing.has(key));
  console.log(`Modules to create: ${missing.join(", ") || "none"}`);
  if (apply) {
    for (const key of missing) {
      const route = pagePaths.find((p) => p.key === key)?.path;
      if (!route) throw new Error(`${key} is missing in data/pagePath.json`);
      await prisma.module.create({ data: { name: key, path: route, isActive: true } });
    }
  }

  const modules = await prisma.module.findMany({ where: { name: { in: KEYS } } });
  const granted = await prisma.rolePermission.findMany({ where: { moduleId: portal.id } });
  let added = 0;
  for (const mod of modules) {
    const have = new Set((await prisma.rolePermission.findMany({ where: { moduleId: mod.id } })).map((r) => `${r.roleId}:${r.permissionId}`));
    const data = granted.filter((g) => !have.has(`${g.roleId}:${g.permissionId}`)).map((g) => ({ roleId: g.roleId, permissionId: g.permissionId, moduleId: mod.id }));
    added += data.length;
    if (apply && data.length) await prisma.rolePermission.createMany({ data, skipDuplicates: true });
  }
  console.log(`Role permissions to add: ${added}${apply ? " (added)" : " (dry run, nothing written)"}`);
}

main().finally(() => prisma.$disconnect());
