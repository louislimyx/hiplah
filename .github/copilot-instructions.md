# hiplah — Repository & Engineering Instructions

## Project Overview
hiplah is a widescreen-first, ad-free photo diary and album PWA designed for curated life "chapters" (trips, milestones, weekend highlights). It combines the visual polish of a digital coffee-table book with frictionless link sharing and uncompressed HD downloads.

## Tech Stack
- **Framework:** Next.js (App Router) with TypeScript (`src/` directory)
- **Styling:** Tailwind CSS
- **Phase 1 Backend:** Supabase (PostgreSQL + Auth + RLS).
- **Media Pipeline:** Cloudflare R2 direct uploads and a 3-tier original/display/thumb WebP pipeline powered by sharp.
- **Future Backend (DO NOT implement until explicitly requested):** Resend, Stripe.

## Current Phase Guardrails (Phase 1 — Supabase Auth + Postgres)
- **Supabase Auth and Postgres are wired:** Use Supabase for creator accounts, chapters, photos, and interactions.
- **Keep the live demo:** Preserve typed local mock data (`src/data/mockChapter.ts`) and local images in `public/sample-photos/` for the `/` demo.
- **Step 2 is active:** Use pre-signed direct-to-R2 uploads, sharp for display/thumb WebP derivatives, and strip GPS/metadata from derivative files.
- **Still deferred:** Do NOT add Stripe billing, paywalls, or premium download limits until instructed.
- **Keep components modular:** Separate viewer stage, filmstrip scrubber, guest notes sidebar/drawer, and cinema lightbox so mock and Supabase-backed chapter data use the same viewer contract.

## Visual Identity & Design System
The UI must stay monochromatic and gallery-first so the photography carries all the color.
- **Primary Dark Canvas:** Matte Charcoal `#121212` (default viewing mode)
- **Light Surface / Paper Accent:** Warm Gallery Paper `#F7F6F2`
- **Restrained Accent:** Warm Sand/Champagne (`#E8DFC8` or `#D6C7A9`) for primary CTAs and the `HD` badge.
- **Typography:**
  - Editorial Serif (e.g., `Instrument Serif` or `Playfair Display` via `next/font/google`) for the `hiplah` wordmark and chapter titles.
  - Clean Geometric Sans-Serif (e.g., `Inter` or `Plus Jakarta Sans`) for UI controls, EXIF metadata, and guest notes.
- **Logo Mark:** Minimalist "open spread" SVG icon (two side-by-side 3:2 outlined frames).

## Core UX & Responsive Rules
1. **Landscape-First, Portrait-Friendly:**
   - Optimize the main stage for 16:9, 3:2, and 21:9 photos.
   - **Never crop portrait or square photos.** Render them inside the widescreen stage with subtle darkened/blurred letterboxing (or optional side-by-side diptych pairing) to preserve horizontal rhythm.
2. **Desktop / Tablet Layout (`md:` and up):**
   - Full-width widescreen photo stage, horizontal filmstrip scrubber underneath, subtle EXIF + `HD` badge in the bottom-right corner of the frame, and a quiet right-hand sidebar for guest margin notes, emoji reactions, and a download button.
   - Full keyboard navigation: `ArrowLeft` (prev), `ArrowRight` (next), `Escape` (exit cinema/lightbox), `f` (toggle fullscreen/cinema).
3. **Mobile Portrait Mode (Browse & Interact):**
   - Dark vertical layout: widescreen photo framed in the upper third, swipeable thumbnail strip below, prominent `Download HD` button, and a collapsible guest notes drawer.
4. **Mobile Landscape / Cinema Mode (Rotate-to-Cinema):**
   - Rotating the phone to landscape—or tapping the photo once—strips away all chrome so the photo fills the screen edge-to-edge with swipe navigation and tap-to-exit.

## Coding Standards
- Prefer functional React components and strict TypeScript interfaces.
- Keep `aspect_ratio`, `exif` (camera, lens, aperture, ISO), `caption`, and `interactions` shaped to match our future Postgres schema (`chapters`, `photos`, `interactions`).
- Use accessible semantic HTML and clean ARIA labels on icon buttons.
- Do not install heavy UI component libraries (no MUI, Chakra, or Ant Design). Use Tailwind CSS + `lucide-react` for minimal icons.
