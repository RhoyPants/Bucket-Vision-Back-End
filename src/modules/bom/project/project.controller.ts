import { handle } from "../shared/bom.http";
import { projectService } from "./project.service";

export const projectController = {
  list: handle((req) => projectService.list(req.user)),
  myRequests: handle((req) => projectService.myRequests(req.user.id, req.query)),
  myDrafts: handle((req) => projectService.myDrafts(req.user.id)),
  get: handle((req) => projectService.get(String(req.params.id), req.user)),
  create: handle((req) => projectService.create(req.body, req.user.id), 201),
  save: handle((req) => projectService.save(String(req.params.id), req.body, req.user)),
  setStatus: handle((req) => projectService.setStatus(String(req.params.id), req.body, req.user)),
  setOutcome: handle((req) => projectService.setOutcome(String(req.params.id), req.body, req.user.id)),
  removeDraft: handle((req) => projectService.removeDraft(String(req.params.id), req.user.id)),
};
