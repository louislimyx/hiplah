# hiplah Product Paper

**Plan the moments. Keep the memories.**

- **Product:** hiplah (`https://www.hiplah.com`)
- **Contact:** `admin@hiplah.com`
- **Status:** Live Friends Beta (Chapters Live · Plan Live · Finance Beta · Vault Beta)
- **Jurisdiction:** Republic of Singapore
- **Document Purpose:** Strategic product blueprint, verified engineering ground truth, unit economics, security audit, and phased roadmap for builders and investors.

---

## 1. Executive Summary & Product Vision

### The Problem
Shared moments follow a predictable lifecycle: a group plans what will happen, splits costs along the way, and captures hundreds of photos afterward. Today, every stage lives in a broken, disconnected tool:

- **Planning** scatters across brittle spreadsheets, pinned WhatsApp messages, and copy-pasted AI chats that are painful to read on a phone while moving.
- **Shared spending** lives in standalone expense apps that have no link to the itinerary, the group, or the event archive.
- **Photo sharing** is trapped between two flawed extremes: social networks (Instagram, TikTok) enforce vertical framing, algorithmic feeds, and heavy compression, while cloud drives (Google Drive, iCloud, Dropbox) preserve resolution but feel like sterile file folders with clunky cross-platform sharing and account walls.

### Core Thesis
**hiplah** is a calm, ad-free, widescreen-first editorial home that connects the full lifecycle of a shared moment under one quiet, zero-login-for-guests experience:

**Plan -> Spend (Soon) -> Keep & Share**

- **Headline:**
  `Plan the moments`
  `Keep the memories`
- **Browser Metadata Title:** `hiplah | Plan the moments. Keep the memories.`

### Positioning: Beyond Travel
Although multi-day travel is hiplah's flagship workflow, hiplah is **not** positioned narrowly as a travel app. Every pillar is designed to feel equally natural for:

- Multi-week international road trips and city breaks
- Weddings, engagement weekends, and milestone birthdays
- Family reunions, group retreats, and dinners
- Quiet everyday collections and seasonal photo diaries

This broader positioning solves a critical structural weakness of pure travel apps: **usage frequency**. Most people take one to three major trips a year, which makes travel-only apps suffer from low retention. By serving both travel and recurring personal milestones, hiplah captures more episodic moments per household per year without adding social-network bloat.

### Strategic Philosophy
1. **Single-player utility first, multiplayer loop second.** A creator gets immediate value organizing plans and high-resolution chapters even if no friend ever creates an account.
2. **Zero-login friction for guests and companions.** Viewers open a magic link to browse, react, leave margin notes, view an optional itinerary, or download HD photos. Planning companions unlock an itinerary with a 4-to-8-digit PIN and a display name. Nobody is forced through an app-store download or signup wall just to participate.
3. **Editorial restraint.** Matte charcoal, warm gallery paper, crisp typography, and zero ads ensure the user's photography and schedule stay in focus.

---

## 2. Target Audience, Personas & Jobs-to-be-Done (JTBD)

### Persona 1: The Organizer / Visual Curator (Primary Creator)
- **Who they are:** The friend, partner, parent, or hobbyist photographer who researches the itinerary, shoots intentional photos (phone, mirrorless camera, or drone), and ends up responsible for distributing photos after the event.
- **Pain points:** Messaging apps crush image quality; cloud folders look messy and require logins; AI-generated itineraries sit buried in chat history; friends constantly ask "where are we going next?" and "can you send the full-res photos?".
- **Core JTBDs:**
  - *Plan cleanly:* Turn scattered notes or an AI conversation into a mobile-scannable overview and day-by-day schedule in minutes.
  - *Curate intentionally:* Organize raw photos into a top-level chapter and day/stop subchapters without duplicate uploads or broken mobile ordering.
  - *Deliver in HD once:* Drop a single magic link or printable QR card into the group chat and control whether recipients can download full-resolution originals.

### Persona 2: The Planning Companion (Zero-Account Collaborator)
- **Who they are:** Travel partners, bridesmaids/groomsmen, siblings, or friends co-planning a weekend who will not download another app or create an account just to add three restaurant stops.
- **Pain points:** Locked out of organizer-only spreadsheets or unwilling to register on a niche tool for one trip.
- **Core JTBDs:**
  - *Jump in fast:* Open a private companion link, enter their name and a short PIN, and inspect the live schedule on their phone.
  - *Contribute lightly:* Add or edit stops, drop backup rainy-day ideas, and see their name attributed beside their suggestions.

### Persona 3: The Passive Viewer / Family Member (Zero-Account Guest)
- **Who they are:** Friends from the trip, wedding guests, parents, or relatives viewing the finished album on a phone, tablet, or laptop.
- **Pain points:** Confusing cloud permissions, tiny vertical crops, ad clutter, and broken download flows on iOS/Android.
- **Core JTBDs:**
  - *Relive calmly:* Browse widescreen photos cleanly on desktop or rotate their phone into edge-to-edge cinema mode.
  - *React & remember:* Tap a heart, leave a short margin note on a favorite frame (and edit/delete their own note later), and optionally review the trip itinerary behind the photos.
  - *Keep favorites:* Download a single HD original or pull the entire chapter as an organized ZIP archive in one click.

---

## 3. Product Suite & Feature Architecture

The authenticated workspace switches cleanly between pillars via the minimal `WorkspaceMenu` burger in the top header (`hiplah Chapters`, `hiplah Plan`, `hiplah Finance [BETA]`, and `hiplah Vault [BETA]`).

| Pillar | Status | Primary Routes | Core Purpose |
| :--- | :--- | :--- | :--- |
| **hiplah Chapters** | Live (Centerpiece) | `/dashboard`, `/dashboard/chapters/[id]`, `/c/[shareToken]`, `/u/[username]`, `/demo` | Ad-free widescreen photo chapters, subchapters, HD downloads, and zero-login guest interactions. |
| **hiplah Plan** | Live | `/dashboard/plans`, `/dashboard/plans/[id]`, `/dashboard/plans/[id]/edit`, `/plan/[planToken]` | Mobile-first itinerary builder, Overview + Day Sheet viewer, PIN companion collaboration, BYO AI import, and chapter sync. |
| **hiplah Finance** | Live Beta (Pass 1 & 2) | `/dashboard/finance`, `/dashboard/finance/[id]`, `/finance/[financeToken]` | Multi-currency group expense tracker, cached FX converter, PIN companion access, bulk delete, minimum-transfer settlements, and 4-way cross-pillar linking. |
| **hiplah Vault** | Live Beta (Pass 1, 2, 3 & 4) | `/dashboard/vault`, `/dashboard/vault/[id]`, `/vault/[vaultToken]`, `/offline` | Private, offline-ready booking organizer for flights, stays, tickets, PNR copy, local-script taxi cards, in-app PDF.js canvas rendering, BYO AI extraction, Resend Inbound full-email Drop Box (`POST /api/webhooks/resend/inbound`, migration `023`, sandboxed HTML viewer + 1-tap Copy text for AI), private R2 streaming, Plan/Finance push, read-only Shared companion PIN access, and centralized Offline Packs (`/offline`) across Vault, Plan, and Finance. |

