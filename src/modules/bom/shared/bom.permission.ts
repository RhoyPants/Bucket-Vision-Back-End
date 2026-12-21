import { NextFunction, Request, Response } from "express";
import prisma from "../../../config/prisma";
import { authorize } from "../../../middleware/rbac.middleware";

/** One module key per BOM page, so Settings > Roles can grant each page on its own. "bom" only opens the portal. */
export const BOM = {
  portal: "bom",
  dashboard: "bom_dashboard",
  projects: "bom_projects",
  myRequests: "bom_my_requests",
  myDrafts: "bom_my_drafts",
  items: "bom_items",
  uoms: "bom_uoms",
  priceList: "bom_price_list",
  templates: "bom_templates",
  reportTemplates: "bom_report_templates",
} as const;

type Action = "READ" | "CREATE" | "UPDATE" | "DELETE" | "APPROVE";

/** Passes when the role holds the action on any one of the pages. Used where several pages share an endpoint. */
export const allow = (action: Action, ...keys: string[]) => {
  if (keys.length === 1) return authorize(keys[0], action);
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const granted = await prisma.rolePermission.findFirst({
        where: { roleId: (req as any).user?.roleId, permission: { action }, module: { isActive: true, OR: keys.map((name) => ({ name: { equals: name, mode: "insensitive" as const } })) } },
        select: { id: true },
      });
      if (!granted) return res.status(403).json({ message: "Access denied" });
      return next();
    } catch (error) {
      return next(error);
    }
  };
};
