---
name: supabase-migration
description: Use when a task needs a database change in hiplah - new or altered tables/columns, indexes, RLS policies, grants, or Postgres functions/RPCs - and must ship as a new numbered file in supabase/migrations with matching src/types/database.ts updates and a staging-first rollout. Do NOT use for read-only UI tweaks, CSS, copy changes, or API/route edits that only call existing tables and RPCs without changing the schema.
---

# Supabase migration protocol (hiplah)

Rules this skill applies are in `.agents/rules/supabase-security-and-sql.md`; read it first if not already loaded.

## 1. Scope the change
- Confirm a schema change is really required (could an existing column/RPC serve?).
- Read the latest 2-3 migrations and every earlier migration that defines the objects you touch:
  ```powershell
  Get-ChildItem supabase\migrations | Sort-Object Name | Select-Object -Last 3 Name
  Select-String -Path supabase\migrations\*.sql -Pattern '<table_or_function_name>'
  ```
  The **latest definition wins** (e.g. companion RPCs are defined in `015`, changed in `017`, locked down in `018`).
  Copy the current signature and grants from the latest file, not the first.

## 2. Create the file
- Name: next sequential number, `NNN_short_snake_summary.sql` (3 digits, no gaps, no reuse).
- Header:
  ```sql
  -- NNN_short_snake_summary.sql
  -- 1. <what and why>
  -- 2. <what and why>
  ```
- Prefer idempotent statements (`if not exists`, `drop ... if exists` before `create`).
- New table checklist: PK + FKs with `on delete` behavior, `created_at`/`updated_at` if edited,
  `enable row level security`, owner policies via `auth.uid()`, `revoke all ... from anon, authenticated`,
  explicit minimal `grant`, indexes for every FK/filter column.
- New column on `trip_plans`: add it to the column-level `grant select/insert/update` lists for `authenticated`
  (see `014`) or owner queries will fail.

## 3. Function / RPC audit (run on every function you add or recreate)
For each function, check and fix:
- [ ] `security definer` functions have `set search_path = public`; tables are `public.`-qualified.
- [ ] Every table has an alias and every column reference is qualified. Especially in `RETURNS TABLE` functions,
      search the body for bare output-column names:
      ```powershell
      Select-String -Path supabase\migrations\NNN_*.sql -Pattern '(?<![\.\w])(pin_version|share_token|companion_enabled|pin_hash|pin_salt|id|title)\b'
      ```
      Any hit outside the `returns table (...)` list or a `v_`/`p_` variable is a likely "column reference is ambiguous" error.
- [ ] Signature changed? `drop function if exists public.fn(<exact old types>);` before `create`.
- [ ] `revoke all on function public.fn(<types>) from public, anon, authenticated;` then the minimal `grant`
      (`service_role` for companion/rate-limit/internal; `anon, authenticated` only for public reads that
      re-check chapter visibility).
- [ ] Output never includes `pin_hash`, `pin_salt`, `pin_version` (except owner-only companion settings),
      or `trip_plans.share_token` for non-owners. No `tp.*`, `to_jsonb(tp)`, or `%rowtype` returned to clients.
- [ ] Writes on plan tables check ownership (`owner_id = auth.uid()`) or take `p_allow_owner` from a
      service-role caller; companion writes enforce caps (31 days, 40 stops/day, 200 stops/plan) and
      http/https URL checks in SQL.
- [ ] PIN/companion/share_token changes route through `owner_set_trip_plan_companion` so `pin_version` bumps.

## 4. Update TypeScript
- `src/types/database.ts` is hand-maintained (no generator). Update `Tables.<name>.Row/Insert/Update` and
  `Functions.<name>.Args/Returns` to match exactly.
- Update explicit select lists if columns were added: `PLAN_SELECT`/`DAY_SELECT`/`STOP_SELECT`
  (`src/lib/plans.ts`), `BUILDER_PHOTO_COLUMNS`/`VIEWER_PHOTO_COLUMNS` (`src/lib/data/chapters.ts`),
  and shared types in `src/lib/plan-types.ts` / `src/types/chapter.ts`.
- Callers of a recreated RPC must pass every new argument name exactly (`p_...`).
- Run `npx tsc --noEmit`, then `npm run lint` and `npm run build`; restart `npm run dev` after the build.

## 5. Rollout (run on staging/production only when explicitly requested by the user)
Output this block in your final message:

````markdown
### Migration NNN - run on STAGING first
Project: staging Supabase (paired with `dev` branch / R2 `hiplah-dev`) -> SQL Editor -> paste and run:
```sql
<full contents of supabase/migrations/NNN_*.sql>
```
Verify on staging:
- <query or UI check, e.g. `select column_name from information_schema.columns where table_name = '...'`>
- <anon cannot call/see X: `select has_function_privilege('anon', 'public.fn(<types>)', 'execute');` -> false>
Production: run the same file only during the `dev` -> `main` release, BEFORE merging (see release-dev-to-prod).
New env vars: <none | names>
````

## 6. Product paper
A new table, column users depend on, or security-boundary change triggers `.agents/rules/product-doc-sync.md`
(§6.2 schema range `001` through `NNN`, §6.4 security) once the feature is complete, not during WIP.
