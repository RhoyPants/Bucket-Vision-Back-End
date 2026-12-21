import express from "express";
import incidentWorkflowRoutes from "./modules/admin/incident-workflows/incident-workflow.routes";
import escalationNotificationMatrixRoutes from "./modules/admin/escalation-notification-matrices/escalation-notification-matrix.routes";
import incidentTypeRoutes, { incidentTypeLookupRouter } from "./modules/admin/incident-types/incident-type.routes";
import cors from "cors";
import userRoutes from "./modules/user/user.routes";
import authRoutes from "./modules/auth/auth.routes";
import { authenticate } from "./middleware/auth.middleware";
import roleRoutes from "./modules/role/role.routes";
import moduleRoutes from "./modules/module/module.routes";
import projectRoutes from "./modules/project/project.routes";
import taskRoutes from "./modules/task/task.routes";
import subtaskRoutes from "./modules/subtask/subtask.routes";
import scopeRoutes from "./modules/scope/scope.routes";
import phaseRoutes from "./modules/phase/phase.routes";
import progressRoutes from "./modules/progress/progress.routes";
import approvalRoutes from "./modules/approval/approval.routes";
import approvalFlowRoutes from "./modules/admin/approval-flows/approval.flow.routes";
import adminProjectApprovalRoutes from "./modules/admin/project/admin.project.approval.routes";
import approvalStepUserRoutes from "./modules/approval/approval-step-user/approval-step-user.routes";
import versioningRoutes from "./modules/versioning/versioning.routes";
import calendarRoutes from "./modules/calendar/calendar.routes";
import holidayRoutes from "./modules/admin/holidays/holiday.routes";
import geographicalRoutes from "./modules/geographical/geographical.routes";
import businessUnitRoutes from "./modules/business-unit/business-unit.routes";
import projectDashboardRoutes from "./modules/project-dashboard/project-dashboard.routes";
import incidentReportRoutes from "./modules/incident-report/incident-report.routes";
import uploadRoutes from "./modules/uploads/upload.routes";
import dashboardRoutes from "./modules/dashboard/dashboard.routes";
import workBreakdownMaintenanceRoutes from "./modules/admin/work-breakdown-maintenance/work-breakdown-maintenance.routes";
import reportRoutes from "./reports/routes/report.routes";
import notificationRoutes from "./modules/notification/notification.routes";
import discussionRoutes from "./modules/discussion/discussion.routes";
import viscussionInboxRoutes from "./modules/discussion/viscussion-inbox.routes";
import projectAccessRoutes from "./modules/project-access/project-access.routes";
import pinMasterRoutes from "./modules/pin-master/pin-master.routes";
import emailRoutes from "./modules/email/email.routes";
import bomRoutes from "./modules/bom/bom.routes";

const app = express();
app.use(cors({
  origin: [
    "http://localhost:3000",
    "http://localhost:3001",
    "https://localhost:3001",
    "https://itemmaster.globalvisions.com.ph:3001",
    "https://itemmaster.globalvisionsinc.com.ph:3001",
    "https://itemmaster.globalvisionsinc.com.ph",
    "https://bucket-vision-exp.vercel.app",
    "https://vision.globalvisionsinc.com.ph"
  ],
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type", "Authorization"],
  exposedHeaders: ["Content-Disposition", "X-Health-Rules-Version"],
}));

// A BOM of several thousand rows is a few MB of JSON. The parser that runs first decides the limit, so this one comes before the default.
app.use("/api/bom", express.json({ limit: "10mb" }));
app.use(express.json());

app.get("/", (req, res) => {
  res.send("Bucket Vision API ");
});
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/modules", moduleRoutes);
app.use("/api/project-access", projectAccessRoutes);
app.use("/api/viscussion", viscussionInboxRoutes);
app.use("/api/projects/:projectId/discussions", discussionRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/subtasks", subtaskRoutes);
app.use("/api/scopes", scopeRoutes);
app.use("/api/phases", phaseRoutes);
app.use("/api/progress", progressRoutes);
app.use("/api/approvals", approvalRoutes);
app.use("/api/admin/approval-flows", approvalFlowRoutes);
app.use("/api/admin/projects", adminProjectApprovalRoutes);
app.use("/api/admin/approval/steps", approvalStepUserRoutes);
app.use("/api/admin/holidays", holidayRoutes);
app.use("/api/versioning", versioningRoutes);
app.use("/api/calendar", calendarRoutes);
app.use("/api/geographical", geographicalRoutes);
app.use("/api/business-units", businessUnitRoutes);
app.use("/api/project-dashboards", projectDashboardRoutes);
app.use("/api/incidents", incidentReportRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/admin/incident-workflows", incidentWorkflowRoutes);
app.use("/api/admin/escalation-notification-matrices", escalationNotificationMatrixRoutes);
app.use("/api/admin/incident-types", incidentTypeRoutes);
app.use("/api/incident-types", incidentTypeLookupRouter);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/admin/work-breakdown-maintenance", workBreakdownMaintenanceRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/pin-masters", pinMasterRoutes);
app.use("/api/emails", emailRoutes);
app.use("/api/bom", bomRoutes);
    

app.get("/test-auth", authenticate, (req: any, res) => {
  res.json({
    message: "Authenticated!",
    user: req.user,
  });
});

export default app;
