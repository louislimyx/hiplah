---
trigger: model_decision
description: Apply when editing React components in src/components/**, route UI in src/app/**/page.tsx or src/app/**/*Client.tsx / *Hub.tsx / *Builder.tsx, or styles in src/app/globals.css. Covers editorial tokens, 390px mobile layout, image containment, lazy modals, object URL cleanup, and the protected UX regressions list.
---

# Frontend editorial & mobile rules

Universal UX/copy invariants (no em-dashes, minimal navbar, 390px no-overflow, select chevrons, contact email)
are in `/AGENTS.md`. Layout grammar (Hub / View / Edit, 2-tab editors, Save + Sync pills, Confirm Prompt) is
defined in `docs/UX_FLOW_REDESIGN.md`. For a full build-and-verify loop use the `ui-feature-check` skill.

## Tokens & styling
- Use the CSS variables in `src/app/globals.css` `:root`: `--charcoal #121212`, `--charcoal-raised #191918`,
  `--paper #f7f6f2`, `--paper-muted`, `--paper-faint`, `--line`, `--line-strong`, `--accent #d6c7a9`,
  `--accent-bright #e8dfc8`, `--font-serif` (Playfair, titles/wordmark), `--font-sans` (Inter, UI).
  Calendar/category colors come from `src/config/brandPalette.ts`. Do not introduce new hex colors ad hoc.
- Most styling is semantic classes in `globals.css` (~12.5k lines), not Tailwind utilities. Before adding a class,
  search for an existing one (`.workspace-bar`, `.site-header`, `.chapter-filter-bar`, `.subchapter-form`...).
  Append new rules near the related block; never reorder or reformat existing blocks (cascade order matters,
  several mobile overrides rely on coming later in the file).
- Square editorial corners (`border-radius: 0`) on inputs/selects/triggers, 44px control height, hairline borders.

## Mobile (390px) discipline
- Grids/flex children that contain text or inputs need `min-width: 0`; inputs/selects `width: 100%; max-width: 100%;
  box-sizing: border-box`. Long titles/URLs need `overflow-wrap: anywhere` or ellipsis.
- Only day-pill strips, filmstrips, and overview tables may scroll horizontally (`overflow-x: auto` on that element);
  the page itself must never. Use `overflow-x: clip` (not `hidden`) on wrappers so sticky bars keep working.
- Native `<select>`: `appearance: none; -webkit-appearance: none;` + the inline SVG chevron `background-image`
  used by `.subchapter-form select` (stroke `%23b5b0a7`, `right 12px center`, `14px`), with right padding for it.
  Custom dropdowns (`CountrySelect`, `DateRangeSelect`) use the `.country-select-trigger` / `.date-range-trigger` SVG.
- Modals: thumb-reachable bottom actions, scroll inside the modal body, no fixed widths above `100vw - gutters`.

## Images
- Never crop photos. Tailwind preflight sets `img { height: auto; max-width: 100% }`, so `object-fit: contain`
  alone does nothing inside a fixed box: give the `img` explicit `width: 100%; height: 100%` (see
  `.duplicate-upload-preview img`). Portrait/square photos letterbox inside the widescreen stage.
- Viewer keyboard contract (`ChapterViewer.tsx`): `ArrowLeft`/`ArrowRight` navigate, `Escape` exits cinema/lightbox,
  `f` toggles cinema. Keep it when touching the viewer.

## Performance & resource hygiene
- Heavy or rarely opened modals load via `next/dynamic` with `ssr: false` using the shared loaders in
  `src/lib/lazy-modals.ts` (also used for hover/focus prefetch). Add new heavy modals there; do not import
  `d3-geo`, `topojson-client`, `world-atlas`, `qrcode`, `heic-to`, or `client-zip` statically into page bundles.
- Every `URL.createObjectURL` needs a matching `URL.revokeObjectURL` on replace, close, and unmount
  (patterns: `DuplicateUploadModal.tsx`, `ShareQrModal.tsx`). Never revoke a URL still rendered in an `<img>`.
- Client components cannot import `server-only` modules (`src/lib/plans.ts`, `planCompanionAuth.ts`,
  `guestToken.ts`, `supabase/service.ts`); shared types live in `src/lib/plan-types.ts` / `src/types/*`.

