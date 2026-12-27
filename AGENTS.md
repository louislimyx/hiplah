<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# hiplah - Agent Operating Guide

Canonical instructions for all agents (Antigravity, Copilot, Claude Code). Domain detail lives in
`.agents/rules/*.md` (loaded on demand) and multi-step procedures in `.agents/skills/*/SKILL.md`.
Do not duplicate rules from those files here.

## Snapshot
- hiplah (`hiplah.com`): ad-free photo **Chapters** (live), itinerary **Plan** (beta), **Finance** (planned).
  Positioned for trips, celebrations, and special moments - never "travel-only".
- Next.js 16.5 App Router + React 19.3 + TypeScript strict, `@/*` -> `src/*`. Request middleware is
  `src/proxy.ts` (Next 16 `proxy`, not `middleware.ts`).
- Styling: Tailwind 4 via `@tailwindcss/turbopack` + the monolithic editorial stylesheet `src/app/globals.css`.
- Supabase (Postgres + Google OAuth + RLS + `SECURITY DEFINER` RPCs). Media on Cloudflare R2
  (`hiplah-dev` bucket = staging, `hiplah` = prod) via presigned URLs, `sharp` for WebP derivatives.
- Vercel: branch `dev` -> staging, branch `main` -> production. Work lands on `dev`; releases are `dev` -> `main` PRs.

## Commands (npm; no test runner exists yet)
| Task | Command |
| :--- | :--- |
| Dev server | `npm run dev` |
| Lint | `npm run lint` (bare `eslint`, flat config in `eslint.config.mjs`) |
| Production build (also typechecks) | `npm run build` |
| Typecheck only (no script defined) | `npx tsc --noEmit` |

