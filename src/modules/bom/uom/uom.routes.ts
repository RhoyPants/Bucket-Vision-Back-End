import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { handle } from "../shared/bom.http";
import { uomService as service } from "./uom.service";

const router = Router();

router.use(authenticate);
router.get("/", allow("READ", BOM.uoms, BOM.items, BOM.projects, BOM.templates, BOM.priceList), handle((req) => service.list(req.query)));
router.post("/", allow("CREATE", BOM.uoms), handle((req) => service.create(req.body), 201));
router.put("/:id", allow("UPDATE", BOM.uoms), handle((req) => service.update(String(req.params.id), req.body)));

export default router;
