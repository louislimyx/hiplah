# Product Paper: hiplah

## 1. Executive Summary & Core Thesis

* **The Problem:** Photo sharing is split between two broken extremes. Social platforms (Instagram, TikTok) optimize for vertical mobile scrolling, heavy compression, and algorithmic feeds—destroying image quality and sidelining landscape photography. Cloud storage tools (Google Photos, iCloud, Dropbox) preserve resolution but feel like uncurated utility folders with clunky cross-platform sharing.
* **The Solution:** **hiplah** is a widescreen-first, ad-free photo diary and album platform designed for curated life "chapters" (trips, milestones, weekend highlights). It pairs the visual polish of a digital coffee-table book with frictionless link sharing and uncompressed HD downloads.
* **Core Strategy:** Single-player utility first, multiplayer social second. Users must get immediate value from organizing and viewing their own high-resolution chapters—even if none of their friends have created an account yet. At launch, hiplah operates 100% free to validate habit formation and organic sharing before introducing paid archival tiers.

---

## 2. Brand Identity & Pre-Launch Setup

* **Name:** `hiplah` — relaxed, memorable, and distinct from sterile portfolio tools.
* **Visual Identity:** Monochromatic, gallery-first aesthetic so the user's photography carries all the color.
  * **Palette:** Matte charcoal (`#121212`), warm gallery paper (`#F7F6F2`), and one restrained accent color for primary CTAs and the HD badge.
  * **Typography:** Editorial serif for the wordmark and chapter titles; clean geometric sans-serif for UI controls and metadata.
  * **Logo Direction:** Minimalist "open spread" icon (two side-by-side 3:2 frames) signaling both widescreen framing and a physical photo book.
* **Working Taglines:**
  * *Your highlights, in widescreen.*
  * *Curate the trip. Share the link. Keep the HD.*
  * *Life isn't vertical.*
* **Pre-MVP Domain & Comms Checklist:**
  * **Social Handles:** Claim `@hiplah` across Instagram, TikTok, X, and YouTube immediately ($0).
  * **Domain:** Register one primary domain (`hiplah.com` or `hiplah.app` via Cloudflare Registrar or Porkbun). Skip defensive TLD hoarding until traction is proven.
  * **Zero-Cost Custom Email:** Create one dedicated project Gmail (e.g., `hiplah.hq@gmail.com`) for all infrastructure signups, then use Cloudflare Email Routing (free) to forward `hello@hiplah.com` and `support@hiplah.com` into Gmail with SMTP "Send mail as" configured.

---

## 3. Target Audience & Core Use Cases

* **Primary Segment — Visual Travelers & Experience Curators:** People who shoot intentional landscape photos on phones, mirrorless cameras, or drones and want one clean link to send to travel companions instead of dumping hundreds of files into WhatsApp or Google Drive.
* **Secondary Segment — Close-Circle Documentarians:** Friend groups, couples, and hobbyist photographers looking for a calm, chronological, algorithm-free space to archive life chapters.
* **Core Jobs-to-be-Done (JTBD):**
  * **Curate:** Turn 400 raw trip photos into a 24–36 photo widescreen chapter with dates and short notes.
  * **Present:** Relive albums cleanly on laptops, tablets, TVs, and phones without UI clutter.
  * **Distribute in HD:** Let friends browse instantly in crisp 2K web resolution and pull down uncompressed originals on demand.

---

## 4. Product Experience & UX Architecture

### Landscape-First, Portrait-Friendly
hiplah is built around widescreen aspect ratios (16:9, 3:2, 21:9), but must allow portrait and square photos so users aren't blocked from adding vertical shots of friends or architecture.
* **How portrait photos are handled:** Inside the widescreen stage, portrait shots render gracefully via subtle darkened/blurred letterboxing or automatic side-by-side diptych pairing, preserving horizontal rhythm without cropping the photo.

