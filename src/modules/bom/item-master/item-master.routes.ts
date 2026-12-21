import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { handle } from "../shared/bom.http";
import { syncItemMaster } from "./item-master.sync";

const router = Router();

router.use(authenticate);
router.post("/sync", allow("UPDATE", BOM.items, BOM.uoms, BOM.priceList), handle(() => syncItemMaster()));

export default router;