---

### 3.1 hiplah Chapters (Live Core Centerpiece)

#### Creator Dashboard & Discovery Tools (`/dashboard`, `/u/[username]`)
- **Chapter Cards:** Cover thumbnail (automatically resolved from explicit `is_cover` photo, first direct photo, or first subchapter photo), visibility badge (`Private`, `Link-only`, `On Profile`), date range, photo/subchapter/view counts, country/category taxonomy tags, quick `Edit / Add Photos`, `Copy link` with QR modal trigger, and multi-select bulk deletion (`POST /api/chapters/bulk-delete`, cleaning up child subchapters and R2 objects while leaving linked plans intact).
- **Filtering & Taxonomy:** Search by title/subtitle/country/city; filter by Region (8 regions covering 180+ countries), Country, and Category (`Road Trip`, `City Break`, `Nature & Outdoors`, `Beach & Diving`, `Food & Cafe`, `Milestone & Event`, `Everyday`, `Other`); sort by Event Date (Newest/Oldest) or Recently Created.
- **Interactive World Map (`ChaptersMapModal`):** Lazy-loaded Natural Earth projection map (`d3-geo` + `topojson-client` + `world-atlas`) supporting pan, pinch-to-zoom, regional presets (`World`, `Asia`, `Oceania`, `Europe`, `Americas`, `Africa`), pin clustering, and direct navigation to chapters.
- **Editorial Calendar View (`ChaptersCalendarModal`):** Lazy-loaded monthly timeline assigning non-overlapping tracks using hiplah's 6-color editorial palette (`Warm Sand`, `Terracotta Clay`, `Slate Blue`, `Sage Moss`, `Dusty Plum`, `Antique Ochre`).
- **Branded QR Share Cards (`ShareQrModal`):** Client-side `1080x1320` warm-paper PNG QR card generator supporting Web Share API file sharing or PNG download (ideal for wedding table cards, event signage, or instant phone scans).
- **Public Creator Bookshelf (`/u/[username]`):** Optional public profile unlocked once a creator sets a `@username` in `/dashboard/profile`. Displays avatar, bio, and only chapters explicitly set to `On Profile`.
- **Products & Samples Hub (`/demo`) + Live Multi-Pillar Samples (`/demo/chapter`, `/demo/chapter?view=book`, `/demo/plan`, `/demo/finance`, `/demo/vault`):** Minimal editorial landing (`/`) routes visitors to the dedicated `/demo` Products & Samples hub, which launches strictly read-only, zero-login previews backed by curated static demo data (`src/lib/demoSamples.ts`) with a shared `DemoPreviewBar` switcher across Chapters Gallery, Book Mode, Plan, Expense Tracker + FX, and Vault (PNR copy, Show to Driver taxi card, and Ticket viewer).

#### Chapter Builder & Resilient Upload Pipeline (`/dashboard/chapters/[id]`)
- **Hierarchy:** Top-level chapters with up to 30 ordered subchapters (organized by day, city, or event segment), each with drag/reorder support and independent titles/dates.
- **Format Support & In-Browser Conversion:** Accepts photos in JPEG, PNG, WebP, and iPhone HEIC/HEIF up to 25 MB per file (HEIC/HEIF converts automatically in-browser via `heic-to` at 0.92 JPEG quality) and videos in MP4, MOV, and WebM up to 150 MB per clip via direct-to-R2 presigned uploads (`POST /api/uploads/video/presign` and `POST /api/uploads/video/finalize` with R2 `HeadObject` verification). Videos larger than 10 MB or 1080p offer optional client-side compression via lazy-loaded `mediabunny` (`VideoUploadModal`), with automatic original upload for small/already-compact clips and crisp poster extraction.
- **Chronological Ordering:** Batch uploads sort by EXIF `taken_at` -> `lastModified` -> filename; builders also include a manual `Sort by time taken` action and explicit `Save Changes` flow.
- **Visual Duplicate Detection (`DuplicateUploadModal`):** Before uploading, the browser computes a SHA-256 `file_hash` (with `original_filename` fallback) and compares against both existing chapter photos and earlier files in the same batch. Unique files upload immediately without blocking, while duplicates pause for review with side-by-side 1:1 previews (`Existing` vs. `New file`), a tap-to-enlarge comparison lightbox with Existing/New toggle, one-click `Upload as copy` (auto-renaming before the extension, e.g., `photo (2).jpg`) or `Skip`, and bulk `Skip all duplicates` / `Upload all as copies` controls when 2+ duplicates remain.
- **Failed Upload Retry Queue (`FailedUploadsPanel`):** Retains failed `File` objects in memory scoped to the target chapter/subchapter with thumbnails and plain-English errors, requesting fresh presigned R2 URLs on per-item `Retry` or `Retry All`.
- **Bulk Management & Cleanup:** Supports multi-select photo bulk delete (`POST /api/photos/bulk-delete` with Shift+Click range selection, automatic cover fallback, and batched R2 cleanup) plus a dedicated **Manage Subchapters** modal (`POST /api/chapters/bulk-delete`, cleaning up stored files while leaving linked plan days safe).

#### Viewing, Sharing & Downloads (`/c/[shareToken]`)
- **Widescreen-First, Portrait-Friendly Stage:** Viewer opens on Photo 1 (reserving cover selection for card thumbnails), supports keyboard navigation (`←`, `→`, `Esc`), horizontal filmstrip scrubbing, full-width mobile portrait browsing, and edge-to-edge mobile rotate-to-cinema / tap-to-cinema viewing.
- **Optional Camera EXIF Drawer:** Displays camera, lens, aperture, shutter speed, ISO, and clickable GPS coordinates (opening Google Maps) when present in the photo. Embedded file metadata is stripped from WebP thumbnails and display views, while original HD files retain their original camera metadata (except HEIC/HEIF converted before upload).
- **Zero-Login Guest Interactions:**
  - **Heart Reactions:** Toggled via `localStorage` visitor UUID (`hiplah_visitor_id`) backed by `photo_reactions`.
  - **Margin Notes:** Guests enter a display name (1-40 chars) and note (1-400 chars). An `HttpOnly` `hiplah_guest_token` cookie (SHA-256 hashed in Postgres) allows guests to edit or delete their own notes later; chapter owners can moderate/delete any note on their chapters. Includes a hidden `website` honeypot field and IP rate limiting.