### Multi-Device Viewing Modes (Web-First PWA)
Launching as a responsive Progressive Web App (PWA) allows friends to view shared links instantly in any browser with zero app-store friction (and avoids 15–30% App Store subscription fees later).
* **Desktop / Tablet View:** Full-width widescreen viewport, horizontal filmstrip scrubber at the bottom, subtle EXIF/HD badge in the corner, and a quiet right-hand sidebar for guest margin notes and emoji reactions. Full keyboard navigation (`←`, `→`, `Esc`).
* **Mobile Portrait Mode (Browse & Interact):** Clean dark vertical layout with the widescreen photo framed in the upper third, a swipeable thumbnail strip, a prominent **Download HD** button, and a collapsible guest notes drawer.
* **Mobile Landscape Mode (Rotate-to-Cinema):** Rotating the phone—or tapping the image once—strips away all chrome so the photo fills the screen edge-to-edge with pinch-to-zoom and swipe navigation.

> *[Image Placeholder: Mobile Portrait Mode & Mobile Landscape Rotate-to-Cinema Mockup]*
>
> *[Image Placeholder: Desktop Widescreen Viewer Mockup]*

### Feature Scope: MVP vs. V2

| Area | MVP (Launch Scope — Free) | V2 / Post-Validation Scope |
| :--- | :--- | :--- |
| **Viewing UX** | Responsive PWA (Desktop widescreen + Mobile Portrait & Rotate-to-Cinema); lightbox & keyboard shortcuts | Ambient TV slideshow mode, AirPlay/Chromecast, custom diptych spread layouts |
| **Media & Uploads** | Drag-and-drop batch upload; 3-tier WebP/HD pipeline; optional EXIF display (camera, lens, ISO) | RAW archival support, short 4K landscape clips, Lightroom/Apple Photos export plugins |
| **Chapters & Diary** | Chronological profile timeline; chapter cover, title, date, intro text, per-photo captions | Collaborative group chapters (friends uploading to one trip), interactive map view |
| **Social Layer** | Magic share links (Private, Link-Only, Password); zero-login guest viewing; reactions & margin notes | Chronological close-friends feed (no algorithm), physical hardcover photo book printing |
| **HD Downloads** | Single-photo HD downloads via signed URLs (within free beta limits) | One-click full-album HD ZIP downloads, Stripe billing, automated HD expiry lifecycle |

---

## 5. Monetization Strategy: Free-First, Archival-Second

### Phase 1 Policy: Free at Launch
Do not build Stripe billing or paywalls before MVP validation. Launching 100% free removes all friction so you can test the two things that actually matter early on:
1. Do creators actually curate and publish chapters?
2. Do friends open the Magic Links, react, and download HD photos?

* **Launch Guardrail:** Even while free, enforce quiet technical caps (e.g., max 25 MB per photo, soft cap of 50 HD originals per beta user) so a single user cannot accidentally run up your storage bill.

### Sample Pricing Plan to Consider (Post-Validation)
Once organic sharing is proven, separate social viewing (very cheap, kept free forever) from long-term HD archival & batch downloads (paid).

| Tier | Sample Price | Included Features | Strategic Role |
| :--- | :--- | :--- | :--- |
| **Free** | $0 | Unlimited 2K display-resolution (`display.webp`) uploads; 25–30 HD Original uploads (lifetime starter cap); single-photo HD downloads | Keeps the diary habit and friend-sharing loop completely frictionless |
| **hiplah Pro** | $5/mo or $48/yr | 150 GB HD archival storage (~15,000+ high-res photos); one-click Full-Album HD ZIP downloads for owner & guests; password-protected albums; custom link slugs | Primary recurring revenue engine (~80%+ gross margin on zero-egress storage) |
| **Trip Pass (Optional V2)** | $4 one-time / album | Unlocks unlimited HD uploads & batch ZIP downloads for a shared group chapter for a 90-day exchange window | Monetizes casual group travelers who won't commit to a monthly subscription |

