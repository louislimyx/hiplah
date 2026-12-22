# hiplah Vault [BETA] - Architecture & UX Design Blueprint

- **Status:** Complete on `dev` (Passes 1-3 + Centralized Offline Packs `/offline` + In-App PDF.js Canvas Viewer)
- **Target Branch:** `dev` (staging first, then `dev` -> `main` release)
- **Migrations Planned:** `021_hiplah_vault.sql` (Pass 1), `022_hiplah_vault_companion_rpcs.sql` (Pass 2)
- **Confirmed Decisions:**
  1. Dedicated private bucket env var `R2_VAULT_BUCKET_NAME` (`hiplah-vault-dev` / `hiplah-vault`) with automatic fallback to `R2_BUCKET_NAME` if unset.
  2. Unified `500 MB` account storage quota counting `vault_attachments.file_size_bytes` in `get_user_quota_usage()`, with `10 MB` per-file cap and `5` attachments per booking.
  3. `Push to Plan` (Pass 2) for multi-night hotels creates a single check-in stop on the check-in day and offers an optional checkbox to populate `stay_name` / `stay_map_url` across all nights between `start_at` and `end_at` (explicitly indicating any existing `stay_name` before overwriting).
  4. `Push to Finance` (Pass 2) defaults to `Equal among all members` for `Shared` bookings and `Personal (Payer only)` for `Personal` bookings, adjustable in the 1-step confirm modal.
- **Authoring Standard:** Aligned with `AGENTS.md`, `.agents/rules/frontend-editorial-and-mobile.md`, `.agents/rules/supabase-security-and-sql.md`, and `docs/PRODUCT_PAPER.md`

---

## 1. Product Architecture & Suite Mental Model

### 1.1 Where `hiplah Vault` Fits in the Suite
hiplah organizes the full lifecycle of trips, celebrations, and special moments across four focused pillars, all accessible from the single far-right `WorkspaceMenu` (`≡`) in `PlanDashboardHeader`:

| Order in `≡` Menu | Pillar | Badge | Primary Routes | Core Job |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `hiplah Chapters` | (none) | `/dashboard`, `/dashboard/chapters/[id]`, `/c/[shareToken]` | Curate and share full-res widescreen photo chapters. |
| 2 | `hiplah Plan` | (none) | `/dashboard/plans`, `/dashboard/plans/[id]`, `/dashboard/plans/[id]/edit`, `/plan/[planToken]` | Build and view day-by-day itineraries with companions. |
| 3 | `hiplah Finance` | `BETA` | `/dashboard/finance`, `/dashboard/finance/[id]`, `/finance/[financeToken]` | Track multi-currency group expenses and settlements in an Expense Tracker. |
| 4 | `hiplah Vault` | `BETA` | `/dashboard/vault`, `/dashboard/vault/[id]`, `/vault/[vaultToken]` | Store private, offline-ready booking confirmations, PNRs, local addresses, and ticket files. |

### 1.2 Route Map
- **Authenticated Owner Routes (protected by `src/proxy.ts` via `/dashboard/:path*`):**
  - `/dashboard/vault` - Vault Hub (cards, search/filter, Beside Count `Select` + bulk delete, `+ New Vault` modal).
  - `/dashboard/vault/[id]` - Vault Workspace (2-tab Option C editor: `Bookings` | `Settings & Sharing`, plus At-the-Counter cards, Detail Drawer, Show to Driver, Show Ticket/QR, BYO AI Import, Push to Plan / Finance).
- **Zero-Account Companion Route (unauthenticated, PIN-gated, `robots: noindex, nofollow`):**
  - `/vault/[vaultToken]` - Companion Vault View (locked PIN screen -> read-only view of **`Shared` bookings only** and their attachments).
- **API Routes:**
  - Owner CRUD: `/api/vault`, `/api/vault/bulk-delete`, `/api/vault/[id]`, `/api/vault/[id]/bookings`, `/api/vault/[id]/bookings/[bookingId]`, `/api/vault/[id]/bookings/bulk-delete`, `/api/vault/[id]/import`
  - Owner Attachments: `/api/vault/[id]/bookings/[bookingId]/attachments/presign`, `/api/vault/[id]/bookings/[bookingId]/attachments/confirm`, `/api/vault/[id]/bookings/[bookingId]/attachments/[attachmentId]` (DELETE), `/api/vault/attachments/[attachmentId]/file` (authenticated GET stream)
  - Owner Integrations & Sharing: `/api/vault/[id]/bookings/[bookingId]/push-plan`, `/api/vault/[id]/bookings/[bookingId]/push-finance`, `/api/vault/[id]/companion`
  - Companion (Pass 2): `/api/vault/companion/[vaultToken]/unlock`, `/api/vault/companion/[vaultToken]/lock`, `/api/vault/companion/[vaultToken]` (GET shared detail for offline refresh), `/api/vault/companion/[vaultToken]/attachments/[attachmentId]/file` (GET stream for shared attachments only)

### 1.3 Linking & Strict Privacy Isolation
- **1-to-1 Cross-Pillar Linking (Owner-Only):**
  - A `trip_vaults` row may optionally link to one `plan_id` (`trip_plans.id`, unique partial index), one `finance_tracker_id` (`expense_trackers.id`, unique partial index), and one `chapter_id` (`chapters.id`, unique partial index).
  - When creating a Vault from a Plan or Expense Tracker (e.g., `/dashboard/vault?linkPlan=[id]` or `?linkFinance=[id]`), the Create Vault modal auto-pairs the linked Plan, Expense Tracker, and Chapter just like `CreateExpenseTrackerModal`.
  - **Cover Thumbnail Reuse (Private Only):** On `/dashboard/vault`, if `chapter_id` is linked, the Vault Hub card reuses the linked Chapter's cover thumbnail via `resolveChapterCoverUrl` (falling back to the matte editorial emblem when standalone or photo-less).
- **Strict Isolation Boundaries:**
  - **Chapters (`/c/[shareToken]`, `/u/[username]`):** NEVER query `trip_vaults`, `vault_bookings`, or `vault_attachments`. Vaults are completely invisible to chapter guests.
  - **Plan Companion (`/plan/[planToken]`):** NEVER queries or exposes Vault data. Even if a booking was pushed to a Plan stop, the stop only holds sanitized schedule fields (`start_time`, `title`, `address`, `map_url`, non-sensitive notes). PNR codes, passenger/passport details, fare rules, and attachment URLs are strictly stripped.
  - **Finance Companion (`/finance/[financeToken]`):** NEVER queries or exposes Vault data. A pushed expense entry only holds standard Expense Tracker fields (`title`, `category`, `amount_minor`, `currency`, `expense_date`, `client_tx_id`).
  - **Owner Jump Links Only:** Private `Open Vault ↗` / `+ Create Vault` shortcuts appear only inside authenticated owner pages (Plan View, Plan Editor, Expense Tracker, Chapter Builder).

---

## 2. Database Schema & RLS / RPC Design

