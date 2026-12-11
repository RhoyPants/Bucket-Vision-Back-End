# VISION Production Backend Deployment Guide

AWS EC2 • Node.js / TypeScript • Prisma / PostgreSQL • PM2

Purpose: repeatable, safe deployment of a newly pushed backend Git branch, or new commits to the existing production branch.
(Source: `VISION_Production_Backend_Deployment_Guide.docx`)

## Production reference

| Item | Value |
|---|---|
| EC2 SSH user | `ubuntu` |
| EC2 host | `52.220.135.47` |
| SSH key | `$env:USERPROFILE\.ssh\vision-prod-key.pem` |
| Backend directory | `/home/ubuntu/Bucket-Vision-Back-End` |
| PM2 process | `bucket-backend` |
| Git remote | `origin` |
| Database | PostgreSQL (Prisma migrations) |
| Example branch | `BV-038-EmailNotificationsAndSubtaskOrdering` |

> Replace `BRANCH_NAME` with the exact new branch name. Commands run on Ubuntu/EC2 unless labeled PowerShell. Never paste secrets into logs or chats.

## A. Deployment WITHOUT database migration

### A1 — Connect to production (Windows PowerShell)
```powershell
ssh -i "$env:USERPROFILE\.ssh\vision-prod-key.pem" -o ServerAliveInterval=30 ubuntu@52.220.135.47
```

### A2 — Enter repo and check state
Stop if Git shows uncommitted changes; review or stash them before switching branches. Do not blindly restore files.
```bash
cd ~/Bucket-Vision-Back-End
pm2 status
git status
git branch --show-current
```

### A3 — Fetch the new branch and inspect its commit
Confirm the branch exists on GitHub and the fetched commit is the intended release.
```bash
git ls-remote --heads origin BRANCH_NAME
git fetch origin BRANCH_NAME
git log -1 --oneline FETCH_HEAD
```

### A4 — Switch to new branch OR update existing branch
Use ONLY when `BRANCH_NAME` does not yet exist locally:
```bash
git switch -c BRANCH_NAME FETCH_HEAD
```
If already on `BRANCH_NAME`:
```bash
git merge --ff-only FETCH_HEAD
```
If `BRANCH_NAME` exists locally but you are on a different branch:
```bash
git switch BRANCH_NAME
git merge --ff-only FETCH_HEAD
```

### A5 — Verify checked-out commit
```bash
git branch --show-current
git log -1 --oneline
git status
```

### A6 — Install, generate, and build
This path expects no migration, so the status command must say "Database schema is up to date!". If it reports pending migrations, STOP and follow Section B. If any command fails, do not restart PM2.
```bash
npm ci
npx prisma migrate status
npx prisma generate
npm run build
```

### A7 — Restart only after successful build
Ctrl+C exits the log viewer; it does not stop PM2. Confirm the app is online and new logs show successful startup.
```bash
pm2 restart bucket-backend --update-env
pm2 status
pm2 logs bucket-backend --lines 50
```

### A8 — Quick production verification
A 404 at `/` can be normal if no root route exists; test the actual health/API endpoint and the changed business feature. Check logs for fresh errors.
```bash
git log -1 --oneline
git status
curl -i http://localhost:3000/
```

## B. Deployment WITH database migration

Follow A1–A5 first: connect, verify a clean working tree, fetch, switch/update, and confirm the intended commit.

### B1 — Check pending migrations
Record the exact pending migration folder names. Production uses `migrate deploy`, never `migrate dev`.
```bash
npx prisma migrate status
```

### B2 — Review SQL before applying
Replace `MIGRATION_FOLDER` with the exact folder shown in status. Look for DROP TABLE, DROP COLUMN, destructive data updates, locks, and other breaking changes.
```bash
ls prisma/migrations
cat prisma/migrations/MIGRATION_FOLDER/migration.sql
```
> Before destructive or risky migrations, confirm a usable RDS snapshot/backup, recovery plan, and maintenance window as appropriate. A successful snapshot request is not the same as a completed backup.

### B3 — Install dependencies and generate Prisma client
Stop if installation or generation fails.
```bash
npm ci
npx prisma generate
```

### B4 — Apply reviewed production migration
Proceed only after the SQL and backup/recovery requirements have been approved. Status must report the schema is up to date. If migration fails, STOP; do not run ad-hoc fixes or restart.
```bash
npx prisma migrate deploy
npx prisma migrate status
```

### B5 — Build and restart
Restart ONLY if migration and build succeeded. Test the affected database-backed workflows immediately.
```bash
npm run build
pm2 restart bucket-backend --update-env
pm2 status
pm2 logs bucket-backend --lines 50
```

## C. Common Git / deployment problems

- `fatal: not a git repository` → run `cd ~/Bucket-Vision-Back-End` first.
- "Already up to date" but GitHub has newer code → fetch the exact branch and merge `FETCH_HEAD` (see A3–A4).
- `starting point origin/BRANCH_NAME is not a branch` → use `git fetch origin BRANCH_NAME`, then `git switch -c BRANCH_NAME FETCH_HEAD` instead of relying on remote tracking.
- Local `package.json` / `package-lock.json` modified → review/stash local EC2 changes before switching or pulling. Prefer committing dependency fixes in the developer repo and deploying them from GitHub.
- TypeScript module not found → check `package.json` and lockfile in the branch; fix and push dependency declarations, then `npm ci`. Avoid permanent server-only dependency edits.
- PM2 online but feature fails → inspect fresh PM2 logs, env configuration, IAM permissions, API responses, and affected workflows. "Online" alone does not prove the release works.

## D. Release checklist

- [ ] Correct Git branch and commit confirmed
- [ ] Working tree clean before deployment
- [ ] Dependencies installed successfully
- [ ] Prisma status checked; migration reviewed and backed up if needed
- [ ] TypeScript build completed successfully
- [ ] PM2 online with no new startup errors
- [ ] Production endpoint and changed feature tested

**Security:** keep production `.env` intact. EC2 uses its IAM role for AWS access; do not add static AWS keys to production environment variables.
