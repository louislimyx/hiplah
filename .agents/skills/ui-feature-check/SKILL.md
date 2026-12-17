---
name: ui-feature-check
description: Use when building, modifying, or reviewing UI features, pages, modals, or styles in hiplah (src/components/**, src/app/**/page.tsx, *Client.tsx, *Hub.tsx, *Builder.tsx, or src/app/globals.css). Covers reusable control discovery, 390px mobile overflow checks, zero em-dash verification, lint/build gates, and manual QA checklists. Do NOT use for pure SQL migrations, backend-only API/lib refactors without UI changes, or release PR prep.
---

# UI feature check workflow (hiplah)

Rules this skill enforces live in `.agents/rules/frontend-editorial-and-mobile.md` (read it first if not loaded) and `docs/UX_FLOW_REDESIGN.md` (Hub / View / Edit 3-screen grammar, 2-tab editors).

## 1. Check reusable controls before writing new UI
Inspect and reuse existing components instead of re-implementing them:
- **Global navbar:** `PlanDashboardHeader`, `WorkspaceMenu`, `ProfileMenu`, `BrandMark` (wordmark left; quota pill on Chapters hub only; avatar + burger right; never put page actions in the global header).
- **Selectors & inputs:** `ChapterSelect` (searchable chapter picker), `CountrySelect` (region/country dropdown), `DateRangeSelect` (range calendar).
- **Plan & chapter views/modals:** `TripPlanOptionCView` (shared read-only plan layout for dashboard, companion `/plan/[planToken]`, and public chapter itinerary modal), `CreateChapterModal`, `CreatePlanModal`, `ShareQrModal`.
- **Heavy modals:** Register new heavy or rarely opened modals in `src/lib/lazy-modals.ts` and load via `next/dynamic(..., { ssr: false })`.
- **Styles:** Search `src/app/globals.css` for existing semantic classes (`.workspace-bar`, `.chapter-filter-bar`, `.subchapter-form`, `.country-select-trigger`) and `:root` tokens before adding new rules. Never reformat `globals.css`.

## 2. Implement with hiplah guardrails
- **Editorial restraint:** Matte charcoal (`--charcoal`), warm paper (`--paper`), warm sand (`--accent`), inline SVG icons only (`lucide-react` is not installed).
- **Image containment:** Any photo inside a fixed frame needs `width: 100%; height: 100%; object-fit: contain` to override Tailwind preflight `height: auto`. Never crop portrait/square photos.
- **Object URLs:** Pair every `URL.createObjectURL` with `URL.revokeObjectURL` on replace, close, and unmount.
- **Client/server boundary:** Never import `server-only` modules (`src/lib/plans.ts`, `planCompanionAuth.ts`, `guestToken.ts`, `supabase/service.ts`) into client components.
- **Native `<select>`:** Apply `appearance: none; -webkit-appearance: none` and the inline SVG chevron pattern from `.subchapter-form select` so iOS and Android render identically.
- **Copy voice:** Plain English, concise, zero em-dashes (`—`). Use `-`, `·`, or `:`. Contact email is `admin@hiplah.com`.

## 3. Automated checks (PowerShell)
Run these from the repo root after your edits:

1. **Zero em-dashes in `src/`:**
   ```powershell
   Select-String -Path (Get-ChildItem -Recurse -File src -Include *.ts,*.tsx).FullName -Pattern ([char]0x2014)
   ```
   Expected: zero matches.

2. **Check `URL.createObjectURL` pairing (if touched):**
   ```powershell
   Select-String -Path (Get-ChildItem -Recurse -File src -Include *.ts,*.tsx).FullName -Pattern 'createObjectURL|revokeObjectURL'
   ```

3. **Lint & production build (typechecks too):**
   ```powershell
   npm run lint
   npm run build
   ```
   Both must exit `0` cleanly. Remember: `npm run build` overwrites `.next/`, so **restart `npm run dev`** afterwards before local testing.

## 4. `390px` mobile & regression audit
Check every modified screen at `390px` viewport width (and desktop):
- [ ] **Zero horizontal page overflow:** `document.documentElement.scrollWidth <= window.innerWidth`. Only day-pill strips, filmstrips, and overview tables scroll horizontally (`overflow-x: auto`). Wrappers use `overflow-x: clip` (not `hidden`) so sticky Save bars stay sticky.
- [ ] **Inputs & long text:** Grid/flex items have `min-width: 0`; long titles/URLs wrap (`overflow-wrap: anywhere`) or truncate cleanly; `<select>` chevrons align on iOS/Android.
- [ ] **Modals:** Scroll inside modal body; actions stay thumb-reachable; no width exceeding `100vw - gutters`.
- [ ] **Protected regressions (check any touched area):**
  - Viewer opens on Photo 1 (`activeIndex === 0`); keyboard `ArrowLeft`/`ArrowRight`/`Escape`/`f` still work.
  - Chronological upload sort (`taken_at` -> `lastModified` -> filename) + manual sort + explicit Save.
  - `DuplicateUploadModal` (unique files don't block; copy renames `photo (2).jpg`; bulk actions at 2+).
  - `FailedUploadsPanel` retries with a fresh presigned URL.
  - Unsaved edits on day/subchapter/tab switch open the Confirm Prompt (`Save & continue` / `Discard` / `Stay`).
  - Plans Hub keeps a single `+ New Plan` CTA; `Import from AI` for existing plans stays inside Plan Editor.

## 5. Report & doc-sync check
- List 3-6 concise, specific manual test checks the user should click through (there is no automated test runner yet).
- Check `.agents/rules/product-doc-sync.md`: only update `docs/PRODUCT_PAPER.md` if this completes a net-new user-facing feature or route. For WIP passes, add a 1-line note flagging the section to update once settled.