- **Book Mode (`ChapterBookView.tsx`, `src/lib/bookLayout.ts`, `?view=book`):** Lazy-loaded vertical fine-art monograph toggled via a minimal floating `Gallery | Book` switch in `ChapterViewer.tsx` (with `?view=book` direct link support and a `Copy Book link` button in `ChapterBuilder.tsx`). Flows continuously through the cover spread, overview plates, and every visible subchapter separated by high-whitespace editorial dividers; uses a deterministic 5-slot staggered pacing engine with intentionally restrained photo sizing and generous negative space (54%-76% staggered widths on `390px` mobile; 12-column desktop grid capped at `420px` portraits / `640px` landscapes with occasional stepped 2-up portrait spreads, sharp uncropped `object-fit: contain` plates, display-tier R2 URLs, and lazy loading). Displays inline italic serif pull-quote margin notes beside annotated photographs, a hairline top reading progress bar, a floating top-left `Go to` section dropdown tracked via `IntersectionObserver`, a tap-to-inspect lightbox with EXIF drawer and gated HD download, `Itinerary` modal `View Day Photos` smooth-scroll integration, and a closing colophon with ZIP download (when `allow_downloads` permits) and end-of-book Guestbook.
- **Downloads & Server-Side Access Enforcement:**
  - Single-photo HD downloads redirect via `/api/photos/[photoId]/download` to a 5-minute presigned R2 attachment URL.
  - One-click bulk ZIP downloads fetch a 5-minute presigned manifest from `/api/chapters/[shareToken]/download-manifest` and stream-build the ZIP directly in the browser via `client-zip`, placing subchapters into numbered folders (`01-day-title/01-photo.jpg`).
  - Controlled per top-level chapter via `allow_downloads` (`Everyone` vs. `Only me`), enforced server-side with `403` responses (owners always retain download access).
- **Dynamic Social Unfurl & Privacy:** `/c/[shareToken]/og-image` renders a `1200x630` smart-cropped (`sharp` `position: "attention"`) JPEG preview cached at the CDN edge (`s-maxage=86400`), while shared chapter pages include `robots: noindex, nofollow` to prevent search engine indexing.

---

### 3.2 hiplah Plan (Live)

#### Plans Hub (`/dashboard/plans`)
- Mirrors `/dashboard` chapter card geometry, header proportions, collapsible `Filters` bar (search, country, link status, companion PIN status, sort), and multi-select bulk deletion (`POST /api/plans/bulk-delete`, leaving linked photo chapters untouched), pulling live cover thumbnails from the linked photo chapter (falling back to a matte editorial emblem when standalone or photo-less).
- Supports creating a standalone plan, linking an existing unlinked chapter via searchable `ChapterSelect`, or checking `Also create a photo chapter` with upfront `Itinerary on chapter` (`Private` vs. `Show on chapter`) selection.
- Exposes a single `+ New Plan` CTA in the header opening the unified Create Plan modal (`Start manually` | `Import from AI`), with `Import from AI` also available inside the Plan Editor for existing plans.

#### View vs. Builder Split (`/dashboard/plans/[id]` & `/dashboard/plans/[id]/edit`)
- **Plan View ("Option C" Layout - `TripPlanOptionCView`):**
  - **Collapsible Trip Overview Table & Overnight Stays Map:** Compact logistics summary across all days (`Day`, `Date`, `Area`, `Hotel / Stay` with external map link, `Transport` pills, and `Stops` count), followed by a dynamically loaded MapLibre GL JS + OpenFreeMap vector map (`PlanVectorMap`, `Bright` default with `Dark` toggle and full-screen/modal `Maximize`) plotting consecutive overnight stays (`N1`, `N1-2`, etc.), geodesic routes, and an `Open Stay Route` Google Maps Universal URL. Displays aggregate totals (`X days · Y stops · Z stays`) when collapsed and unmounts the map cleanly.
  - **Synced Day Sheet & Per-Day Route Map:** Clicking any overview row or horizontal day pill focuses that day's logistics strip, structured schedule (`Time`, `Stop` with numbered badges, map-pin focus, and Google Maps Universal links, `Notes`, `Added by` attribution, `Rainy-day backup`, and `Travel` duration), and collapsible per-day vector map with OSRM road/walking polylines (graceful direct-line fallback) plus `Navigate Day in Google Maps`.
  - **Zero-Cost Pinning & Short-Link Resolution:** Owners can auto-pin missing overnight stays or active-day stops via authenticated server-side geocoding (`POST /api/plans/geocode`, Photon with polite Nominatim fallback, country-bias protection, and `limit=5` candidate validation), resolve mobile `maps.app.goo.gl` / `goo.gl/maps` short links via strict SSRF-allowlisted redirect lookup (`POST /api/plans/resolve-map-link`), paste `lat, lng`, or clear pins in one tap.
- **Plan Builder (`TripPlanWorkspace`):**
  - Full day/stop authoring up to 31 days (`MAX_PLAN_DAYS = 31`).
  - Per-day logistics: `night_area`, `stay_name`, `stay_map_url`, `transports` chip builder (up to 10 deduplicated chips), and one-tap `Copy from Day N-1` for multi-night stays.
  - Per-stop timeline: `start_time`, `title`, `address`, optional `map_url`, `drive_duration`, `notes`, `backup_option`, and drag/button reordering.
  - Companion Access controls: toggle `Disabled` / `Enabled with PIN`, set/update 4-to-8-digit numeric PIN, copy companion link, and `Reset Link` (instantly rotating `share_token` and bumping `pin_version`).

#### "Bring Your Own AI" Import (`PlanAiImportModal` & `src/lib/planImport.ts`)
- Deliberate **zero-AI-API-COGS** architecture:
  1. Users pick `Convert existing chat` or `Start from scratch` (filling optional destination/occasion, dates/length, and group/pace inputs) and copy a strict structured prompt.
  2. Users paste the prompt into ChatGPT, Gemini, or Claude. The prompt explicitly instructs the model to leave `map_url` and `stay_map_url` blank (eliminating hallucinated dead Google Maps links) and provide clean searchable addresses instead.
  3. Users paste the reply back into hiplah. `planImport.ts` extracts fenced or bare JSON, repairs malformed LLM output via `jsonrepair`, normalizes 12-hour to 24-hour times, coerces string transports into deduplicated arrays, validates `http/https` URLs, infers missing start/end dates, matches countries against `COUNTRIES`, and enforces hard safety caps (250,000 chars, 31 days, 40 stops/day, 200 total stops).
  4. Users inspect a live day/stay/stop preview with expandable stop lists and cleanup warnings before saving as a new plan (`POST /api/plans/import`) or appending/replacing days in an existing plan (`POST /api/plans/[id]/import`).

#### 1-to-1 Chapter Linking & Subchapter Sync
- Enforced at the database level via a partial unique index (`trip_plans_chapter_id_unique`).
- Creating a plan with `Also create a photo chapter`, or adding a day to an already-linked plan, automatically provisions matching day subchapters (up to the 30-subchapter cap).
- Explicit **`Sync with Chapter` / `Sync from Plan`** (`POST /api/plans/[id]/sync-chapter`) is accessible from Plan Builder, Plan View, and Chapter Builder. It updates parent chapter metadata (`title`, `country`, `region`, `event_date`, `end_date`) and creates/updates day subchapters while **strictly preserving all uploaded photos** (never auto-deleting existing photo subchapters).
- **Public Chapter Integration (`/c/[shareToken]`):**
  - If `show_on_chapter = false`: completely hidden from visitors; the signed-in owner still sees `Itinerary` linking directly to `/dashboard/plans/[planId]`.
  - If `show_on_chapter = true`: visitors see `Itinerary`, opening a lazy-loaded read-only `ChapterItineraryModal` (reusing `TripPlanOptionCView`) with `View Day Photos` buttons jumping straight to visible linked subchapters. Sensitive fields (`pin_hash`, `pin_salt`, `pin_version`, `trip_plans.share_token`) are never included in public payloads.