### The Storage Lifespan Rule (Preventing Storage Debt)
Never pair a free tier or a one-time Trip Pass with forever HD storage. Decouple the permanent diary from the heavy original files:
* **Trip Pass Lifecycle:** Days 1–90 allow full HD uploads and downloads. Automated reminders go out on Days 75 and 87. On Day 91, a background job deletes the 10 MB original files, leaving the 2K `display.webp` files (~0.5 MB each). The curated diary, captions, and friend notes stay online permanently for ~$0.01/year per 100-photo album, preserving ~95%+ gross margin on a $4 pass.
* **Churned Pro Users:** Never delete a user's chapters when they cancel. Freeze new HD uploads, provide a 60–90 day grace period with a one-click full HD archive export, and then purge only the original bucket objects while keeping the 2K widescreen diary intact.

---

## 6. Technical Architecture & Media Pipeline

### Lean Serverless Stack
* **Frontend:** Next.js (App Router) + Tailwind CSS hosted on Vercel.
* **Database & Auth:** Supabase (PostgreSQL, Magic Link / Google Auth, Row-Level Security policies for private/link-only chapters).
* **Object Storage & CDN:** Cloudflare R2 — mandatory because of $0 egress fees. On AWS S3 ($0.09/GB egress), a single viral 400 MB trip album downloaded by 20 friends costs ~$0.72 in bandwidth; on R2, it costs $0.
* **Image Processing Worker:** Lightweight container (Railway / Fly.io) or serverless worker running `sharp` / `libvips`.
* **Transactional Email:** Resend (magic login links, guest notifications, future expiry alerts).

### 3-Tier Image Pipeline
1. **Direct-to-R2 Upload:** Browser requests a pre-signed URL from the API and uploads the original file straight to R2 (prevents server timeouts and memory spikes).
2. **Async Transcoding:** Worker generates three assets per photo:
   * `thumb.webp` (400px wide, ~40 KB) — filmstrips and chapter grids.
   * `display.webp` (2560px wide, ~400–700 KB) — sharp 4K screen viewing at ~10% of original file size.
   * `original` — untouched HD master stored in a private bucket, served exclusively via short-lived (5-minute) signed URLs on download.
3. **Privacy-First Metadata:** Extract camera/lens/date EXIF into Postgres for optional display, and automatically strip GPS coordinates from `thumb` and `display` files (with an optional creator toggle for original downloads).

### Core Data Model
* `users` (`id`, `handle`, `plan_tier`, `hd_storage_used_bytes`, `hd_quota_limit`)
* `chapters` (`id`, `owner_id`, `title`, `subtitle`, `cover_photo_id`, `event_date`, `visibility`, `share_token`, `password_hash`, `hd_expires_at`)
* `photos` (`id`, `chapter_id`, `uploader_id`, `aspect_ratio`, `original_key`, `display_key`, `thumb_key`, `file_size_bytes`, `hd_status`, `caption`, `sort_order`, `exif_json`)
* `interactions` (`id`, `chapter_id`, `photo_id`, `user_id`, `guest_name`, `type`, `body`, `created_at`)

---

## 7. Stage-by-Stage Infrastructure & Operating Costs

*All figures are estimated in USD based on current 2026 serverless pricing.*

### Stage 0: Build & Friends Beta (0–50 Users | Free Launch)

| Component | Service | Est. Cost | Notes |
| :--- | :--- | :--- | :--- |
| **Domain & Email** | Cloudflare Registrar + Email Routing | ~$10–$12 / yr | Wholesale `.com` + free custom email forwarding |
| **Web Hosting** | Vercel (Hobby) | $0 / mo | Free for non-commercial prototyping & beta |
| **Database & Auth** | Supabase (Free) | $0 / mo | 500 MB DB, 50K MAU (auto-pauses after 7 days idle) |
| **Photo Storage** | Cloudflare R2 (Free Tier) | $0 / mo | 10 GB storage, 1M writes, 10M reads, $0 egress |
| **Email** | Resend (Free) | $0 / mo | Covers beta auth and notifications |
| **Stage 0 Total** | | **~$1 / month** | Effectively just the domain renewal |