Sequential migrations following `020_hiplah_finance_companion_rpcs.sql`:
- **Pass 1:** `supabase/migrations/021_hiplah_vault.sql`
- **Pass 2:** `supabase/migrations/022_hiplah_vault_companion_rpcs.sql`

### 2.1 Tables (`021_hiplah_vault.sql`)

#### `public.trip_vaults`
```sql
create table if not exists public.trip_vaults (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  country text,
  start_date date,
  end_date date,
  chapter_id uuid references public.chapters(id) on delete set null,
  plan_id uuid references public.trip_plans(id) on delete set null,
  finance_tracker_id uuid references public.expense_trackers(id) on delete set null,
  -- Companion PIN sharing (matches trip_plans & expense_trackers)
  share_token text not null unique,
  companion_enabled boolean not null default false,
  pin_hash text,
  pin_salt text,
  pin_version integer not null default 1,
  -- Forward-compatible email forwarding alias (e.g. vault+<token>@inbound.hiplah.com)
  inbound_email_token text unique,
  inbound_email_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```
- **Indexes:**
  - `trip_vaults_owner_id_idx` on `(owner_id)`
  - `trip_vaults_chapter_id_unique` unique partial on `(chapter_id) where chapter_id is not null`
  - `trip_vaults_plan_id_unique` unique partial on `(plan_id) where plan_id is not null`
  - `trip_vaults_finance_tracker_id_unique` unique partial on `(finance_tracker_id) where finance_tracker_id is not null`
  - `trip_vaults_share_token_idx` on `(share_token)`
  - `trip_vaults_inbound_email_token_idx` unique partial on `(inbound_email_token) where inbound_email_token is not null`

#### `public.vault_bookings`
```sql
create table if not exists public.vault_bookings (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references public.trip_vaults(id) on delete cascade,
  category text not null default 'other' check (
    category in (
      'flight', 'hotel', 'car_rental', 'train_ferry',
      'tour', 'ticket', 'insurance', 'other'
    )
  ),
  status text not null default 'confirmed' check (
    status in ('confirmed', 'pending', 'cancelled')
  ),
  visibility text not null default 'personal' check (
    visibility in ('personal', 'shared')
  ),
  title text not null,                      -- e.g. "SQ638 Singapore -> Tokyo Narita" or "Park Hyatt Tokyo"
  provider text,                            -- e.g. "Singapore Airlines", "Booking.com", "Klook"
  confirmation_code text,                   -- PNR / booking reference (1-tap copy on front card)
  -- Local wall-clock + UTC sorting accuracy
  start_at timestamptz,                     -- Primary chronological sort key (check-in / departure)
  end_at timestamptz,                       -- Check-out / arrival / policy expiry
  timezone text,                            -- IANA start timezone e.g. "Asia/Singapore" (always formatted in this TZ, never device TZ)
  end_timezone text,                        -- Optional IANA arrival/end timezone e.g. "Asia/Tokyo" (falls back to timezone when null)
  all_day boolean not null default false,   -- True for date-only bookings (e.g. attraction pass, insurance)
  -- Location & "Show to Driver" card
  location_name text,                       -- e.g. "Narita Airport Terminal 1" or "Shinjuku Park Tower"
  address text,                             -- Latin/English searchable address
  local_address text,                       -- Local-script address e.g. "東京都新宿区西新宿3-7-1-2"
  map_url text,                             -- Optional http/https map link (fallback to Google Maps search)
  -- Actionable free-cancellation cutoff
  free_cancel_until timestamptz,            -- Surfaced as "Free cancel until 14 Mar · 3 days left"
  -- Cost metadata (for optional Push to Finance)
  amount_minor integer check (amount_minor is null or amount_minor >= 0),
  currency text,                            -- 3-letter ISO 4217 code e.g. "JPY", "SGD"
  -- Secondary details (1 tap deeper in Detail Drawer)
  details_json jsonb not null default '{}'::jsonb,
  notes text,
  -- Suite integration tracking & idempotency
  pushed_plan_stop_id uuid references public.trip_plan_stops(id) on delete set null,
  pushed_finance_entry_id uuid references public.expense_entries(id) on delete set null,
  -- Capture provenance & future email ingestion deduplication
  source_type text not null default 'manual' check (
    source_type in ('manual', 'ai_import', 'email_inbound')
  ),
  source_ref text,                          -- Optional Message-ID / client dedup key
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```
- **Structured `details_json` convention (typed in `src/lib/vault-types.ts`, sanitized on save):**
  - Flight: `{ flight_number, departure_airport, arrival_airport, terminal, gate, seat, baggage, cabin_class, passenger_names }`
  - Hotel: `{ room_type, guests_count, check_in_window, check_out_window, breakfast_included, check_in_instructions }`
  - Car rental: `{ pickup_location, dropoff_location, vehicle_class, fuel_policy, insurance_tier }`
  - Train / Ferry: `{ line_name, coach, seat, departure_station, arrival_station }`
  - Tour / Ticket: `{ meeting_point, duration, entry_window, inclusions, qr_payload }`
  - Insurance: `{ policy_number, emergency_phone, coverage_summary }`
