-- BOM approval steps, one row per approver per submission. Additive only.
CREATE TABLE "BomApproval" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "stepLabel" TEXT NOT NULL,
    "flowName" TEXT NOT NULL,
    "sequential" BOOLEAN NOT NULL,
    "requiresAll" BOOLEAN NOT NULL,
    "canReject" BOOLEAN NOT NULL,
    "approverId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "remarks" TEXT,
    "actedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BomApproval_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BomApproval_approverId_status_idx" ON "BomApproval"("approverId", "status");
CREATE INDEX "BomApproval_projectId_round_idx" ON "BomApproval"("projectId", "round");
ALTER TABLE "BomApproval" ADD CONSTRAINT "BomApproval_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BomProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BomApproval" ADD CONSTRAINT "BomApproval_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
