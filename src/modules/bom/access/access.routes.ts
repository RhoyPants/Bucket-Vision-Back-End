import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { handle } from "../shared/bom.http";
import { definitions } from "./access.rules";
import { bomAccessService as service } from "./access.service";

// Mounted at /api/bom/access. Drives the "BOM Access" tab of Settings > Roles.
const router = Router();

router.use(authenticate);
router.get("/definitions", handle(async () => definitions()));
router.get("/roles/:roleId", authorize("settings_roles", "READ"), handle((req) => service.view(String(req.params.roleId))));
router.put("/roles/:roleId", authorize("settings_roles", "UPDATE"), handle((req) => service.save(String(req.params.roleId), req.body?.keys, req.user)));
router.post("/roles/:roleId/sync", authorize("settings_roles", "UPDATE"), handle((req) => service.sync(String(req.params.roleId), req.user)));

export default router;