- **Timezone Handling Strategy:**
  - Store `start_at` and `end_at` as `timestamptz` (UTC instant) for accurate chronological ordering and "Happening Now / Up Next" comparison against `Date.now()`, alongside `timezone` (start/primary IANA timezone) and nullable `end_timezone` (arrival/end IANA timezone, falling back to `timezone` when null).
  - Always format `start_at` in `booking.timezone` and `end_at` in `booking.end_timezone ?? booking.timezone` (falling back to UTC only if no timezone is stored, never shifting to the viewer's device timezone), so departure and check-in times stay rock-solid before travel and in airplane mode.
- **Indexes on `vault_bookings`:**
  - `vault_bookings_vault_start_idx` on `(vault_id, start_at asc nulls last, sort_order asc)`
  - `vault_bookings_vault_visibility_idx` on `(vault_id, visibility)` (speeds up companion `visibility = 'shared'` queries)
  - `vault_bookings_free_cancel_idx` on `(vault_id, free_cancel_until) where free_cancel_until is not null and status <> 'cancelled'`
  - `vault_bookings_source_ref_unique` unique partial on `(vault_id, source_ref) where source_ref is not null` (idempotent future inbound email webhook ingestion)

#### `public.vault_attachments`
```sql
create table if not exists public.vault_attachments (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references public.trip_vaults(id) on delete cascade,
  booking_id uuid not null references public.vault_bookings(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  r2_key text not null unique,              -- vault/{vault_id}/{booking_id}/{uuid}.{ext}
  original_filename text not null,
  mime_type text not null check (
    mime_type in (
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp'
    )
  ),
  file_size_bytes bigint not null check (file_size_bytes > 0 and file_size_bytes <= 10485760),
  file_hash text,                           -- SHA-256 hex for duplicate detection
  is_primary boolean not null default false, -- Shown first on 1-tap "Show Ticket / QR"
  created_at timestamptz not null default now()
);
```
- **Indexes:**
  - `vault_attachments_booking_idx` on `(booking_id, is_primary desc, created_at asc)`
  - `vault_attachments_vault_idx` on `(vault_id)`
  - `vault_attachments_owner_idx` on `(owner_id)` (fast storage quota sum)

### 2.2 RLS Policies & Column-Scoped Grants (`021_hiplah_vault.sql`)
Following `019_hiplah_finance.sql` and `.agents/rules/supabase-security-and-sql.md`:
1. `alter table ... enable row level security;` on `trip_vaults`, `vault_bookings`, `vault_attachments`.
2. **Zero `anon` privileges** on all three tables (`revoke all ... from anon, authenticated;`).
3. **Owner-only RLS policies** (`to authenticated`):
   - `trip_vaults`: `owner_id = auth.uid()`. Insert/Update `with check` verifies linked `chapter_id` (top-level, owned), `plan_id` (owned), and `finance_tracker_id` (owned).
   - `vault_bookings`: `exists (select 1 from public.trip_vaults tv where tv.id = vault_bookings.vault_id and tv.owner_id = auth.uid())`.
   - `vault_attachments`: `owner_id = auth.uid()` AND `exists (select 1 from public.vault_bookings vb join public.trip_vaults tv on tv.id = vb.vault_id where vb.id = vault_attachments.booking_id and vb.vault_id = vault_attachments.vault_id and tv.owner_id = auth.uid())`.
4. **Column-scoped grants on `trip_vaults`:**
   - Explicitly `revoke select (pin_hash, pin_salt) on public.trip_vaults from anon, authenticated;`
   - Grant `select`, `insert`, `update` only on non-secret columns (excluding `pin_hash` and `pin_salt`; PIN mutations go exclusively through `owner_set_vault_companion`).
5. **Hard SQL Caps (enforced in route handlers AND SQL triggers/RPCs):**
   - Max `100` bookings per vault.
   - Max `5` attachments per booking.
   - Max `10 MB` (`10,485,760` bytes) per attachment.

### 2.3 Companion & Owner RPCs (`022_hiplah_vault_companion_rpcs.sql`)
All functions declare `security definer set search_path = public`, alias every table (`public.trip_vaults as tv`), qualify every column, and explicitly `revoke all ... from public, anon, authenticated;` before granting minimally:

1. **`public.owner_set_vault_companion(p_vault_id uuid, p_companion_enabled boolean, p_pin_hash text, p_pin_salt text, p_share_token text)`**
   - Granted to: `authenticated` only.
   - Checks `tv.owner_id = auth.uid()`, requires PIN before enabling, updates `companion_enabled`, `pin_hash`, `pin_salt`, `share_token`, and increments `pin_version = tv.pin_version + 1` to instantly invalidate all existing companion cookies.
2. **`public.get_vault_companion_auth(p_share_token text)`**
   - Granted to: `service_role` only.
   - Returns `(vault_id, title, companion_enabled, pin_hash, pin_salt, pin_version)` for server-side `scryptSync` PIN verification and HMAC-SHA256 cookie verification (`src/lib/vaultCompanionAuth.ts`).
3. **`public.get_vault_companion_detail(p_vault_id uuid)`**
   - Granted to: `service_role` only.
   - Verifies `tv.companion_enabled = true`.
   - Returns explicit `jsonb_build_object` containing ONLY safe vault metadata (`id`, `title`, `country`, `start_date`, `end_date`, `updated_at`) and bookings where **`vb.visibility = 'shared'`** enforced directly in SQL.
   - Joins attachments ONLY for those `shared` bookings, returning attachment metadata (`id`, `booking_id`, `original_filename`, `mime_type`, `file_size_bytes`, `is_primary`) — **never** `r2_key`, `owner_id`, `pin_hash`, `pin_salt`, `pin_version`, `share_token`, `inbound_email_token`, or any `personal` booking.
4. **`public.get_vault_companion_attachment(p_vault_id uuid, p_attachment_id uuid)`**
   - Granted to: `service_role` only.
   - Joins `vault_attachments as va` -> `vault_bookings as vb` -> `trip_vaults as tv` with strict SQL predicates:
     `va.id = p_attachment_id and va.vault_id = p_vault_id and vb.id = va.booking_id and vb.vault_id = p_vault_id and vb.visibility = 'shared' and tv.id = p_vault_id and tv.companion_enabled = true`.
   - Returns `(r2_key, original_filename, mime_type, file_size_bytes)` strictly to the server-side file streaming route handler. If a booking is toggled from `shared` back to `personal`, companion access to its attachment immediately returns `404` on the very next request.

---

## 3. Private File Storage & Quota Design (Cloudflare R2)

### 3.1 Audit of Current R2 Setup (`src/lib/r2.ts`)
Direct inspection of `src/lib/r2.ts` and `src/app/api/uploads/presign/route.ts` confirmed:
- The existing buckets (`hiplah-dev` staging, `hiplah` production) are **already private** (no `R2_PUBLIC_URL` exists anywhere in the repo).
- All chapter media is served via S3 presigned GET URLs (`generateMediaUrl` signs 2-hour URLs bucketed to the UTC hour with `Cache-Control: private, max-age=3600`).
- **Why Vault MUST NOT reuse `generateMediaUrl`:**
  1. **Revocation delay:** A 2-hour presigned URL remains valid even if the owner deletes the booking, toggles a booking from `Shared` to `Personal`, or resets the companion PIN.
  2. **Blast radius if a public domain is ever attached to `hiplah`:** If a public custom domain (`media.hiplah.com`) is ever enabled on the photo bucket later for CDN optimization, any Vault PDFs sitting in that same bucket could become exposed if bucket rules aren't scoped.
  3. **Browser XSS & MIME sniffing risk:** Serving user-uploaded files directly from an R2 URL or without hardened headers risks script execution if a malicious HTML/SVG file slips past extension checks.
  4. **Offline PWA caching:** Fetching cross-origin expiring R2 presigned URLs inside a Service Worker / IndexedDB offline sync hits CORS and URL-rotation issues.

### 3.2 Recommended Private Storage & Delivery Architecture
- **Bucket Isolation (Recommended):**
  - Introduce an optional dedicated private bucket env var `R2_VAULT_BUCKET_NAME` (e.g. `hiplah-vault-dev` / `hiplah-vault`) in `src/lib/r2.ts` with a **safe fallback** to `R2_BUCKET_NAME` only when `R2_VAULT_BUCKET_NAME` is unset in local dev. In production, configure `R2_VAULT_BUCKET_NAME` as a strictly private bucket with Public Access permanently disabled.
  - Key namespace: `vault/{vaultId}/{bookingId}/{uuid}.{ext}` (distinct from `chapters/{chapterId}/...`).
- **Upload Flow (Presigned PUT + Server-Side Confirm):**
  1. Client converts `.heic`/`.heif` to JPEG in-browser via the existing lazy-loaded `heic-to` utility (matching `ChapterBuilder.tsx`), computes SHA-256 `file_hash`, and requests `POST /api/vault/[id]/bookings/[bookingId]/attachments/presign`.
  2. Server validates owner session, MIME type allowlist, file size (`<= 10 MB`), per-booking cap (`< 5`), and storage quota, returning a 5-minute presigned R2 `PUT` URL.
  3. Client uploads directly to R2.
  4. Client calls `POST /api/vault/[id]/bookings/[bookingId]/attachments/confirm`. Server runs `HeadObject` + reads the first 16 bytes (magic-byte sniffing) to verify the actual binary header matches the declared MIME type (`%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`). If magic bytes fail or size exceeds `10 MB`, the server immediately deletes the R2 object and returns `415` / `413`.
  5. **Explicitly blocked types:** `text/html`, `image/svg+xml`, `application/javascript`, `.zip`, `.exe`, `.docx`.
- **Authenticated Streaming Proxy (Zero Raw R2 URLs in Client Props):**
  - Owner endpoint: `GET /api/vault/attachments/[attachmentId]/file?download=0|1`
  - Companion endpoint: `GET /api/vault/companion/[vaultToken]/attachments/[attachmentId]/file?download=0|1`
  - Both endpoints verify auth (Supabase `getUser()` + owner check, or `requireUnlockedVaultCompanion` + `get_vault_companion_attachment` RPC), fetch the object stream from R2 (`GetObjectCommand`), and stream it back with hardened security headers:
    - `Content-Type`: validated allowlisted MIME (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`)
    - `Content-Disposition`: `inline; filename="<sanitized>"` (for viewer) or `attachment; filename="<sanitized>"` (for download)
    - `Cache-Control: private, no-store` (prevents proxy/shared caching; offline copies are stored explicitly in IndexedDB)
    - `X-Content-Type-Options: nosniff`
    - `Content-Security-Policy`: for images use `default-src 'none'; sandbox`; for `application/pdf` use `default-src 'none'; frame-ancestors 'self'; object-src 'self'` (omitting `sandbox` so Chrome/Safari built-in PDF viewers render inline reliably, paired with strict server-side `%PDF-` magic-byte validation and a one-tap `Open PDF` / `Download` fallback).
    - `Referrer-Policy: no-referrer`
  - Note on Vercel Function payload limits: Vercel Serverless Functions have a `4.5 MB` response body limit for buffered responses, whereas **streaming `ReadableStream`** responses (supported on Node.js Fluid Compute) bypass the 4.5 MB buffer cap, and we can cap attachments at `10 MB` (or for >4 MB files if needed, optionally redirect to a 60-second single-use presigned GET URL with `ResponseContentDisposition` and `ResponseContentType`). Streaming `GetObjectCommand.Body.transformToWebStream()` in Next 16 Route Handlers works cleanly for up to `10 MB` PDFs and keeps same-origin offline caching seamless.

### 3.3 Storage Quota & Cleanup
- **Quota Accounting (Recommended: Unified `500 MB` Account Quota):**
  - Update `public.get_user_quota_usage()` in `021_hiplah_vault.sql` so `total_storage_bytes` equals `coalesce(sum(photos.file_size_bytes), 0) + coalesce(sum(vault_attachments.file_size_bytes), 0)`.
  - Typical booking PDFs/screenshots are `150 KB - 1.5 MB` (a full 15-booking trip is ~5-15 MB), so sharing the `500 MB` Friends Beta cap keeps `WorkspaceMenu`'s single Storage bar honest and prevents unbounded R2 abuse.
  - Per-file cap: **`10 MB`** (`MAX_VAULT_FILE_SIZE_BYTES`), max **`5`** attachments per booking, max **`100`** bookings per vault.
- **Batch R2 Deletion:**
  - Deleting a booking (`DELETE /api/vault/[id]/bookings/[bookingId]`), bulk-deleting bookings (`POST /api/vault/[id]/bookings/bulk-delete`), or bulk-deleting vaults (`POST /api/vault/bulk-delete`) queries all affected `vault_attachments.r2_key` rows first, deletes DB rows (cascading child records), and calls `deleteR2ObjectsInBatches(keys)` against the Vault bucket.

---

## 4. Capture Flows (Manual + Original File + BYO AI JSON Import)

Zero inbox OAuth is ever requested. Users have three frictionless ways to add bookings, all converging on the same normalized booking model:

### 4.1 Flow A: Bring Your Own AI (`VaultAiImportModal.tsx` + `src/lib/vaultImport.ts`)
Mirrors `PlanAiImportModal.tsx` and `FinanceAiImportModal.tsx` (`$0` server AI COGS, `jsonrepair` backed):
- **2 Prompt Modes (context-injected with Vault title, dates, and country):**
  1. `Screenshots & PDFs` - User copies prompt, drops 1-10 confirmation screenshots or PDFs into ChatGPT / Gemini / Claude, pastes JSON back.
  2. `Emails & confirmation text` - User copies prompt + pastes raw confirmation email text or WhatsApp booking notes.
- **Strict JSON Schema (`src/lib/vaultImport.ts`):**
```json
{
  "bookings": [
    {
      "category": "flight | hotel | car_rental | train_ferry | tour | ticket | insurance | other",
      "title": "SQ638 Singapore to Tokyo Narita",
      "provider": "Singapore Airlines",
      "confirmation_code": "AB12CD",
      "status": "confirmed | pending | cancelled",
      "start_at": "2026-04-12T23:55:00+08:00",
      "end_at": "2026-04-13T08:00:00+09:00",
      "timezone": "Asia/Singapore",
      "all_day": false,
      "location_name": "Changi Airport Terminal 3",
      "address": "65 Airport Blvd, Singapore 819663",
      "local_address": "",
      "map_url": "",
      "free_cancel_until": "2026-04-10T23:59:00+09:00",
      "amount": 1240.00,
      "currency": "SGD",
      "details": {
        "flight_number": "SQ638",
        "departure_airport": "SIN",
        "arrival_airport": "NRT",
        "terminal": "T3",
        "seat": "42A",
        "baggage": "30 kg checked",
        "arrival_timezone": "Asia/Tokyo"
      },
      "notes": "Online check-in opens 48h before departure."
    }
  ]
}
```
- **Prompt Rules (baked into copyable prompt):**
  - Return ONLY raw valid JSON matching the schema (no commentary).
  - Leave `map_url` as `""` (never hallucinate dead Google Maps URLs; hiplah auto-generates search links from `address`).
  - For hotels/venues in non-Latin destinations (Japan, Korea, China, Thailand, Taiwan, etc.), populate `local_address` in the local script whenever visible in the confirmation so the "Show to Driver" card works immediately.
  - Extract `free_cancel_until` as an ISO-8601 timestamp with offset if a free-cancellation deadline is shown; otherwise `null`.
  - Use plain hyphens (`-`), never em-dashes.
  - Cap at `50` bookings per import (`250,000` chars max raw input).
- **Duplicate Detection & Review Step (Step 2 of `VaultAiImportModal`):**
  - Parses via `jsonrepair`, normalizes category/status/dates/minor-unit amounts, and flags probable duplicates against existing bookings in the Vault (matching normalized `confirmation_code` OR matching `category` + `start_at` date + similar `title`). Duplicates default to unchecked with a clear `Possible duplicate` pill.
  - **Pairing Original Files Smoothly:** On Step 2 (Review), each parsed booking row includes an optional `+ Attach PDF / image` drop/picker right on the review card. When the user clicks `Import N bookings`, hiplah saves the booking rows first and immediately uploads any attached original files to their respective bookings via the presign + confirm pipeline. Users can also attach or add files later inside any booking card.

### 4.2 Flow B: Quick Manual Form + Drop Original First
- Clicking `+ Add Booking` opens a clean modal (`VaultBookingModal.tsx`) with an optional **"Attach original PDF or ticket image"** dropzone at the top so a traveler can drop a screenshot/PDF immediately and fill just the 3-4 essentials (`Category`, `Title`, `Confirmation code`, `Date & time`) in under 15 seconds, with secondary fields (`Local address`, `Free cancel until`, `Cost`, `Details`, `Notes`) collapsed under `More details`.
- Default `visibility` is always **`Personal`** (owner-only), with a clear toggle to `Shared with companions`.

### 4.3 Flow C: Future Inbound Email Forwarding (Schema-Ready, Zero Breaking Changes)
- `trip_vaults.inbound_email_token` + `inbound_email_enabled` and `vault_bookings.source_type` (`'email_inbound'`) + `source_ref` (`Message-ID`) are included in migration `021`.
- When Resend Inbound (or Cloudflare Email Routing Worker) is wired in a later phase, a webhook receives `vault+{inbound_email_token}@inbound.hiplah.com`, verifies the token, extracts attachments into `vault_attachments`, and passes structured output through the exact same `vaultImport.ts` normalizer with `source_ref = email.messageId` for idempotency.

---

## 5. Screen-by-Screen UX Wireframes (Desktop & `390px` Mobile)

All screens strictly follow `src/app/globals.css` tokens (`--charcoal #121212`, `--charcoal-raised #191918`, `--paper #f7f6f2`, `--accent #d6c7a9`, `Playfair Display` + `Inter`, square `0px` editorial corners, `44px` control height, zero em-dashes, zero horizontal page overflow at `390px`).

### 5.1 Vault Hub (`/dashboard/vault`)
Matches `/dashboard/plans` and `/dashboard/finance` geometry:
```text
[ hiplah ]                                                      [ ≡ ]
---------------------------------------------------------------------
VAULT [BETA]
Louis's Vault                                          [ + New Vault ]
3 vaults   [ Select ]                           [ Filters ]
---------------------------------------------------------------------
+---------------------------+  +---------------------------+
| [Linked Chapter Cover or  |  | [Matte Editorial Emblem]  |
|  Matte Editorial Emblem]  |  |                           |
+---------------------------+  +---------------------------+
| Hokkaido Winter 2026      |  | Penang Long Weekend       |
| Japan · 12-19 Dec 2026    |  | Malaysia · 4-6 Apr 2026   |
| 9 bookings · 4 shared     |  | 3 bookings · Private      |
| Next: SQ638 · 12 Dec      |  | Free cancel: 1 upcoming   |
| [ Open Vault ] [ Plan ↗ ] |  | [ Open Vault ]            |
+---------------------------+  +---------------------------+
```
- **Beside Count rule:** `[ Select ]` (`.bulk-select-utility-btn`) sits immediately beside `N vaults` (hidden when count is `0`), opening the shared `BulkActionBar` + `BulkDeleteConfirmModal` (confirming attached booking files will be deleted while linked Plans, Expense Trackers, and Chapters remain untouched).
- **Collapsible `Filters` bar:** Search (title, country, PNR, provider), Link status (`All`, `Linked`, `Standalone`), Companion PIN status (`All`, `PIN enabled`, `Private`), Sort (`Upcoming first`, `Recently updated`, `Title`).

### 5.2 Vault Workspace (`/dashboard/vault/[id]`)
Clean 2-tab Option C workspace (`Bookings` | `Settings & Sharing`):

```text
[ hiplah ]                                                      [ ≡ ]
---------------------------------------------------------------------
<- All Vaults   ·   Linked: Plan ↗ · Finance ↗
Hokkaido Winter 2026
Japan · 12-19 Dec 2026 · Saved offline ✓ (11.4 MB)
[ Save Offline ]   [ Import AI ]   [ + Add Booking ]

[ Bookings (9) ]  [ Settings & Sharing ]
---------------------------------------------------------------------
ACTION REQUIRED · FREE CANCELLATION
• Park Hyatt Niseko · Free cancel until 10 Dec · 3 days left  [ View ]
---------------------------------------------------------------------
HAPPENING NOW / UP NEXT
+-------------------------------------------------------------------+
| FLIGHT · CONFIRMED · PERSONAL                              [ 12 Dec ]
| SQ638 Singapore -> Tokyo Narita                                   |
| Thu 12 Dec · 23:55 SGT -> 08:00 JST                               |
| Changi Airport Terminal 3                                         |
|                                                                   |
| PNR: [ AB12CD  Copy ]                                             |
| [ Ticket / QR (1) ]  [ Map ]  [ Details ]                         |
+-------------------------------------------------------------------+

9 bookings   [ Select ]       [ All | Flights | Stays | ... ]  (chip strip)
---------------------------------------------------------------------
CHRONOLOGICAL TIMELINE (grouped by date)
THU 12 DEC
+-------------------------------------------------------------------+
| HOTEL · FREE CANCEL UNTIL 10 DEC · SHARED                         |
| Park Hyatt Niseko Hanazono                                        |
| Check-in 15:00 · 3 nights · Booking.com                           |
| 328-47 Aza Iwaobetsu, Kutchan, Hokkaido                           |
|                                                                   |
| Ref: [ 4491-8820  Copy ]                                          |
| [ Ticket / PDF ]  [ Show to Driver ]  [ Map ]  [ Details ]        |
+-------------------------------------------------------------------+
```

#### At-the-Counter Front Card Design (Uncluttered on `390px` Mobile)
Only 4 primary elements live on the front card:
1. **Top meta strip:** Category pill + Status badge (`Confirmed`, `Pending`, `Free cancel until 10 Dec`, `Cancelled`) + Privacy badge (`Personal` muted / `Shared` warm sand).
2. **Title, Date/Time & Location:** Bold title, local-timezone date/time, and short location name.
3. **1-Tap Copy Confirmation / PNR Bar:** High-contrast monospace code box (`AB12CD`) with a `44px` tap target `Copy` button that flips to `Copied ✓` for 2 seconds.
4. **Action Row (thumb-friendly, wraps cleanly at `390px`):**
   - `Ticket / QR` (opens full-brightness viewer if attachment exists; hidden if no file attached).
   - `Show to Driver` (appears whenever `local_address` or `address` exists; opens the large-type Taxi Card modal).
   - `Map` (opens `map_url` or auto-generated Google Maps search URL).
   - `Details` (opens the 1-tap Detail Drawer).

#### 1-Tap Detail Drawer / Modal
- Displays all secondary details cleanly: provider/platform, check-in/out instructions, flight terminal/seat/baggage, room type, fare rules, notes, cost (`amount_minor` + `currency`), and full attachment list (`Add PDF / image`, `Set primary`, `Download`, `Delete`).
- **Privacy Toggle:** Segmented switch `Personal (Only me)` | `Shared (Visible to companions)`.
- **Suite Integration Actions (Owner-Only):**
  - `Push to Plan` (if linked to a Plan; shows `Synced to Plan (Day 1) ✓` with jump link if already pushed).
  - `Push to Finance` (if linked to an Expense Tracker and cost is present; shows `Logged in Finance ✓` with jump link if already pushed).
- `Edit` and `Delete` actions at the bottom.

#### "Show to Driver" Modal (Taxi Card)
- Full-viewport high-contrast warm-paper (`#f7f6f2`) background with dark matte charcoal (`#121212`) typography for instant readability in a dim taxi or bright sunlight.
- Displays `location_name` at `24px`, `local_address` in huge bold `32px-40px` type (`overflow-wrap: anywhere`), English `address` beneath in smaller muted text, optional phone number from `details_json`, and a single bottom `Close` button.
- Requests `navigator.wakeLock.request("screen")` (when supported) so the screen stays awake while showing the driver.

#### "Show Ticket / QR" Full-Brightness Viewer
- Renders the primary attachment (or lets the user swipe/switch between attachments on the booking):
  - **Images (PNG/JPG/WebP):** Rendered uncropped (`object-fit: contain; width: 100%; height: 100%`) on a crisp pure-white `#ffffff` scanner backdrop so airport/attraction optical barcode & QR scanners read reliably.
  - **PDFs:** Rendered via inline `<iframe src={blobOrFileUrl}>` on desktop, with an instant `Open PDF` / `Download PDF` button on iOS Safari (where inline multi-page PDF iframes are constrained).
  - **Screen Wake Lock:** Uses `navigator.wakeLock.request("screen")` while open, plus a subtle hint `Tip: raise screen brightness for scanners` (browsers cannot programmatically override OS screen brightness, so pure-white canvas + Wake Lock is the honest, reliable web standard).
  - Shows the PNR code + `Copy` button pinned in the top bar for one-hand counter use.

#### `Settings & Sharing` Tab
- **Vault Details:** Title, Country, Start/End dates, 3-way linking selectors (`Linked Plan`, `Linked Expense Tracker`, `Linked Chapter`).
- **Companion Access (Matches Finance 1-Step Pattern):**
  - Toggle `Disabled` | `Enabled with PIN` (1-step `Enable with PIN` flow using `owner_set_vault_companion`).
  - Clear privacy summary banner: `Companions only see bookings marked Shared (4 of 9 bookings). Personal bookings stay hidden.`
  - Copy companion link (`/vault/[vaultToken]`), `Share QR` (`ShareQrModal`), Update PIN, and `Reset Link` (rotates `share_token` and bumps `pin_version`).
- **Offline Cache Controls:** `Save Vault for offline`, cache size indicator, last synced timestamp, and `Clear offline copy`.

### 5.3 Companion Vault View (`/vault/[vaultToken]`)
- **Locked State:** Clean matte charcoal PIN card (`[Vault Title]`, 4-to-8-digit numeric PIN input, `Unlock Vault` button, rate-limited 8 attempts / 15 min + 350ms delay). No login required.
- **Unlocked State:**
  - Read-only At-the-Counter timeline showing **ONLY `Shared` bookings** (zero mention of how many `Personal` bookings exist).
  - Full access to 1-tap PNR Copy, `Show Ticket / QR`, `Show to Driver`, `Map`, `Details`, and `Save for offline` (so companions can also read shared hotel/car bookings in airplane mode).
  - `Lock` button in header clears the companion cookie (`POST /api/vault/companion/[vaultToken]/lock`) AND wipes the Vault's IndexedDB offline cache on that device.

---

## 6. Offline Architecture (Unified With `hiplah Plan`)

### 6.1 Current PWA Audit
- `src/app/manifest.ts` is already live (`display: "standalone"`, `#121212`, `192x192` & `512x512` icons).
- `next.config.ts` uses Next.js 16.5 Turbopack. No Service Worker or IndexedDB layer exists yet.
- **Constraint:** Do NOT add legacy Webpack-only plugins (`next-pwa` / `workbox-webpack-plugin`) that conflict with Turbopack. Use Next.js 16's native, zero-dependency PWA architecture.

### 6.2 Architecture: Native Service Worker (`public/sw.js`) + IndexedDB (`src/lib/offlineStore.ts`)
1. **Service Worker (`public/sw.js`):**
   - Registered by a small client component (`PwaOfflineBootstrap.tsx`) mounted in `src/app/layout.tsx`.
   - Served with `Cache-Control: no-cache, no-store, must-revalidate` and `Content-Type: application/javascript; charset=utf-8` via `headers()` in `next.config.ts`.
   - **Caching strategy:**
     - **App Shell & Static Assets (`/_next/static/**`, `/icons/**`, fonts):** Stale-While-Revalidate / Cache-First (versioned cache name `hiplah-shell-v1`).
     - **Vault & Plan Pages (`/dashboard/vault/[id]`, `/vault/[vaultToken]`, `/dashboard/plans/[id]`, `/plan/[planToken]`):** Network-First with Cache fallback (`hiplah-pages-v1`) so navigating directly to a saved trip in airplane mode still boots the React shell.
     - **NEVER cache `/api/vault/**/file` or sensitive API JSON in the shared Service Worker Cache Storage.** Instead, store sensitive booking JSON and attachment Blobs exclusively in a dedicated **IndexedDB** database (`hiplah_offline_v1`) with explicit user control and deterministic wipe-on-logout.
2. **Unified IndexedDB Store (`src/lib/offlineStore.ts`):**
   - Object stores:
     - `vaults`: keyed by `vaultId` (`{ vault, bookings, savedAt, mode: 'owner' | 'companion', sizeBytes }`).
     - `vault_blobs`: keyed by `attachmentId` (`{ attachmentId, vaultId, mimeType, filename, blob, savedAt }`).
     - `plans`: keyed by `planId` (`{ plan, days, stops, savedAt, mode: 'owner' | 'companion' }`) — unified offline layer so `hiplah Plan` gets airplane-mode reliability for free!
3. **Explicit "Save for Offline" UX:**
   - Inside `/dashboard/vault/[id]` and `/vault/[vaultToken]` (and `/dashboard/plans/[id]` / `/plan/[planToken]`), a calm header pill shows `Save offline` -> `Saving (3/5 files)...` -> `Saved offline ✓ · 8.2 MB`.
   - Clicking `Save offline`:
     1. Fetches fresh vault/booking JSON + downloads every attachment blob via the authenticated same-origin `/file` route into IndexedDB `vault_blobs`.
     2. Calls `navigator.storage?.persist?.()` to request persistent storage.
     3. Automatically re-syncs silently in the background whenever the user opens that Vault while online.
   - When `navigator.onLine === false` (or fetch fails), the Vault Workspace seamlessly hydrates from IndexedDB, displays a subtle warm-sand banner `Offline mode · Showing saved copy from [date/time]`, and renders `Show Ticket / QR` straight from `URL.createObjectURL(blob)` (with strict `URL.revokeObjectURL` cleanup on close/unmount).
4. **iOS Safari 7-Day Eviction Mitigation:**
   - Safari evicts script-writable storage (IndexedDB + Cache API) after 7 days of non-use in regular browser tabs, **except** for apps added to the Home Screen (standalone PWA).
   - Detect iOS Safari non-standalone mode (`!window.matchMedia('(display-mode: standalone)').matches && /iPhone|iPad/i.test(navigator.userAgent)`) and show a concise inline tip below `Saved offline ✓`: `On iPhone, add hiplah to your Home Screen so offline tickets stay saved past 7 days.` linking to `/install`.
5. **Security Cleanup on Sign-Out / Lock / PIN Reset:**
   - `SignOutButton.tsx` calls `clearAllOfflineData()` (deleting all `vaults`, `vault_blobs`, and `plans` records from IndexedDB + clearing `hiplah-pages-v1` cache) before redirecting out.
   - Companion `Lock` button (or any `401` / `404` response indicating PIN reset or disabled companion link) immediately calls `clearOfflineVault(vaultId)` to purge cached shared bookings and PDF/image blobs from that device.

---

## 7. Suite Integrations (Push to Plan & Push to Finance)

### 7.1 Push Booking to `hiplah Plan` (`POST /api/vault/[id]/bookings/[bookingId]/push-plan`)
- **Preconditions:** Owner-only, Vault has a linked `plan_id`, booking has `start_at` (or user picks a target Plan Day in a 1-step confirmation modal).
- **Privacy Sanitization (Non-Negotiable):**
  - **Included:** `start_time` (HH:MM in booking timezone), `title` (e.g. `Flight SQ638 -> Narita` or `Check-in: Park Hyatt Niseko`), `address`, `map_url`, and optional non-sensitive `notes` (user-editable before confirming).
  - **Strictly Stripped:** `confirmation_code` (PNR), `details_json` (passport/passenger names, policy numbers, fare rules), `amount_minor`, `vault_attachments`, and any file URLs.
- **Behavior:**
  - Matches `start_at` date to the corresponding `trip_plan_days.plan_date` (or lets the owner pick a day if dates don't align).
  - For `hotel` bookings, creates a single `Check-in: [Hotel Name]` stop on the check-in day and offers an optional checkbox to populate `stay_name` / `stay_map_url` across all nights between `start_at` and `end_at` (explicitly indicating any day that already has a `stay_name` in the confirm modal before overwriting).
  - Stores the created `trip_plan_stops.id` in `vault_bookings.pushed_plan_stop_id` for idempotency. If already pushed (`pushed_plan_stop_id` is non-null and the stop still exists), the UI shows `Synced to Plan ✓` with a jump link instead of creating a duplicate stop.

### 7.2 Push Booking to `hiplah Finance` (`POST /api/vault/[id]/bookings/[bookingId]/push-finance`)
- **Preconditions:** Owner-only, Vault has a linked `finance_tracker_id`, booking has `amount_minor > 0` and `currency`.
- **Category Mapping:**
  - `hotel` -> `Stay`
  - `flight`, `car_rental`, `train_ferry` -> `Transport`
  - `tour`, `ticket` -> `Activities`
  - `insurance`, `other` -> `General`
- **Idempotency:**
  - Uses deterministic `client_tx_id = "vault:${booking.id}"` on `expense_entries` (leveraging the existing unique index `expense_entries_tracker_client_tx_id_unique` in migration `019`) AND stores `pushed_finance_entry_id` on `vault_bookings`.
  - In a compact 1-step confirm modal, the owner confirms Payer (`paid_by_member_id`), Split (defaulting to `Equal among all members` for `Shared` bookings and `Personal (Payer only)` for `Personal` bookings), and FX rate (using the existing 3-tier `resolveImportedRowFx` logic: tracker custom rate -> live cached rate -> manual).
  - If already pushed, the UI shows `Logged in Finance ✓` with a link to `/dashboard/finance/[trackerId]`.

---

## 8. Phased Implementation Roadmap (3 Safe Passes on `dev`)

Every pass lands on `dev`, runs migrations on staging Supabase (`hiplah-dev`) first, and must pass `npm run lint`, `npm run build`, and `390px` mobile overflow QA before moving to the next pass.

### Pass 1: Core Vault + Private R2 + At-the-Counter Cards + BYO AI + Bulk Delete
- **SQL Migration:** `supabase/migrations/021_hiplah_vault.sql`
  - Creates `trip_vaults`, `vault_bookings`, `vault_attachments`, indexes, owner-only RLS, column-scoped grants, and updates `get_user_quota_usage()` (if unified quota is approved).
- **Types & Server Libs:**
  - Update `src/types/database.ts` with new tables & types.
  - `src/lib/vault-types.ts` (client-safe types, categories, statuses, `details_json` interfaces).
  - `src/lib/vault.ts` (`import "server-only"`, explicit select lists, ownership helpers, validation).
  - `src/lib/vaultImport.ts` (`jsonrepair` parser, 2 copyable prompts, duplicate detection, caps).
  - Update `src/lib/r2.ts` (Vault bucket helper `R2_VAULT_BUCKET_NAME` with fallback, magic-byte validation helper, `getVaultObjectStream`).
  - Update `src/lib/quotas.ts` (`MAX_VAULT_FILE_SIZE_BYTES = 10 MB`, `MAX_ATTACHMENTS_PER_BOOKING = 5`, `MAX_BOOKINGS_PER_VAULT = 100`).
- **API Routes:**
  - `src/app/api/vault/route.ts` (GET/POST), `bulk-delete/route.ts`
  - `src/app/api/vault/[id]/route.ts` (GET/PATCH/DELETE), `import/route.ts`
  - `src/app/api/vault/[id]/bookings/route.ts`, `[bookingId]/route.ts`, `bulk-delete/route.ts`
  - `src/app/api/vault/[id]/bookings/[bookingId]/attachments/presign/route.ts`, `confirm/route.ts`, `[attachmentId]/route.ts`
  - `src/app/api/vault/attachments/[attachmentId]/file/route.ts` (authenticated streaming proxy)
- **UI & Navigation:**
  - Add `hiplah Vault [BETA]` to `src/components/WorkspaceMenu.tsx`.
  - Add lazy loaders to `src/lib/lazy-modals.ts` (`CreateVaultModal`, `VaultBookingModal`, `VaultAiImportModal`, `VaultDriverCardModal`, `VaultTicketViewerModal`).
  - Pages & Components: `src/app/dashboard/vault/page.tsx`, `src/components/VaultHub.tsx`, `src/app/dashboard/vault/[id]/page.tsx`, `src/components/VaultWorkspace.tsx`, `src/components/VaultBookingCard.tsx`, `src/components/VaultBookingDrawer.tsx`, `src/components/VaultDriverCardModal.tsx`, `src/components/VaultTicketViewerModal.tsx`, `src/components/VaultAiImportModal.tsx`.
  - Append editorial & `390px` mobile CSS blocks to `src/app/globals.css`.
- **Pass 1 Verification Checklist:**
  - Create Vault (standalone + linked to Chapter for cover reuse), add manual booking, import via BYO AI with attached PDF/JPG/HEIC, verify magic-byte rejection on renamed `.html`/`.svg`.
  - Verify 1-tap PNR copy, `Show to Driver` local-script card, `Show Ticket / QR` full-brightness viewer, free-cancellation alert strip, and `Happening Now / Up Next` highlight.
  - Verify Beside Count `Select` + bulk delete on both Vault Hub and Bookings list cleans up R2 objects and leaves linked Plans/Finance/Chapters intact.
  - Verify `390px` zero horizontal overflow, zero em-dashes, `npm run lint`, `npm run build`.

### Pass 2: Plan & Finance Push Integrations + Companion PIN Sharing (`Personal` / `Shared` Split)
- **SQL Migration:** `supabase/migrations/022_hiplah_vault_companion_rpcs.sql`
  - Adds `owner_set_vault_companion`, `get_vault_companion_auth`, `get_vault_companion_detail` (SQL-enforced `visibility = 'shared'`), and `get_vault_companion_attachment` (SQL-enforced `visibility = 'shared'`).
- **Server Libs & API Routes:**
  - `src/lib/vaultCompanionAuth.ts` (`import "server-only"`, mirrors `financeCompanionAuth.ts`).
  - `src/app/api/vault/[id]/companion/route.ts` (1-step `Enable with PIN`, update PIN, disable, reset link).
  - `src/app/api/vault/companion/[vaultToken]/unlock/route.ts`, `lock/route.ts`, `route.ts`, `attachments/[attachmentId]/file/route.ts`.
  - `src/app/api/vault/[id]/bookings/[bookingId]/push-plan/route.ts` & `push-finance/route.ts`.
- **UI & Cross-Pillar Links:**
  - `src/app/vault/[vaultToken]/page.tsx` (`robots: noindex, nofollow`) + `src/components/VaultCompanionClient.tsx`.
  - `Settings & Sharing` tab inside `VaultWorkspace.tsx`.
  - Owner-only `Open Vault ↗` / `+ Create Vault` jump links in Plan View, Plan Editor, Expense Tracker, and Chapter Builder.
- **Pass 2 Verification Checklist:**
  - Verify companion `/vault/[vaultToken]` shows ONLY `Shared` bookings; requesting a `Personal` booking's attachment ID via the companion file endpoint returns `404`.
  - Verify toggling a booking from `Shared` -> `Personal` immediately blocks companion file access.
  - Verify PIN change / disable / link reset invalidates existing companion cookie immediately.
  - Verify `Push to Plan` strips PNR, passport/passenger notes, and file URLs, and prevents duplicate stops.
  - Verify `Push to Finance` maps categories, enforces `client_tx_id` idempotency, and links to the Expense Tracker.
  - Verify `/c/[shareToken]`, `/plan/[planToken]`, and `/finance/[financeToken]` never leak Vault data.

### Pass 3: Offline PWA Service Worker + IndexedDB File Caching (Unified With `hiplah Plan`)
- **Files:**
  - `public/sw.js` (zero-dependency native Service Worker for app shell + page navigation fallback).
  - Update `next.config.ts` (`headers()` for `/sw.js` with `Cache-Control: no-cache, no-store, must-revalidate`).
  - `src/lib/offlineStore.ts` (IndexedDB wrapper for `vaults`, `vault_blobs`, and `plans` + `clearAllOfflineData()` / `clearOfflineVault()`).
  - `src/components/PwaOfflineBootstrap.tsx` (mounted in `src/app/layout.tsx`).
  - Wire `Save offline` button, offline indicator banner, Blob URL viewer fallback, and iOS 7-day Add-to-Home-Screen callout into `VaultWorkspace.tsx`, `VaultCompanionClient.tsx`, and `TripPlanOptionCView.tsx` (Plan View + Plan Companion).
  - Wire `clearAllOfflineData()` into `SignOutButton.tsx` and `clearOfflineVault(vaultId)` into companion `Lock` / `401` handler.
- **Pass 3 Verification Checklist:**
  - Save a Vault (with PDF + image tickets) and a Plan offline, toggle Chrome DevTools Offline / iPhone Airplane Mode, reload, and verify bookings, PNR copy, `Show to Driver`, `Show Ticket / QR` blobs, and Plan Day Sheet all render with zero network requests.
  - Sign out as owner (or click `Lock` as companion) and verify IndexedDB `vaults` and `vault_blobs` are completely empty.
  - Update `docs/PRODUCT_PAPER.md` once Pass 1-3 are verified on `dev` before the `dev` -> `main` release PR.


---

## Pass 4 Implementation Status (Completed on `dev`)
- **Full-Email Drop Box (Resend Inbound, `$0` AI Cost):**
  - Migration `023_hiplah_vault_inbound_email.sql` applied on staging `hiplah-dev` (backfills/defaults `trip_vaults.inbound_email_token` + `inbound_email_enabled`, adds `source`, `needs_review`, `source_email_message_id`, `source_email_from`, `source_email_subject`, `source_email_received_at`, `email_text_body`, and `email_html_snapshot` to `vault_bookings` with partial unique idempotency index, and refreshes `get_vault_companion_data()` without leaking `inbound_email_token` or `source_email_from`).
  - `POST /api/webhooks/resend/inbound`: Verifies Resend/Svix HMAC-SHA256 signatures with 5-minute replay protection (`RESEND_WEBHOOK_SECRET`), fetches full body and attachments via Resend Receiving API (`RESEND_API_KEY`), sanitizes HTML (`src/lib/vaultEmailSanitizer.ts`), validates attachment magic bytes against the `10 MB` per-file / `5` per-booking / `500 MB` unified account quota, uploads accepted PDFs/images (including inline `cid:` QR images) to private Vault R2 (`R2_VAULT_BUCKET_NAME`), and creates a `visibility = 'personal'`, `needs_review = true` draft booking.
  - Owner UI (`VaultWorkspace.tsx`, `PATCH /api/vault/[id]/inbound`, `VaultBookingCard.tsx`, `VaultBookingDrawer.tsx`, `VaultEmailViewerModal.tsx`) + Offline Packs (`/offline?trip=...`) support copying/pausing/resetting the forwarding address (`NEXT_PUBLIC_VAULT_INBOUND_DOMAIN`), viewing the original email inside a strictly sandboxed `<iframe sandbox="" referrerPolicy="no-referrer" />` with Plain Text toggle, and 1-tap `Copy text for AI`.
