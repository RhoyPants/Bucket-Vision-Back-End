import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { projectController as controller } from "./project.controller";
import { readOrApprover } from "../approval/approval.routes";

const router = Router();

router.use(authenticate);
router.get("/", allow("READ", BOM.dashboard), controller.list);
router.get("/my-requests", allow("READ", BOM.myRequests), controller.myRequests);
router.get("/my-drafts", allow("READ", BOM.myDrafts), controller.myDrafts);
router.get("/:id", readOrApprover, controller.get);
router.post("/", allow("CREATE", BOM.projects), controller.create);
router.put("/:id", allow("UPDATE", BOM.projects), controller.save);
// Submit (and return of a pre-workflow submission). Approve and return are in approval/.
router.patch("/:id/status", allow("UPDATE", BOM.projects), controller.setStatus);
// No module permission: the service allows only the requestor and the approvers of this BOM.
router.post("/:id/outcome", controller.setOutcome);
router.delete("/:id", allow("DELETE", BOM.myDrafts), controller.removeDraft);

export default router;
