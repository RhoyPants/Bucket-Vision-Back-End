import { handle } from "../shared/bom.http";
import { itemService } from "./item.service";

export const itemController = {
  list: handle((req) => itemService.list(req.query)),
  create: handle((req) => itemService.create(req.body), 201),
  update: handle((req) => itemService.update(String(req.params.id), req.body)),
};
