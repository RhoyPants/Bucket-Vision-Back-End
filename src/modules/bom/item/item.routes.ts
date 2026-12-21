import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { itemController as controller } from "./item.controller";

const router = Router();

router.use(authenticate);
router.get("/", allow("READ", BOM.items, BOM.projects, BOM.templates, BOM.priceList), controller.list);
router.post("/", allow("CREATE", BOM.items), controller.create);
router.put("/:id", allow("UPDATE", BOM.items), controller.update);

export default router;
