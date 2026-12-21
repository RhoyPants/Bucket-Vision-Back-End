import { NextFunction, Request, Response, Router } from "express";
import prisma from "../../../config/prisma";
import { authenticate } from "../../../middleware/auth.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { handle } from "../shared/bom.http";
import { bomApprovalService as service } from "./approval.service";
import { bomAccessService } from "../access/access.service";
import { Subject, subjectKey, SubjectType } from "./approval.subject";

/**
 * An assigned approver may open that one BOM or template even without BOM permission (a BU Head
 * usually has none). Everyone else needs the permission.
 */
const READERS: Record<SubjectType, string[]> = {
  BOM: [BOM.dashboard, BOM.projects, BOM.myRequests, BOM.myDrafts],
  TEMPLATE: [BOM.templates, BOM.projects],
};

const orApprover = (type: SubjectType) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    const assigned = await prisma.bomApproval.count({ where: { ...subjectKey({ type, id: String(req.params.id) }), approverId: req.user.id } });
    if (assigned) return next();
    return allow("READ", ...READERS[type])(req, res, next);
  } catch (error) {
    return next(error);
  }
};

export const readOrApprover = orApprover("BOM");
export const readTemplateOrApprover = orApprover("TEMPLATE");

const router = Router();

router.use(authenticate);
// No module permission on these: the service only ever returns or changes the caller's own assignments.
router.get("/approvals/mine", handle((req) => service.mine(req.user.id, req.query)));

const paths: Array<[string, SubjectType]> = [["/projects", "BOM"], ["/structure-templates", "TEMPLATE"]];
for (const [path, type] of paths) {
  const subject = (req: Request): Subject => ({ type, id: String(req.params.id) });
  router.get(
    `${path}/:id/approvals`,
    orApprover(type),
    handle(async (req) => {
      if (type === "BOM") await bomAccessService.assertVisible(String(req.params.id), req.user);
      return service.history(subject(req), req.user.id);
    }),
  );
  router.post(`${path}/:id/approve`, handle((req) => service.approve(subject(req), req.user.id, req.body)));
  router.post(`${path}/:id/return`, handle((req) => service.returnToDraft(subject(req), req.user.id, req.body)));
}

export default router;
