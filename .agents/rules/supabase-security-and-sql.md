---
trigger: model_decision
description: Apply when creating or editing SQL migrations in supabase/migrations, Postgres functions/RPCs, RLS policies or grants, Supabase queries, or any route handler under src/app/api/**. Covers migration numbering, PL/pgSQL alias rules, SECURITY DEFINER hygiene, companion PIN/cookie invalidation, and staging-vs-prod rollout.
---

# Supabase security & SQL rules

Universal data invariants (no PIN/share_token leaks, no anon writes on plan tables, 403 download gating,
photo-safe sync) are in `/AGENTS.md`. This file adds the mechanics. For authoring a migration end to end,
use the `supabase-migration` skill.

## Migrations
- Files are `supabase/migrations/NNN_snake_case_summary.sql`, strictly sequential 3-digit numbers
  (latest is the highest existing number; never reuse, renumber, or edit a migration already applied to prod).
  Fix mistakes with a new migration.
- There is no `supabase/config.toml`; migrations are applied by hand in the Supabase SQL Editor:
  staging project first (pairs with `dev` / R2 `hiplah-dev`), production (`main` / R2 `hiplah`) only at release.
- Start the file with a `-- NNN_name.sql` header and a numbered list of what it does (see `018`).
- Make it re-runnable where practical: `add column if not exists`, `create index if not exists`,
  `drop constraint if exists` before `add constraint`, `drop policy if exists` before `create policy`.
- Every schema change also updates the hand-maintained `src/types/database.ts` (Tables + Functions) and,
  if columns are added, the explicit select lists (`PLAN_SELECT`/`DAY_SELECT`/`STOP_SELECT` in `src/lib/plans.ts`,
  `BUILDER_PHOTO_COLUMNS`/`VIEWER_PHOTO_COLUMNS` in `src/lib/data/chapters.ts`).

## Functions / RPCs
- Every `security definer` function declares `set search_path = public` and schema-qualifies tables (`public.x`).
- `RETURNS TABLE (...)` output columns are PL/pgSQL variables. Any table column with the same name
  (`pin_version`, `share_token`, `companion_enabled`, `id`...) is ambiguous unless qualified. Always alias every
  table (`public.trip_plans as tp`) and qualify every column reference, including in `UPDATE ... SET x = tp.x + 1`,
  `WHERE`, and `RETURNING tp.*`. Pattern to copy: `owner_set_trip_plan_companion` in `015`.
- `create or replace` cannot change argument types or return type. To change a signature:
  `drop function if exists public.fn(<exact old arg types>);` then create. Otherwise you silently create an
  overload and the old one keeps its old grants (this is why `018` drops the `companion_*` functions first).
- New functions get `EXECUTE` granted to `PUBLIC` by default. After every create/recreate:
  `revoke all on function public.fn(<args>) from public, anon, authenticated;` then grant only what is needed.
  - Companion auth + mutation RPCs (`get_trip_plan_companion_*`, `companion_*`): `service_role` only.
  - Rate limit RPCs (`consume_rate_limit`, `check_rate_limit_count`, `record_rate_limit_event`, `clear_rate_limit_bucket`): `service_role` only.
  - Public read RPCs (e.g. `get_public_chapter_trip_plan`): `anon, authenticated`, and they must re-check
    chapter visibility (`visibility in ('shareable','profile') or owner_id = auth.uid()`) inside the function.
- Public/companion payloads are built with explicit `jsonb_build_object` field lists. Never return `tp.*`,
  `to_jsonb(tp)`, or a row type that contains `pin_hash`, `pin_salt`, `pin_version`, or `share_token`.
- Owner RPCs check `owner_id = auth.uid()` in SQL; service-role RPCs take an explicit `p_allow_owner` flag
  and the route decides it after verifying the session. Enforce caps in SQL too (40 stops/day, 200/plan, 31 days).

## Grants & RLS
- Plan tables: `revoke all` from `anon, authenticated`, then column-scoped grants to `authenticated` only
  (`014`). `pin_hash`/`pin_salt` SELECT stays revoked. New columns on `trip_plans` need an explicit column grant
  or the owner UI silently gets nulls/permission errors.
- `photo_notes`: column SELECT excludes `guest_token_hash` and `user_id`; guest edits/deletes go through
  `update_own_photo_note` / `delete_owned_photo_note` / `get_photo_notes_with_permissions`.
- Every new table: `enable row level security` in the same migration, owner policies using `auth.uid()`,
  and explicit `revoke`/`grant`. Service-only tables (like `rate_limit_events`) revoke everything from clients.

## Companion PIN & cookies (`src/lib/planCompanionAuth.ts`)
- PINs: 4-8 digits, `scryptSync(pin, 16-byte hex salt, 64)`, compare with `timingSafeEqual`, 350ms delay on
  failure, throttle 8 failures / 15 min per IP+token via the durable rate-limit RPCs (memory fallback only).
- Session cookie is HMAC-SHA256 keyed by `${pin_hash}:${pin_salt}` and binds `planId` + `pinVersion`.
  Any change to PIN, `companion_enabled`, or `share_token` must go through `owner_set_trip_plan_companion`,
  which bumps `pin_version` and thereby invalidates every existing cookie. Never update those columns directly,
  never add a separate session table or static secret, never extend cookie lifetime beyond 30 days.
- Guest note tokens (`src/lib/guestToken.ts`): 32 random bytes in `HttpOnly` cookie, only the SHA-256 hash
  is stored. Never log or return the raw token.

## Route handlers (`src/app/api/**`)
- Next 16: dynamic `params` is a Promise (`type Context = { params: Promise<{ id: string }> }`, then
  `const { id } = await context.params`).
- Order: authenticate (`supabase.auth.getUser()`; `getClaims()` is only for the session refresh in `src/proxy.ts`)
  -> validate IDs/input (`isUuid`, `parseRequiredText`, `parseMapUrl` http/https only) -> authorize -> mutate ->
  return explicit fields. Reuse `getOwnedPlan` / `getOwnedDay` (`src/lib/plans.ts`) and
  `src/lib/planCompanionServer.ts` instead of re-implementing ownership or cookie checks.
- Status conventions: 400 invalid input, 401 unauthenticated, 403 not owner / downloads disabled,
  404 missing child row, 409 conflict (e.g. chapter already linked), 429 throttled.
- Public write endpoints (notes, reactions, unlock) keep the honeypot + `src/lib/rate-limit.ts` throttles.
- Batched `.in()` lookups use `fetchRowsInChunks` (`src/lib/data/chapters.ts`) instead of unbounded queries.
- R2 keys stay under `chapters/{chapterId}/{originals|display|thumbs}/`; delete R2 objects when rows are deleted
  and clean up derivatives on processing failure.