### Stage 1: Public Launch & First Monetization (50–1,000 Users | ~100 GB Stored)

| Component | Service | Est. Cost | Notes |
| :--- | :--- | :--- | :--- |
| **Web Hosting** | Vercel (Pro) | $20 / mo | Required for commercial use; includes $20 usage credit & 1 TB CDN |
| **Database & Auth** | Supabase (Pro) | $25 / mo | No auto-pausing, daily backups, 8 GB DB, 100K MAU, $10 compute credit |
| **Photo Storage** | Cloudflare R2 (~100 GB) | ~$1.50–$5 / mo | $0.015/GB after 10 GB free; $0 egress |
| **Image Worker** | Railway / Cloudflare Workers | $0–$5 / mo | Runs `sharp` transcoding |
| **Payments** | Stripe | ~2.9% + $0.30 | Variable fee only when monetization turns on |
| **Stage 1 Total** | | **~$47–$55 / month** | Covered by ~11–13 Pro subscribers |

### Stage 2: Early Traction (1,000–5,000 Users | ~1 TB Stored)

| Component | Service | Est. Cost | Notes |
| :--- | :--- | :--- | :--- |
| **Web Hosting** | Vercel (Pro) | $20–$35 / mo | Base plan plus minor function/edge overages |
| **Database & Auth** | Supabase (Pro + Small Compute) | $30–$40 / mo | $25 base + $5 net upgrade to Small compute (2 GB RAM) |
| **Photo Storage** | Cloudflare R2 (1 TB) | ~$15–$25 / mo | ~$14.85 storage + Class A/B operations |
| **Worker, Email & Safety** | Railway + Resend Pro + Moderation | $30–$60 / mo | Dedicated ZIP/resize container, higher email volume, image moderation |
| **Stage 2 Total** | | **~$95–$160 / month** | |

### Stage 3: Scaling (10,000–25,000 Users | 5–10 TB Stored)

| Component | Service | Est. Cost | Notes |
| :--- | :--- | :--- | :--- |
| **Web Hosting** | Vercel (Pro) | $50–$120 / mo | Scales with active traffic and serverless compute |
| **Database & Auth** | Supabase (Pro + Medium Compute) | $75–$120 / mo | $25 base + $50 net Medium compute + extra DB disk |
| **Photo Storage** | Cloudflare R2 (5–10 TB) | $75–$170 / mo | Linear ~$15/TB storage; $0 egress keeps margins intact |
| **Worker, Email & Safety** | Containers + Resend + Moderation | $60–$100 / mo | Higher-throughput streaming ZIPs & automated CSAM/safety checks |
| **Stage 3 Total** | | **~$260–$510 / month** | |

* **Additional Non-Infra Costs to Remember:** AI dev tool subscriptions ($20–$40/mo), eventual business entity registration when enabling Stripe, and a one-off security audit before public launch.

---

## 8. Execution Strategy: Solo Builder + AI Coding Path

Coming from a data analytics background gives you a strong foundation in SQL, relational schemas, scripting, and debugging pipelines. With modern AI coding agents (Claude Code, Cursor), you can build hiplah solo all the way through MVP and your first 500–2,000 users without hiring a full-time engineer.

### Learning Curve Breakdown
* **Low Difficulty:** Supabase PostgreSQL schema & Row-Level Security (standard SQL policies) and Vercel GitHub deployments.
* **Medium Difficulty:** Next.js + Tailwind frontend state and responsive CSS layouts (AI handles ~80% of boilerplate; your job is steering and testing UX).
* **Medium–High Difficulty:** Direct-to-R2 pre-signed uploads, `sharp` async transcoding, HEIC/large-file edge cases, and memory-safe batch ZIP streaming.

