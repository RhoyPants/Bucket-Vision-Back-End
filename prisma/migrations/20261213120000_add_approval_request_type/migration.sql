-- Approval flows now say what they approve. Additive: existing flows become VISION project flows.
CREATE TYPE "ApprovalRequestType" AS ENUM ('VISION_PROJECT', 'BOM', 'PROGRESS_DECREASE');

ALTER TABLE "ApprovalFlow" ADD COLUMN "requestType" "ApprovalRequestType" NOT NULL DEFAULT 'VISION_PROJECT';

-- At most one flow in use per request type.
CREATE UNIQUE INDEX "ApprovalFlow_one_default_per_type" ON "ApprovalFlow"("requestType") WHERE "isDefault";
