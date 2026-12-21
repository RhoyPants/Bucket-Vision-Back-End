import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { structureController as controller } from "./structure-template.controller";
import { readTemplateOrApprover } from "../approval/approval.routes";

const router = Router();

router.use(authenticate);
router.get("/", allow("READ", BOM.templates, BOM.projects), controller.list);
router.get("/:id", readTemplateOrApprover, controller.get);
router.post("/:id/submit", allow("UPDATE", BOM.templates), controller.submit);
router.post("/", allow("CREATE", BOM.templates), controller.create);
router.put("/:id", allow("UPDATE", BOM.templates), controller.save);
router.post("/:id/duplicate", allow("CREATE", BOM.templates), controller.duplicate);
router.delete("/:id", allow("DELETE", BOM.templates), controller.remove);

export default router;