#### Private Companion Collaboration (`/plan/[planToken]`)
- Separate share URL (`/plan/[planToken]`) protected by a 4-to-8-digit numeric PIN.
- Companions enter their display name (1-40 chars) and PIN to view the Option C schedule and click `Edit Stops` to add days or add/edit/delete/reorder stops, with `added_by` attribution stamped automatically.

---

### 3.3 hiplah Finance [BETA] (Pass 1 & Pass 2)

Live in beta via `WorkspaceMenu` (`hiplah Finance [BETA]`), `/dashboard/finance`, `/dashboard/finance/[id]`, and `/finance/[financeToken]`. Built to complete the shared-moment lifecycle without turning hiplah into a bloated accounting app:

- **Finance Hub (`/dashboard/finance`, `FinanceHub.tsx`):** Places the full `QuickCurrencyConverter` (including persistent preferred base currency selector via `PATCH /api/finance/preferences`, backed by a 12-hour cached FX endpoint `GET /api/finance/rates` with `localStorage` offline fallback) at the very top of the page above the Finance header and tracker cards; mirrors `/dashboard` and `/dashboard/plans` card geometry, collapsible `Filters` bar (search, base currency, link status, companion PIN status, sort), Beside Count multi-select bulk deletion (`POST /api/finance/bulk-delete` leaving linked plans and chapters untouched), and `CreateExpenseTrackerModal` with smart 3-way Plan/Chapter auto-pairing (`?linkPlan=` / `?linkChapter=` deep links).
- **Option C Expense Tracker Workspace (`/dashboard/finance/[id]`, `ExpenseTrackerWorkspace.tsx`):** Clean 3-tab layout (`Expenses`, `Balances`, `Settings & Sharing`) with an in-page hero header (`FX` converter shortcut, `Import AI`, and `+ Add Expense`), optional Plan Day spend switcher, multi-select bulk entry deletion with `Shift + Click` range support (`POST /api/finance/[id]/entries/bulk-delete`), exact integer minor-unit math (`src/lib/financeMath.ts`) across 21 curated currencies, equal/exact/shares/settlement splits (`ExpenseEntryModal.tsx`), greedy minimum-transfer settlement suggestions with 1-tap `Record settlement`, and custom per-tracker FX overrides.
- **"Bring Your Own AI" Screenshot & Batch Expense Import (`FinanceAiImportModal.tsx`, `src/lib/financeImport.ts`):** Lazy-loaded modal available inside both the owner Expense Tracker (`POST /api/finance/[id]/import`) and unlocked Companion View (`POST /api/finance/companion/[financeToken]/import`). Offers two context-injected prompt templates (`Screenshots & statements` and `Notes & chats`), `jsonrepair`-backed parsing (capped at `100` entries per batch), 3-tier FX rate resolution (preserving exact statement-billed rates first, then tracker custom rates, then live cached rates), automatic Plan Day date matching, in-batch and existing-entry duplicate flagging (unchecked by default), and an inline-editable review step with batch payer/split defaults and `client_tx_id` idempotency before append-only import.
- **Zero-Account Companion Access (`/finance/[financeToken]`, `FinanceCompanionClient.tsx`):** 1-step owner PIN setup (`PATCH /api/finance/[id]/companion`), `noindex` companion route using HMAC-SHA256 `HttpOnly` session cookies invalidated immediately on PIN change/disable/link reset via `pin_version`, durable IP+token rate limiting, a sticky `Logging as` member bar, and narrow `service_role`-only `SECURITY DEFINER` RPCs (migration `020`). Expense trackers remain strictly private and are never exposed on public `/c/[shareToken]` chapters or companion `/plan/[planToken]` views.
- **3-Way Cross-Pillar Navigation:** Owner-only `Open Finance ↗` and `+ Create Expense Tracker` jump links connect Plan View, Plan Editor, and Chapter Builder directly to Finance.

---

## 4. Key Differentiators & Strategic Moats

| Differentiator | How hiplah Delivers It | Strategic Advantage |
| :--- | :--- | :--- |
| **Zero-Login Guest & Companion Loop** | Magic links for chapters; `HttpOnly` guest note cookies; PIN + name sessions for planning companions. | Removes the #1 adoption killer of group apps (forcing 6 friends to register). Every shared link acts as a zero-friction product demo. |
| **Zero-COGS "Bring Your Own AI"** | Curated prompts + `jsonrepair` + tolerant client/server normalizer for ChatGPT, Gemini, and Claude. | Captures AI itinerary generation value at **$0 marginal LLM API cost**, zero prompt-wrapper lock-in, and compatibility with the AI chats users already have open. |
| **Lifecycle Continuity (Plan -> Keep)** | 1-to-1 chapter linking, auto-created day subchapters, `Sync with Chapter`, and `View Day Photos` cross-links. | Eliminates the "blank album" problem after an event: photo folders already exist by day before the first photo is uploaded. |
| **Widescreen Editorial + Client-Side HD ZIP** | 3-tier WebP/original pipeline, rotate-to-cinema mobile viewing, and in-browser `client-zip` foldered archives. | Delivers gallery-grade presentation alongside utility-grade HD distribution without server ZIP timeouts or bandwidth spikes. |
| **Zero-Egress Unit Economics (Cloudflare R2)** | All thumbnails, 2K displays, and HD originals served via presigned R2 URLs ($0 egress). | On AWS S3 ($0.09/GB egress), viral group HD downloads destroy margins. On R2, high guest download engagement costs virtually nothing. |
| **Privacy & Quiet Trust by Default** | Ad-free, no data selling, `noindex` on shared chapters, server-enforced `403` download gating, and isolated companion PINs. | Appeals to families, couples, and travelers fatigued by algorithmic surveillance platforms. |

---

## 5. End-to-End User Journeys

### Journey A: Multi-Day Group Road Trip (Full Suite Lifecycle)
1. **Before the trip (Plan):** The organizer chats with ChatGPT/Claude to draft a 7-day Hokkaido itinerary, clicks `Import from AI` in `/dashboard/plans`, pastes the JSON, checks `Also create a photo chapter`, and leaves `Itinerary on chapter` as `Private`. hiplah creates the 7-day plan, the linked chapter, and 7 matching day subchapters automatically.
2. **Co-planning (Companion):** The organizer enables Companion Access with a 6-digit PIN and drops `/plan/[planToken]` in the group chat. Three friends unlock it on their phones without signing up, add coffee stops and rainy-day backups, and check hotel map links on the road.
3. **After the trip (Chapters):** The organizer drops 180 photos (including iPhone HEICs) into the pre-created Day 1-7 subchapters. Browser HEIC conversion, SHA-256 duplicate detection, and chronological EXIF sorting keep uploads clean; any dropped mobile upload recovers cleanly via `FailedUploadsPanel`.
4. **Sharing (Keep & Relive):** The organizer switches `Itinerary on chapter` to `Show on chapter`, sets chapter visibility to `Link-only` with `Everyone` downloads enabled, and shares the magic link (or QR card). Friends rotate their phones to cinema mode, browse Day 4 photos alongside the Day 4 itinerary, leave margin notes, and pull the full foldered HD ZIP in one click.
5. **Future Finance step:** During the trip, the same group logs fuel, tolls, and dinners in JPY inside hiplah Finance using the same companion PIN and settles balances in SGD on the flight home.

