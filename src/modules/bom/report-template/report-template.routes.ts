import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { reportTemplateController } from "./report-template.controller";

// Under the "bom" permission for now. Give report templates their own module key when roles need to differ.
const router = Router();

router.use(authenticate);
router.get("/", allow("READ", BOM.reportTemplates), reportTemplateController.list);
router.get("/:id", allow("READ", BOM.reportTemplates), reportTemplateController.get);
router.post("/", allow("CREATE", BOM.reportTemplates), reportTemplateController.create);
router.put("/:id", allow("UPDATE", BOM.reportTemplates), reportTemplateController.save);
router.patch("/:id/archive", allow("UPDATE", BOM.reportTemplates), reportTemplateController.setArchived);
router.delete("/:id", allow("DELETE", BOM.reportTemplates), reportTemplateController.remove);

export default router;
