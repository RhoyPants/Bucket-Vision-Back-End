import { handle } from "../shared/bom.http";
import { templateService } from "./report-template.service";

export const reportTemplateController = {
  list: handle(() => templateService.list()),
  get: handle((req) => templateService.get(String(req.params.id))),
  create: handle((req) => templateService.create(req.body, req.user.id), 201),
  save: handle((req) => templateService.save(String(req.params.id), req.body, req.user.id)),
  setArchived: handle((req) => templateService.setArchived(String(req.params.id), req.body, req.user.id)),
  remove: handle((req) => templateService.remove(String(req.params.id))),
};