### Journey B: Wedding or Milestone Birthday Weekend (Non-Travel Showcase)
1. **Coordination:** The host builds a 3-day schedule (`Welcome Dinner`, `Ceremony & Reception`, `Farewell Brunch`) in hiplah Plan with venue addresses, arrival times, dress/parking notes, and indoor rain backups.
2. **Guest Distribution:** The host generates a branded `1080x1320` warm-paper QR card via `ShareQrModal` for printed signage or shares the link in the family chat.
3. **Preservation:** Post-event, curated photos from photographers and guests are uploaded into matching subchapters. Elderly relatives open the link on tablets with zero login, leave warm margin notes, and download HD portraits without needing Google Drive or iCloud.

### Journey C: Standalone Photo Archive & Public Bookshelf (Single-Player Utility)
1. **Archive:** A hobbyist photographer uploads standalone photo chapters across trips and everyday walks, tagging countries and categories.
2. **Explore:** On `/dashboard`, they revisit their archive spatially through `ChaptersMapModal` and chronologically through `ChaptersCalendarModal`.
3. **Publish:** They claim `@username` in `/dashboard/profile`, set selected chapters to `On Profile` (with `allow_downloads = false` / `Only me` to protect originals), and share `hiplah.com/u/username` as a calm, ad-free personal portfolio.

---

## 6. System, Data & Security Architecture

### 6.1 Verified Technology Stack

| Layer | Implementation (Verified in Repo) |
| :--- | :--- |
| **Framework & Runtime** | Next.js `16.5.0` (App Router, Turbopack, `src/proxy.ts` request proxy), React `19.3.1`, TypeScript `5` |
| **Styling & Fonts** | Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`) + custom editorial CSS (`src/app/globals.css`), `Inter` + `Playfair Display` via `next/font/google` |
| **Database & Auth** | Supabase (`@supabase/supabase-js` `2.120.0`, `@supabase/ssr` `0.12.7`) - PostgreSQL, RLS, `SECURITY DEFINER` RPCs, Google OAuth |
| **Object Storage** | Cloudflare R2 via `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (`hiplah-dev` staging, `hiplah` production) |
| **Media & Client Utilities** | `sharp` `0.35.6` (server transcoding + OG image), `exifr` `7.1.3` (EXIF parsing), `heic-to` `1.6.7` (in-browser HEIC conversion), `client-zip` `2.6.0` (in-browser ZIP), `qrcode` `1.5.4`, `jsonrepair` `3.15.0`, `d3-geo` + `topojson-client` + `world-atlas` |
| **Hosting & Delivery** | Vercel (`dev` branch -> staging; `main` branch -> `hiplah.com`), PWA Web App Manifest (`src/app/manifest.ts`), native Turbopack-safe Service Worker (`public/sw.js`), self-hosted `pdfjs-dist` worker (`public/pdf.worker.min.mjs`), and IndexedDB (`hiplah_offline_v1`) centralized Offline Packs (`/offline`) across Vault, Plan, and Finance |

### 6.2 Core Relational Schema (`supabase/migrations/001` through `030`)

```
auth.users ──┬── 1:1 ── public.profiles (username, display_name, bio, avatar_key, favorite_countries[],
             │                           preferred_currency, quick_converter_currency)
             ├── 1:N ── public.chapters (parent_chapter_id self-FK, visibility, allow_downloads, share_token,
             │                           country, countries[], region, city, category, event_date, end_date, view_count)
             │               └── 1:N ── public.photos (original_key, display_key, thumb_key, media_type ['photo'|'video'],
             │                                         video_key, video_mime_type, video_duration_seconds, video_size_bytes,
             │                                         is_cover [unique partial idx], file_size_bytes, file_hash [indexed],
             │                                         original_filename, aspect_ratio, orientation, caption, camera, lens,
             │                                         aperture, shutter_speed, iso, gps_latitude, gps_longitude, taken_at)
             │                              ├── 1:N ── public.photo_notes (author_name, body, user_id, guest_token_hash, updated_at)
             │                              └── 1:N ── public.photo_reactions (emoji, visitor_id)
             ├── 1:N ── public.trip_plans (chapter_id [unique partial 1:1 FK], share_token, show_on_chapter,
             │                             companion_enabled, pin_hash, pin_salt, pin_version)
             │               └── 1:N ── public.trip_plan_days (day_number, plan_date, title, summary, night_area,
             │               │                                 stay_name, stay_map_url, stay_latitude, stay_longitude, transports[], linked_subchapter_id)
             │               └── 1:N ── public.trip_plan_stops (day_id, start_time, title, address, map_url, latitude, longitude,
             │                                                  drive_duration, notes, backup_option, added_by, sort_order)
             └── 1:N ── public.expense_trackers (title, base_currency, fx_rates, chapter_id [unique 1:1 FK],
                                                 plan_id [unique 1:1 FK], share_token, companion_enabled,
                                                 pin_hash, pin_salt, pin_version)
                             ├── 1:N ── public.expense_tracker_members (name, sort_order)
                             └── 1:N ── public.expense_entries (client_tx_id, entry_type, title, category, amount_minor,
                                                                currency, fx_rate, base_amount_minor, paid_by_member_id,
                                                                split_type, plan_day_id, expense_date, notes, added_by)
                                             └── 1:N ── public.expense_entry_splits (member_id, share_value, amount_minor, base_amount_minor)
             └── 1:N ── public.trip_vaults (title, country, start_date, end_date, chapter_id/plan_id/finance_tracker_id [unique 1:1 FKs],
                                            share_token, companion_enabled, pin_hash, pin_salt, pin_version, inbound_email_token)
                             ├── 1:N ── public.vault_bookings (category, status, visibility ['personal'|'shared'], title, provider,
                             │                                 confirmation_code, start_at, end_at, timezone, end_timezone, all_day,
                             │                                 location_name, address, local_address, map_url, free_cancel_until,
                             │                                 amount_minor, currency, details_json, notes, pushed_plan_stop_id,
                             │                                 pushed_finance_entry_id, source_type, source_ref)
                             └── 1:N ── public.vault_attachments (booking_id, r2_key, original_filename, mime_type, file_size_bytes, file_hash, is_primary)

public.rate_limit_events (id, bucket, created_at) - service-only durable sliding-window throttling
```
*(Note: A legacy `public.interactions` table from migration `003` has write grants revoked in migration `018` and its unused server action has been removed.)*

### 6.3 Media Processing & Delivery Pipeline
1. **Client Pre-Flight (`ChapterBuilder.tsx`):**
   - Computes browser SHA-256 `file_hash` and checks existing chapter photos + in-batch files for duplicates. Unique items proceed immediately; duplicates open `DuplicateUploadModal`.
   - Converts `.heic`/`.heif` files to JPEG (`quality: 0.92`) client-side via lazy-loaded `heic-to`.
2. **Presign (`POST /api/uploads/presign`):**
   - Verifies auth, chapter ownership, MIME type (`image/jpeg`, `image/png`, `image/webp`), file size (`<= 25 MB`), per-chapter photo count (`< 50`), and account storage quota (`<= 500 MB`).
   - Returns a 5-minute presigned R2 `PUT` URL targeting `chapters/{chapterId}/originals/{uuid}.{ext}`.
