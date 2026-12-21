import { handle } from "../shared/bom.http";
import { structureService } from "./structure-template.service";

export const structureController = {
  list: handle(() => structureService.list()),
  get: handle((req) => structureService.get(String(req.params.id))),
  submit: handle((req) => structureService.submit(String(req.params.id), req.user.id)),
  create: handle((req) => structureService.create(req.body, req.user.id), 201),
  save: handle((req) => structureService.save(String(req.params.id), req.body)),
  duplicate: handle((req) => structureService.duplicate(String(req.params.id), req.user.id), 201),
  remove: handle((req) => structureService.remove(String(req.params.id))),
};
