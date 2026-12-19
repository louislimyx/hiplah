---
name: release-dev-to-prod
description: Use when preparing, auditing, or cutting a release PR from dev (staging) to main (production / hiplah.com). Scans main..dev for pending Supabase migrations, new env vars or dependencies, enforces the mandatory docs/PRODUCT_PAPER.md drift check, runs lint and build, and drafts the PR checklist plus post-deploy smoke test. Do NOT use for day-to-day feature work on dev, local bugfixes, or single-file edits.
---

# Release protocol: `dev` -> `main` (hiplah.com)

Only push to `main` or run SQL against production Supabase when explicitly requested by the user (after verifying on staging `hiplah-dev` and passing lint/build). Otherwise, prepare a verified release PR and exact operator rollout steps.

## 1. Sync branches & inspect `main..dev`
```powershell
git fetch origin
git status --short
git log --oneline origin/main..dev
git diff --stat origin/main..dev
```
Confirm the working tree is clean (or only contains intentional release prep edits) and you are on `dev`.

## 2. Scan for deployment prerequisites
Run these three checks against `origin/main..dev`:

1. **New SQL migrations (must run in Production Supabase BEFORE merging):**
   ```powershell
   git diff --name-status origin/main..dev -- supabase/migrations/
   ```
   For every added migration (`A`):
   - Verify it was already applied and tested on staging (`hiplah-dev`).
   - Confirm no earlier applied migration was modified (`M`) or deleted (`D`).
   - Audit it against `.agents/rules/supabase-security-and-sql.md` (`set search_path = public`, `revoke all` on new/recreated RPCs, no `pin_hash`/`pin_salt` leaks).

2. **New environment variables:**
   ```powershell
   git diff origin/main..dev -- src/ next.config.ts | Select-String -Pattern 'process\.env\.'
   ```
   Compare any newly referenced `process.env.*` names against the standard set (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `NEXT_PUBLIC_SITE_URL`). Flag any new var that must be configured in Vercel Production before deploy.

3. **New dependencies or config changes:**
   ```powershell
   git diff origin/main..dev -- package.json next.config.ts src/proxy.ts
   ```
   Note any Next.js/React/sharp/Supabase bumps or `proxy.ts` routing changes that warrant extra smoke testing.

## 3. Mandatory `docs/PRODUCT_PAPER.md` drift check
Compare every user-facing feature, route, migration, quota, or security change in `origin/main..dev` against `docs/PRODUCT_PAPER.md`:
- Read the changed routes/components/migrations directly (do not rely on commit messages alone).
- Check these sections specifically:
  - **§3 Product Suite & Feature Architecture:** New/changed user-facing behavior, routes, modals, hub CTAs.
  - **§6.1-§6.4 System, Data & Security Architecture:** Stack versions, schema range (`001` through `NNN`), new tables/columns, auth/RLS/RPC boundaries.
  - **§8 Quotas:** Any changes in `src/lib/quotas.ts`, `MAX_PLAN_DAYS`, or `planImport.ts` caps.
  - **§9 Codebase Verification & Technical Debt:** Move resolved items out of §9.3 ("Remaining Technical Debt"); remove stale deployment prerequisites once shipped.
  - **§10 Phased Product Roadmap:** Move shipped items out of "Now" / "Next" or mark completed.
- Apply **surgical edits only** (keep untouched sections intact; zero em-dashes). If no drift exists, state that explicitly in the PR summary.

## 4. Verification gate
Run all checks on `dev` after any doc-sync edits:
```powershell
Select-String -Path (Get-ChildItem -Recurse -File src -Include *.ts,*.tsx).FullName -Pattern ([char]0x2014)
npm run lint
npm run build
```
- Zero em-dashes in `src/`.
- Both `npm run lint` and `npm run build` must exit `0` clean.
- Reminder: restart `npm run dev` locally after `npm run build`.

## 5. Draft the PR checklist & post-deploy smoke test
Output a copy-ready PR description with:
- **Summary:** Concise bullet list of shipped changes from `main..dev`.
- **Pre-merge Production Checklist:**
  - [ ] Run listed SQL migration(s) in Production Supabase SQL Editor (exact filenames in order) - or `None`.
  - [ ] Add/verify Vercel Production env vars - or `None`.
  - [ ] Confirm `docs/PRODUCT_PAPER.md` drift check completed (list updated sections or `No drift`).
  - [ ] Confirm `npm run lint` and `npm run build` passed on latest `dev` commit.
- **Post-deploy Smoke Test (`https://www.hiplah.com`):**
  Tailor to the diff, always covering core invariants:
  - [ ] Auth & hubs: `/dashboard` and `/dashboard/plans` load cleanly (desktop + `390px` mobile, zero horizontal overflow).
  - [ ] Shared chapter (`/c/[shareToken]`): opens on Photo 1, reactions/notes work, `allow_downloads = false` returns `403` for non-owners, `allow_downloads = true` downloads HD + ZIP.
  - [ ] Plan & companion (`/dashboard/plans/[id]` and `/plan/[planToken]`): PIN unlock works, wrong PIN rejected, Option C view renders, public chapter itinerary shows only when `show_on_chapter = true`.
  - [ ] Feature-specific checks for everything shipped in this release.
