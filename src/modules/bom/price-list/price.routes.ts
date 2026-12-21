import { Router } from "express";
import { authenticate } from "../../../middleware/auth.middleware";
import { authorize } from "../../../middleware/rbac.middleware";
import { allow, BOM } from "../shared/bom.permission";
import { priceController as controller } from "./price.controller";

const router = Router();

router.use(authenticate);
router.get("/", allow("READ", BOM.priceList), controller.list);
router.post("/", allow("CREATE", BOM.priceList), controller.create);
router.put("/:id", allow("UPDATE", BOM.priceList), controller.update);

export default router;