3. **Direct Upload & Retry Queue:**
   - Browser uploads straight to R2. Any network/presign failure appends the `File` object to `FailedUploadsPanel` for one-click retry with a fresh presigned URL.
4. **Server Processing (`POST /api/uploads/process`):**
   - Verifies object via `HeadObject`, re-checks both per-chapter photo limit (`50`) and total account storage quota (`500 MB`, deleting the uploaded original if over limit), downloads original buffer, and parses EXIF fields via `exifr` (`Make`, `Model`, `LensModel`, `FNumber`, `ExposureTime`, `ISO`, `DateTimeOriginal`/`CreateDate`/`ModifyDate`, and decimal GPS `latitude`/`longitude` when present).
   - Uses `sharp(originalBuffer).rotate()` to auto-orient and generate two metadata-stripped WebP derivatives in parallel: `thumb` (`400px` wide, q80) and `display` (`2560px` wide, q84), uploading both to R2. Cleans up derivative keys on failure.
   - Inserts row into `photos` with `file_size_bytes`, `file_hash`, `original_filename`, `aspect_ratio`, `orientation`, `shutter_speed`, `gps_latitude`, `gps_longitude`, and camera EXIF metadata.
5. **Cached Delivery & Downloads (`src/lib/r2.ts`):**
   - Media URLs (`generateMediaUrl`) sign presigned GET URLs anchored to the **start of the current UTC hour** with a 2-hour expiry and `Cache-Control: private, max-age=3600`, giving identical URLs within the hour for browser cache hits while keeping R2 private.
   - Single downloads (`GET /api/photos/[photoId]/download`) verify chapter visibility and `allow_downloads` (inheriting parent chapter setting for subchapters) before redirecting (`307`) to a 5-minute attachment URL.
   - Bulk ZIPs (`GET /api/chapters/[shareToken]/download-manifest`) enforce the same download policy, return 5-minute presigned original URLs with foldered filenames, and zip client-side via `client-zip`.

### 6.4 Authentication, Authorization & Security Boundaries
- **Creator Auth & Onboarding Gate (`src/proxy.ts`):** Next.js 16 `proxy` refreshes Supabase sessions locally via `getClaims()` on public routes, enforces `getUser()` on `/dashboard/*`, and redirects newly signed-in users without a completed profile (`username` + `display_name`) to `/dashboard/profile?onboarding=1`.
- **Owner Isolation (RLS):** `chapters`, `photos`, `profiles`, `trip_plans`, `trip_plan_days`, `trip_plan_stops`, `expense_trackers`, `expense_tracker_members`, `expense_entries`, and `expense_entry_splits` all enforce PostgreSQL Row-Level Security. `trip_plans` and `expense_trackers` column-level grants explicitly revoke `SELECT` on `pin_hash` and `pin_salt` from `anon` and `authenticated`, and Finance tables grant zero `anon` privileges.
- **Companion PIN Sessions (`src/lib/planCompanionAuth.ts` & `src/lib/supabase/service.ts`):**
  - 4-to-8-digit numeric PINs hashed with `crypto.scryptSync(pin, 16-byte-salt, 64)` and verified with `timingSafeEqual` plus a `350ms` delay on failed checks and durable Postgres IP+token throttling (8 failures per 15 min across all serverless instances).
  - Unlocked session stored in a plan-scoped `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookie (`30-day` maxAge) signed via HMAC-SHA256 using `${plan.pin_hash}:${plan.pin_salt}` and binding `pinVersion`. Changing the PIN, disabling companion access, or resetting the link bumps `pin_version` in `owner_set_trip_plan_companion`, instantly invalidating all prior cookies with zero extra secrets or session tables.
  - All companion auth and mutation RPCs are revoked from `anon` and `authenticated` in migration `018` and invoked strictly via a server-only `SUPABASE_SERVICE_ROLE_KEY` client after verifying the HMAC cookie or owner session. Companion pages also export `robots: noindex, nofollow`.
- **Guest Margin Note Cookies (`src/lib/guestToken.ts` & Migration `010`):**
  - Guests receive a 32-byte random `HttpOnly` cookie (`hiplah_guest_token`, 1-year TTL); only its SHA-256 hash is stored in `photo_notes.guest_token_hash`, and column-level `SELECT` on `photo_notes` excludes `guest_token_hash` and `user_id`. Edits and deletes route through `SECURITY DEFINER` RPCs (`update_own_photo_note`, `delete_owned_photo_note`, `get_photo_notes_with_permissions`).
- **Performance Discipline:** Heavy modals (`ShareQrModal`, `ChaptersCalendarModal`, `ChaptersMapModal`, `ChapterItineraryModal`) use `next/dynamic` with hover/focus prefetch helpers (`src/lib/lazy-modals.ts`). Batched `.in()` queries use `fetchRowsInChunks` (100-ID chunks + 1,000-row PostgREST pagination) and tailored column projections (`BUILDER_PHOTO_COLUMNS` vs. `VIEWER_PHOTO_COLUMNS`).

---

## 7. Design System & UX Principles

### Visual System (`src/app/globals.css` & `src/config/brandPalette.ts`)
- **Core Palette:**
  - Matte Charcoal Canvas: `--charcoal: #121212`
  - Raised Surface: `--charcoal-raised: #191918`
  - Warm Gallery Paper: `--paper: #f7f6f2` (`--paper-muted: #b5b0a7`, `--paper-faint: #74716a`)
  - Warm Sand Accent: `--accent: #d6c7a9` (`--accent-bright: #e8dfc8`)
  - Hairline Dividers: `--line: rgba(247, 246, 242, 0.14)`
  - Calendar Editorial Palette: Warm Sand `#D6C6AD`, Terracotta Clay `#C4785E`, Slate Blue `#7693AD`, Sage Moss `#7F9A7C`, Dusty Plum `#A38298`, Antique Ochre `#C9A255`.
- **Typography:** `Playfair Display` (`--font-serif`) for editorial chapter titles and wordmark emphasis; `Inter` (`--font-sans`) for crisp UI labels, logistics tables, and metadata.
- **Brand Mark:** Custom teal (`#00897E`) and white layered photo-frame and location-pin monogram (`public/icons/hiplah-logo.svg`) unifying planning ("Plan the moments") and photography ("Keep the memories"), rendered via a shared `BrandMark` component and compiled into browser, Apple, and PWA icons.

### Navigation & Mobile Ergonomics
- **Strict Minimal Navbar:** Wordmark on the far left; ONLY a single far-right unified `WorkspaceMenu` (`≡`) button on the right across all authenticated `/dashboard/**` pages (housing Workspaces, Profile Info, Quota readout, Account Links, and Sign out; no separate avatar button or top-bar quota text). Page-level CTAs (`+ New Chapter`, `+ New Plan`, `Import from AI`, `Filters`, `Map`, `Calendar`) live strictly inside page headers, never crammed into the global navbar.
- **Mobile-First `390px` Discipline:** Zero horizontal page overflow at `390px` viewport width; horizontal-only scrolling confined to day pill strips and photo filmstrips; consistent `<select>` chevron rendering across iOS/Android; thumb-friendly modal and bottom actions; standalone PWA install guide (`/install`) with in-app browser callouts (WhatsApp/Telegram/Instagram -> Safari/Chrome).
- **Copy Voice:** Plain English, concise, zero corporate buzzwords, **zero em-dashes** (use plain hyphens `-`, middle dots `·`, or colons `:` instead).

