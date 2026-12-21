import { handle } from "../shared/bom.http";
import { priceService } from "./price.service";

export const priceController = {
  list: handle((req) => priceService.list(req.query)),
  create: handle((req) => priceService.create(req.body), 201),
  update: handle((req) => priceService.update(String(req.params.id), req.body)),
};