## Navigation, Multi-Select & Finance Layout Rules
- **Single-source Sample & Actual UI (no forked designs):** UI changes to `Chapter`, `Plan`, `Vault`, `Finance`, or the
  workspace top bar must be implemented in the shared component tree (`UnifiedWorkspaceHeader`,
  `ChapterPresentationWorkspace`, `ChapterViewer`, `TripPlanOptionCView`, `VaultBookingCard`, `QuickCurrencyConverter`)
  parameterized by `mode` (`'owner' | 'sample' | 'public' | 'companion'`) rather than forked separately for `/demo/*` vs.
  `/dashboard/*`. Module tab order is always `Chapter | Plan | Vault | Finance`, centered in the single sticky `56px`
  desktop bar (`>= 768px`) and tucked into a single-row mobile tab bar below `768px`. Owner-only controls render only
  in `owner` mode and never leak into Sample, Public, or Companion views.
- **Single far-right unified `≡` menu (`PlanDashboardHeader` + `UnifiedWorkspaceHeader` + `WorkspaceMenu`):** Top-level
  Hub/Account pages (`/dashboard`, `/offline`, `/dashboard/profile`) use `PlanDashboardHeader` with the `hiplah` wordmark
  on the far left and ONLY the single `≡` hamburger button anchored strictly to the far right edge. Detail workspaces
  (`/dashboard/{chapters,plans,vault,finance}/[id]`) morph into a single sticky `52px`/`56px` contextual top bar via
  `UnifiedWorkspaceHeader` (`<-` back left; primary actions + `≡` far right) so two headers never stack. Dropdown order:
  `Navigation` (`Home`, `Offline Packs`) -> divider -> `Profile Info` (avatar, name, email) + `Quota`
  (chapters + storage usage) -> divider -> `Account Links` (`Profile Settings`, `View Public Profile`, `Install on Mobile`)
  -> divider -> `Sign out`.
- **Beside Count multi-select rule (`.bulk-select-utility-btn`):** Every `Select` / `Manage` button uses one subtle
  secondary utility style (hidden when count is `0`, warm-sand active `Done` state when `BulkActionBar` is open) and
  sits immediately beside its item count:
  1. Chapters Hub: desktop beside `N chapters`; at `390px` mobile, anchored right on the `Filters / Calendar / Map` utility row.
  2. Plans Hub: immediately beside `N plans`.
  3. Finance Hub: immediately beside `N expense trackers`.
  4. Chapter Builder: `Manage` immediately beside `Subchapters (i) · N subchapters` in a fixed header above the
     scrolling pills; `Select` immediately beside `Photos (N)` on the left of the Photos toolbar (`Sort by time taken` right).
  5. Expense Tracker (owner only): `Select` immediately beside `Total [amount] · N expenses` on the left of the Expenses toolbar.
- **Top-of-page FX Calculator:** On `/dashboard/finance`, the full `QuickCurrencyConverter` (with Base currency
  selector) renders at the very top of the page above `[Name]'s Finance` and the tracker cards. On
  `/dashboard/finance/[id]`, toggling `FX` renders it inline at the top above the tracker header.

## Reuse before building
`PlanDashboardHeader` + `WorkspaceMenu` (unified global navbar), `ChapterSelect`, `CountrySelect`,
`DateRangeSelect`, `TripPlanOptionCView` (shared plan view for dashboard, companion, and public itinerary modal),
`CreateChapterModal`, `CreatePlanModal`, `ShareQrModal`, `BrandMark`.

## Protected regressions (re-verify whenever you touch these areas)
1. Viewer opens on **Photo 1** (`activeIndex` starts at 0); the cover photo is only for card thumbnails.
2. Uploads sort chronologically: EXIF `taken_at` -> `lastModified` -> filename; manual "Sort by time taken" + explicit save.
3. Duplicate detection (`DuplicateUploadModal`): SHA-256 + filename fallback against existing and in-batch files;
   unique files upload without waiting; `Upload as copy` renames `photo (2).jpg`; bulk skip/copy at 2+.
4. Failed uploads stay in `FailedUploadsPanel` per target chapter/subchapter; retry requests a fresh presigned URL.
5. Unsaved edits on day/subchapter/tab switch show the unified Confirm Prompt (`Save & continue` / `Discard` / `Stay`)
   plus the sticky dirty-state Save bar; never silently auto-flush or drop edits.
6. Plans Hub has a single `+ New Plan` CTA opening the unified Create Plan modal; `Import from AI` for existing
   plans lives inside the Plan Editor.
7. Public itinerary modal and companion page render `TripPlanOptionCView` read-only with no PIN/token fields in props.
