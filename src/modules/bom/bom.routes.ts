import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { authorize } from "../../middleware/rbac.middleware";
import { getBomStatus } from "./bom.controller";
import { allow, BOM } from "./shared/bom.permission";
import { handle } from "./shared/bom.http";
import { PROCESS_TYPES } from "./shared/bom.process-types";
import reportTemplateRoutes from "./report-template/report-template.routes";
import itemRoutes from "./item/item.routes";
import uomRoutes from "./uom/uom.routes";
import priceRoutes from "./price-list/price.routes";
import itemMasterRoutes from "./item-master/item-master.routes";
import accessRoutes from "./access/access.routes";
import approvalRoutes from "./approval/approval.routes";
import projectRoutes from "./project/project.routes";
import structureTemplateRoutes from "./structure-template/structure-template.routes";

// Single entry point for the BOM Portal API (/api/bom). Mount BOM sub-features here.
const router = Router();

router.get("/status", authenticate, authorize("bom", "READ"), getBomStatus);

router.get("/process-types", authenticate, allow("READ", BOM.projects, BOM.templates, BOM.dashboard, BOM.myRequests, BOM.myDrafts), handle(async () => PROCESS_TYPES));
router.use("/access", accessRoutes);
router.use("/templates", reportTemplateRoutes);
router.use("/items", itemRoutes);
router.use("/uoms", uomRoutes);
router.use("/price-list", priceRoutes);
router.use("/item-master", itemMasterRoutes);
router.use(approvalRoutes);
router.use("/projects", projectRoutes);
router.use("/structure-templates", structureTemplateRoutes);

export default router;