### The 3-Step Talent Escalation Ladder
1. **Solo + AI Agents (MVP & Friends Beta):** Act as Product Manager + Architect; treat the AI agent as a fast junior developer. Keep commits small and require automated tests on auth and upload flows.
2. **Targeted Security Audit (Before Public Launch / Stripe):** Hire a freelance senior engineer for 5–10 hours ($500–$1,500 one-off) strictly to audit Supabase RLS policies, R2 signed URLs, EXIF GPS stripping, and webhook security—not to build UI features.
3. **Contract or First Engineering Hire (Post-Traction, ~$5K+ MRR):** Bring in dedicated engineering only when media pipeline scaling, native TV/mobile apps, or reliability work crowds out product and growth.

---

## 9. Growth Loop, Key Metrics & Risk Guardrails

### The Cold-Start Viral Loop
1. One creator uploads 25 landscape shots from a group trip and drops the hiplah Magic Link into WhatsApp or Telegram.
2. Friends open it immediately in their browser (no forced login), rotate their phone to cinema mode, and leave a reaction or note.
3. When they click **Download HD** or **"Start your own diary"**, they convert into new creators.

### Core Metrics to Track
* **Activation:** % of signups who publish 1 chapter (5+ photos) and copy/share the link within 7 days (target: >30%).
* **Viral Conversion:** % of Magic Link guests who create an account (target: >5–8%).
* **Episodic Retention:** Quarterly Active Creators returning to publish a 2nd and 3rd chapter (monthly retention understates travel/milestone apps).

### Mandatory Guardrails Before Public Launch
* **Content Safety & CSAM:** Integrate automated hash-matching/moderation (e.g., Cloudflare CSAM scanning or Sightengine) and a clear abuse/DMCA takedown flow before opening public signups.
* **Hotlink & Storage Abuse Prevention:** Serve original files strictly via 5-minute signed URLs and enforce per-file size caps.

---

## 10. 16-Week Execution Roadmap

* **Phase 0 — Brand & Local Viewer Proof (Weeks 1–2):**
  * Claim `@hiplah` handles, buy `hiplah.com` / `hiplah.app`, set up free Cloudflare Email Routing.
  * Build a local Next.js + Tailwind widescreen viewer using 10 of your own landscape photos (desktop + mobile rotate-to-cinema). Iterate until it feels noticeably better than Instagram and Google Photos.
* **Phase 1 — Single-Player Core MVP (Weeks 3–6):**
  * Wire up Supabase Auth, Postgres tables (`users`, `chapters`, `photos`), and direct-to-R2 pre-signed uploads with the 3-tier `sharp` image pipeline (`thumb`, `display`, `original` + GPS stripping).
  * Ship the Chapter Builder (drag-and-drop upload, reorder, captions, cover selection).
* **Phase 2 — Social Sharing & Friends Beta (Weeks 7–10):**
  * Build Magic Share Links (Private, Link-Only, Password), zero-login guest viewing, emoji reactions, margin notes, and signed-URL single-photo HD downloads.
  * Dogfood on your own trips and drop links into friend group chats to observe real mobile/desktop behavior.
* **Phase 3 — Hardening & Public Free Launch (Weeks 11–14):**
  * Run the targeted freelance security audit (RLS, signed URLs, EXIF stripping) and enable automated content moderation.
  * Launch free public beta to travel photography, mirrorless camera, and drone communities.
* **Phase 4 — Monetization & Group Utility (Weeks 15–16+):**
  * Once activation and guest-to-signup loops are validated, layer in Stripe (hiplah Pro), streaming full-album HD ZIP downloads, collaborative group chapters, and the 90-day Trip Pass lifecycle.

### Your Immediate Week 1 Action List
- [ ] Create `hiplah.hq@gmail.com` and claim `@hiplah` on Instagram, TikTok, and X.
- [ ] Register `hiplah.com` (or `hiplah.app`) on Cloudflare Registrar and configure Email Routing for `hello@hiplah.com`.
- [ ] Initialize a Next.js + Tailwind repo and build the static widescreen + mobile cinema viewer with 10 real photos before touching backend infrastructure.