- `npm run build` overwrites `.next/`; **restart `npm run dev` afterwards** or the dev server serves stale/broken chunks.
- Done means: `npm run lint` and `npm run build` both pass clean.
- Run `npm run test:unit` (Vitest, ~2s) after logic, parser, sanitizer, finance-math, or security-helper edits.
- Run `npm run test:e2e` (Playwright, Chromium + WebKit, serves a production build via `next start`, so run `npm run build` first) after UI, CSS, or navigation edits; `npm run test:guardrails` runs both.
- Env var names live in `.env.local` (never print values): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`
  (optional `NEXT_PUBLIC_SITE_URL`). New vars must also be added to Vercel staging + production.

## Hard security & data invariants
1. Never expose `pin_hash`, `pin_salt`, `pin_version`, or `trip_plans.share_token` in `/c/[shareToken]` props,
   public RPC payloads, or any response to a non-owner. Never select `*` from `trip_plans` for client-bound data.
2. No broad `anon` RLS/grant write access on `trip_plans`, `trip_plan_days`, `trip_plan_stops`. Companion and
   public-chapter itinerary access goes only through narrow `SECURITY DEFINER` RPCs with `SET search_path = public`.
3. `SUPABASE_SERVICE_ROLE_KEY` / `createServiceClient()` (`src/lib/supabase/service.ts`) is server-only and used
   only after verifying an owner session or companion HMAC cookie. Modules with `import "server-only"`
   (`plans.ts`, `planCompanionAuth.ts`, `guestToken.ts`, `service.ts`) must never be imported by client components.
4. Keep server-side `403` enforcement of `allow_downloads` (subchapters inherit the parent) in
   `/api/photos/[photoId]/download` and `/api/chapters/[shareToken]/download-manifest`. Owners always download.
5. WebP `thumb`/`display` derivatives stay metadata-stripped (sharp default: never add `.withMetadata()` /
   `.keepMetadata()`). GPS is only stored via the validated `readSafeGps` path in `api/uploads/process`.
   HD originals intentionally keep camera EXIF (documented in `/privacy`); changing that is a product decision.
6. Plan <-> chapter sync must never auto-delete subchapters that contain photos.
7. Quotas live in `src/lib/quotas.ts` + `MAX_PLAN_DAYS` in `src/lib/plans.ts` and are enforced server-side
   (presign **and** process). Never rely on client-only limits.

## Hard UX & copy invariants
- Matte charcoal + warm sand/paper editorial style; photography carries the color. No heavy UI kits
  (MUI/Chakra/Ant); icons are inline SVG (`lucide-react` is not installed).
- **Zero em-dashes** in UI copy (use `-`, `·`, or `:`). Contact email is `admin@hiplah.com`.
- Global top navbar stays minimal across top-level Hub/Account pages (`/dashboard`, `/offline`, `/dashboard/profile`
  via `PlanDashboardHeader` + `WorkspaceMenu`): wordmark left; ONLY a single far-right unified `≡` menu button right
  (no separate avatar button or quota text in the top bar). Inside detail workspaces (`/dashboard/{chapters,plans,vault,finance}/[id]`)
  and Sample Previews (`/demo/{chapter,plan,vault,finance}`), the top bar morphs into a single sticky `52px`/`56px`
  contextual bar (`UnifiedWorkspaceHeader`, parameterized by `mode: 'owner' | 'sample'`: `<-` back left; centered
  `Chapter | Plan | Vault | Finance` module tabs on desktop `>= 768px`; primary contextual actions + `≡` or single CTA
  right) to avoid stacking two headers. Never maintain separate forked designs for Sample vs. Actual: implement UI
  changes to `Chapter`, `Plan`, `Vault`, `Finance`, or the workspace top bar in the shared component tree. Inside the
  `≡` dropdown, strict order: `Navigation -> Profile Info -> Quota -> Account Links -> Sign out`.
- Multi-select (`Select` / `Manage`) buttons follow the **Beside Count** rule across all 5 surfaces (Chapters Hub,
  Plans Hub, Finance Hub, Chapter Builder Subchapters + Photos, Expense Tracker Entries): one subtle secondary
  utility button placed immediately beside its item count (hidden when count is `0`), never mixed into filter
  controls on desktop or pushed away from the count.
- On `/dashboard/finance`, the full `QuickCurrencyConverter` (including Base currency selector) sits at the very top
  of the page above the Finance header and tracker cards; on `/dashboard/finance/[id]`, toggling `FX` opens it inline
  at the top above the tracker header.
- Zero horizontal page overflow at `390px`; horizontal scroll only inside strips/filmstrips; custom `<select>`
  chevrons must render identically on iOS and Android.
- Details and regression list: `.agents/rules/frontend-editorial-and-mobile.md`.

## Where things are decided
| Topic | Source of truth |
| :--- | :--- |
| Product scope, routes, schema, quotas, security model, roadmap | `docs/PRODUCT_PAPER.md` |
| Hub/View/Edit grammar, 2-tab editors, save/sync/confirm prompt | `docs/UX_FLOW_REDESIGN.md` |
| SQL, RLS, RPCs, API routes | `.agents/rules/supabase-security-and-sql.md` |
| Components, pages, CSS | `.agents/rules/frontend-editorial-and-mobile.md` |
| When/how to update the product paper | `.agents/rules/product-doc-sync.md` |
| Schema type definitions (hand-maintained, not generated) | `src/types/database.ts` |

Read the docs; do not copy them into code comments or new files. `docs/PRODUCT_PAPER.md` is updated
surgically only for net-new features and is verified against code before every `dev` -> `main` release
(see the `release-dev-to-prod` skill). `docs/prd.md` is the historical brief, not current truth.

## Working agreements
- Workspace skills: `supabase-migration` (any schema/RPC change), `ui-feature-check` (UI work),
  `release-dev-to-prod` (release PRs).
- Large files: `globals.css` (~12.5k lines), `ChapterBuilder.tsx` (~3.6k), `TripPlanWorkspace.tsx` (~2.1k),
  `ChapterViewer.tsx` (~1.7k). Search before reading; make surgical edits; never reformat whole files.
- Windows dev machine: PowerShell 5.1, paths with `[id]` need `-LiteralPath`.
- Never commit `.env*`. Only push to `main` or run SQL against production Supabase when the user explicitly requests it (always run migrations on staging `hiplah-dev` first and pass `npm run lint` + `npm run build` before shipping to production).