---

## 8. Current Beta Quotas, Unit Economics & Monetization Strategy

### 8.1 Current Friends Beta Quotas (Verified in `src/lib/quotas.ts` & `src/lib/plans.ts`)

| Resource | Beta Limit | Scope / Enforcement |
| :--- | :--- | :--- |
| Top-level chapters | **20** per creator | Checked via `get_user_quota_usage()` RPC |
| Subchapters per chapter | **30** per top-level chapter | Enforced in chapter API and `syncPlanToLinkedChapter` |
| Items per chapter / subchapter | **50** photos or videos per chapter or subchapter | Enforced in `presign`, `process`, and `video/finalize` (`POST /api/uploads/*`) |
| Max file size | **25 MB** per photo · **150 MB** per video | Checked in `presign` and `process` / `video/finalize` (`HeadObject` + size) |
| Total storage | **500 MB** per creator | Sum of `photos.file_size_bytes + photos.video_size_bytes + vault_attachments.file_size_bytes` via `get_user_quota_usage()` |
| Plan days | **31** days per plan | Enforced in `plans.ts` (`MAX_PLAN_DAYS`) and companion day RPC |
| AI import caps | **250K chars · 31 days · 40 stops/day · 200 total stops** | Enforced in `planImport.ts` (client + server) |

### 8.2 Infrastructure Unit Economics (Cloudflare R2 Advantage)
Because Cloudflare R2 charges **$0.015 / GB-month** for storage and **$0.00 / GB** for egress (after a 10 GB/month free tier), hiplah's marginal storage economics are unusually favorable:

- **Typical curated chapter (40 photos):** ~4 MB average original + ~0.55 MB derivatives (`display.webp` + `thumb.webp`) = **~182 MB total**.
  - Annual R2 storage cost for HD originals + derivatives: **~$0.033 / chapter / year**.
  - Annual R2 storage cost for 2K display-only (`display.webp` + `thumb.webp`, ~22 MB): **~$0.004 / chapter / year**.
- **Heavy creator (100 GB of HD originals):** ~$1.50/month ($18/year) in R2 storage, regardless of whether 5 or 500 friends download full ZIP archives.
- **AI Plan Import COGS:** **$0.00 / user** via Bring Your Own AI.

| Growth Stage | Active Users | Est. Stored Media | Est. Monthly Infra (Vercel + Supabase + R2 + Safety) |
| :--- | :--- | :--- | :--- |
| **Stage 0: Friends Beta** | 0 - 50 | < 10 GB | ~$1 / mo (domain only on free tiers) |
| **Stage 1: Public Launch** | 50 - 1,000 | ~100 GB | ~$47 - $55 / mo (Vercel Pro + Supabase Pro + R2) |
| **Stage 2: Early Traction** | 1,000 - 5,000 | ~1 TB | ~$95 - $160 / mo (+ Small DB compute + moderation/email) |
| **Stage 3: Scale** | 10,000 - 25,000 | 5 - 10 TB | ~$260 - $510 / mo (linear ~$15/TB R2 storage; $0 egress) |

### 8.3 Proposed Monetization Strategy (Free-First, Archival-Second)
Do not gate guest viewing, companion planning, or basic chapter sharing behind paywalls - zero-login sharing is hiplah's growth engine. Instead, monetize **long-term HD archival capacity, higher chapter/photo caps, and convenience controls** once organic sharing loops are proven:

| Tier | Proposed Price | Included Scope | Strategic Role |
| :--- | :--- | :--- | :--- |
| **Free** | $0 | Generous 2K display chapters, starter HD storage cap (e.g., 500 MB - 1 GB), hiplah Plan & BYO AI import, unlimited zero-login guest viewing & companion PIN planning | Drives top-of-funnel habit formation and viral magic-link sharing |
| **hiplah Plus / Archival** | ~$4 - $5 / mo or **$39 - $48 / yr** (annual default) | 100 - 150 GB HD original archival, lifted chapter/subchapter/photo limits (e.g., 200 photos/chapter), priority ZIP exports, custom link options, full multi-currency Finance history | Core recurring revenue (~75-85% gross margin on R2; ~12 annual subscribers cover Stage 1 infra) |
| **Event / Trip Pass (Optional)** | ~$5 - $9 one-time | High-capacity HD exchange window (e.g., 90 days of unlimited HD uploads + bulk ZIP downloads for a wedding or large group trip) | Captures non-subscribers hosting one-off milestones without incurring perpetual storage debt |

**Storage Lifecycle Policy (Aligned with `/terms` Section 10):**
- Never delete a churned user's curated chapters, itineraries, or friend notes.
- Provide advance notice and a grace window (e.g., 60-90 days) with one-click HD export. If a user chooses not to subscribe after transition or expiry, prune only the heavy `originals/` objects in R2 while keeping the crisp 2K `display.webp` chapter online permanently for pennies per year.
- **How Plan + Finance lift conversion:** Creators who plan trips and track group expenses in hiplah build multi-week pre-trip engagement before they ever upload a photo, increasing chapter completion rates and making an annual membership a natural household utility rather than an occasional photo-dump tool.

---

## 9. Codebase Verification, Audit Findings, Gaps & Technical Debt

Direct inspection of the repository confirmed almost all documented capabilities and uncovered several **undocumented implemented features** as well as concrete **security, privacy, and engineering gaps** to address before opening public signups.

### 9.1 Verified Extras Implemented Beyond Initial Product Brief
- **Interactive World Map (`ChaptersMapModal`)** with `d3-geo` Natural Earth projection, pinch/pan zoom, regional presets, and pin clustering.
- **Color-Coded Editorial Calendar (`ChaptersCalendarModal`)** with automatic non-overlapping track layout.
- **Printable Branded Share QR Cards (`ShareQrModal`)** exporting `1080x1320` PNG cards with Web Share API support.
- **Dynamic Edge-Cached OG Social Previews (`/c/[shareToken]/og-image`)** using `sharp` attention cropping.
- **PWA Manifest & Mobile Install Guide (`/manifest.webmanifest`, `/install`)** with in-app browser escape instructions.
- **Public Creator Bookshelf (`/u/[username]`)** and **Interactive Demo (`/demo`)**.
- **Anti-spam Honeypot (`website` field)** in `POST /api/chapters/[shareToken]/notes`.
- **SQL Migration `015` `pin_version` Qualification:** Verified that `owner_set_trip_plan_companion` in `015` already qualifies `tp.pin_version + 1` and returns `v_updated.pin_version`, avoiding PL/pgSQL output-column ambiguity.

### 9.2 Resolved Security, Privacy & Cleanup Hardening (Migration `018`)

All P0, P1, and high-value P2 audit findings identified during codebase verification have been addressed in code and `supabase/migrations/018_security_and_exif_hardening.sql`:

