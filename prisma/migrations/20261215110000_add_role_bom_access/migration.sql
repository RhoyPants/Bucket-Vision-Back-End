CREATE TABLE "RoleBomAccess" (
    "id" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    CONSTRAINT "RoleBomAccess_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RoleBomAccess_roleId_key_key" ON "RoleBomAccess"("roleId", "key");
CREATE INDEX "RoleBomAccess_key_idx" ON "RoleBomAccess"("key");
ALTER TABLE "RoleBomAccess" ADD CONSTRAINT "RoleBomAccess_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;