- **Companion RPC Lockdown (P0):** Revoked `anon`/`authenticated` execute on `get_trip_plan_companion_auth`, `get_trip_plan_companion_details`, and all `companion_*` RPCs; routed all companion calls through server-only `src/lib/supabase/service.ts` (`SUPABASE_SERVICE_ROLE_KEY`) with explicit `p_allow_owner` override, DB-enforced stop caps (40/day, 200/plan), and `http/https` URL validation.
- **EXIF Shutter Speed, Optional GPS Display & Privacy Alignment (P0/P2):** Added `shutter_speed`, `gps_latitude`, and `gps_longitude` to `public.photos`; extracted `ExposureTime` and GPS coordinates in `process/route.ts`; surfaced shutter speed and clickable Google Maps GPS links (when available) cleanly in `ChapterViewer.tsx`; updated `/about` and `/privacy` to accurately describe WebP metadata stripping vs. untouched HD originals and optional EXIF GPS display.
- **Public Chapter Itinerary Visibility Check (P1):** `get_public_chapter_trip_plan` now joins `public.chapters` and requires `visibility in ('shareable', 'profile') or owner_id = auth.uid()`.
- **Durable Cross-Instance Rate Limiting (P1):** Added `public.rate_limit_events` and atomic `service_role` RPCs (`consume_rate_limit`, `check_rate_limit_count`, `record_rate_limit_event`, `clear_rate_limit_bucket`) wired into `src/lib/rate-limit.ts` and `src/lib/planCompanionAuth.ts` (with bounded in-memory fallback).
- **Companion Link Privacy & Upload/Delete Reliability (P1):** Added `robots: noindex, nofollow` to `src/app/plan/[planToken]/page.tsx`; added `MAX_PHOTOS_PER_CHAPTER` race re-check in `process/route.ts`; switched chapter deletion (`DELETE /api/dashboard/chapters/[id]`) and plan subchapter photo counts to `fetchRowsInChunks`.
- **Owner Query & Code Cleanup (P2):** Eliminated two unnecessary itinerary queries for owners in `src/app/c/[shareToken]/page.tsx`, removed dead `isItineraryPrivate` prop from `ChapterViewer.tsx`, removed unused `src/app/actions/interactions.ts` (and revoked writes on legacy `public.interactions`), fixed the subchapter visibility error copy in `chapters/[id]/route.ts`, and capped imported plan titles to `MAX_CHAPTER_TITLE_LENGTH` (60).

### 9.3 Remaining Technical Debt & Pre-Public-Launch Checklist

1. **Deployment Prerequisites for Migration `018`:** Run `supabase/migrations/018_security_and_exif_hardening.sql` on staging and production Supabase projects, and set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` and Vercel environment variables (staging + production).
2. **Monolithic Stylesheet (`src/app/globals.css` ~11,000 lines):** Progressively split into modular feature/route CSS files or Tailwind layers to simplify maintenance.
3. **Server-Side Initial Data for Plan Routes:** `/dashboard/plans/[id]` and `/dashboard/plans/[id]/edit` still fetch plan details client-side on mount; moving initial loads to Server Components (matching `/dashboard/chapters/[id]`) will remove the loading flash.
4. **Automated Test Suite:** `package.json` currently includes `lint` and `build` without unit/E2E tests. Add Vitest + Playwright smoke tests for auth, RLS, companion PIN cookies, BYO AI import, and download `403` enforcement before public launch.
5. **Content Safety & Abuse Workflow:** Add automated content moderation/CSAM scanning and an abuse/DMCA takedown flow prior to opening unrestricted public signups.

---

## 10. Phased Product Roadmap (Next 3 Horizons)

### Horizon 1: Now - Beta Hardening & Public Launch
*Goal: Close all security/privacy gaps, harden Plan Beta, and validate organic sharing and activation metrics.*

- **Security & Privacy Hardening (Completed in Migration `018`):**
  - Companion RPCs locked down to `service_role`, chapter visibility enforced in `get_public_chapter_trip_plan`, durable Postgres rate limiting deployed, `noindex` added to `/plan/[planToken]`, shutter speed + optional GPS EXIF added, and `/about` + `/privacy` aligned.
  - Deploy migration `018` and configure `SUPABASE_SERVICE_ROLE_KEY` across staging and production.
- **Plan Beta Polish:**
  - Server-render initial data for `/dashboard/plans/[id]` and `/edit` for instant load.
  - Add automated smoke/integration tests covering `planImport.ts`, companion PIN cookie lifecycle, and download `403` enforcement.
- **Launch Readiness:**
  - Instrument core privacy-respecting product analytics (Activation: % signups publishing 1 chapter with 5+ photos & copying link; Viral Loop: % guests converting to signups; Plan->Chapter link rate).
  - Add automated abuse/DMCA reporting workflow and content safety/CSAM scanning ahead of open public signups.

### Horizon 2: Next - hiplah Finance & Suite Cohesion
*Goal: Complete the "Plan -> Spend -> Keep" triangle and increase repeat group engagement.*

- **hiplah Finance MVP:**
  - **Pass 1 & Pass 2 (Shipped in Beta, Migrations `019`-`020`):** Multi-currency group expense tracker (`/dashboard/finance`, `/dashboard/finance/[id]`), cached FX converter + custom overrides, equal/exact/shares/settlement splits, greedy minimum-transfer settlement summary, PIN-protected zero-account companion access (`/finance/[financeToken]`), bulk delete for trackers and entries, and 3-way Plan/Chapter/Finance linking and jump links.
  - **Next (Pass 3):** Offline-first PWA queue (`IndexedDB` / Service Worker sync using `client_tx_id` idempotency) for flights, ferries, and remote road trips with spotty reception.
- **Cross-Pillar Cohesion:**
  - Unified Moment Linking: link a Plan, an Expense Tracker, and a Photo Chapter together as one cohesive occasion (3-way auto-pairing live in Pass 1).
  - One-tap "Convert Plan to Expense Tracker" pre-populating trip dates, destination currency, and companion names.
  - Cross-pillar navigation inside each view so organizers switch seamlessly between Itinerary, Expenses, and Photos.

### Horizon 3: Later - Scale, Paid Tiers & Ecosystem
*Goal: Activate sustainable, high-margin archival monetization and deepen multi-user memory preservation.*

- **Monetization & Storage Lifecycle:**
  - Launch Stripe billing with Annual Archival tiers (hiplah Plus) and optional 90-day Event/Trip Passes.
  - Implement automated HD archival grace-period notifications (Resend transactional email) and safe `originals/` pruning that preserves 2K display chapters forever.
- **Richer Creation & Collaboration:**
  - Collaborative group chapters (PIN-gated or invited friends contributing photos into one shared trip/wedding chapter with owner approval).
  - Offline read-only PWA caching for hiplah Plan itineraries while traveling without roaming data.
  - Optional print-ready photo book export or partner fulfillment for milestone chapters.
- **Architecture & Operations at Scale:**
  - Decompose `globals.css` into modular feature stylesheets.
  - Introduce dedicated streaming ZIP/media worker only if chapter photo limits expand beyond browser `client-zip` memory comfort (~500 MB+ single-archive downloads).
