import type { Metadata } from "next";
import Link from "next/link";
import PublicHeader from "@/components/PublicHeader";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_FILE_SIZE_BYTES,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_SUBCHAPTERS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";

export const metadata: Metadata = {
  title: "About",
  description:
    "A quieter home for ad-free photo chapters, itineraries, private booking vaults, multi-currency expense tracking, and offline trip packs.",
};

export default function AboutPage() {
  return (
    <div className="terms-page landing-page">
      <PublicHeader showBeta />

      <main className="terms-main">
        <div className="terms-heading">
          <p className="chapter-kicker">About</p>
          <h1>About hiplah</h1>
          <p>A quieter home for the moments worth keeping</p>
        </div>

        <div className="terms-intro">
          hiplah brings together ad-free, widescreen-first photo chapters,
          continuous Book Mode monographs, multi-day itineraries, private
          booking vaults, multi-currency expense tracking, and offline trip
          packs for trips, celebrations, and milestones. No app-store clutter,
          no guest accounts, and no crushed chat-app compression.
        </div>

        <div className="terms-list about-list">
          <section>
            <h2>Why we built it</h2>
            <p>
              Most photos either end up buried in chat threads that strip away
              quality or in cluttered cloud folders. Meanwhile, the logistics
              behind those moments end up scattered across spreadsheets, group
              chats, PDF attachments, and currency apps that fail the moment you
              lose signal.
            </p>
            <p>
              hiplah brings the entire arc together into one calm, ad-free place
              without forcing sign-ups on friends and family.{" "}
              <strong>hiplah Chapters</strong> stays at the heart of the
              experience: full-resolution widescreen galleries, mobile
              Rotate-to-Cinema, continuous vertical Book Mode, optional HD or
              ZIP downloads, and zero-login guest reactions and margin notes.
            </p>
            <p>
              Around Chapters, three optional companion tools handle the rest of
              the journey cleanly: <strong>hiplah Plan</strong> maps out days,
              stays, and transport; <strong>hiplah Vault</strong> keeps private
              confirmations, PNR codes, local-language taxi cards, and original
              ticket PDFs one tap away (with zero email OAuth and complete
              isolation from public Chapters); and{" "}
              <strong>hiplah Finance</strong> provides a multi-currency Expense
              Tracker with live FX rates, group splits, and simplified
              settlements.
            </p>
            <p>
              Before boarding, <strong>Offline Packs</strong> lets you download
              a linked trip&apos;s Plan, Vault tickets, Expense Tracker, and FX
              converter directly to your phone so everything opens reliably in
              airplane mode.
            </p>
          </section>

          <section>
            <h2>Explore Live Samples</h2>
            <p>
              Try every part of the suite right away with no account required:
            </p>
            <div className="about-sample-pills">
              <Link href="/demo">All Products &amp; Samples</Link>
              <Link href="/demo/chapter">Sample Chapter (Gallery)</Link>
              <Link href="/demo/chapter?view=book">Sample Book Mode</Link>
              <Link href="/demo/plan">Sample Plan</Link>
              <Link href="/demo/finance">Sample Expense Tracker</Link>
              <Link href="/demo/vault">Sample Vault</Link>
            </div>
          </section>

          <section>
            <h2>Supported Formats &amp; Specs</h2>
            <dl className="about-specs">
              <div>
                <dt>Supported Uploads</dt>
                <dd>
                  Chapters: JPEG (.jpg, .jpeg), PNG (.png), WebP (.webp), and
                  iPhone HEIC / HEIF (.heic, .heif), converted in-browser before
                  upload. Vault attachments: PDF, JPEG, PNG, WebP, and HEIC up
                  to 10 MB per file.
                </dd>
              </div>
              <div>
                <dt>File Size Limit</dt>
                <dd>Up to {formatBytes(MAX_FILE_SIZE_BYTES)} per photo.</dd>
              </div>
              <div>
                <dt>Quality &amp; Optimization</dt>
                <dd>
                  Three-tier processing creates fast thumbnails, crisp
                  widescreen display views, and full HD originals available for
                  single-photo download or one-click bulk ZIP download.
                  Subchapter photos are organized into matching ZIP folders, and
                  chapter owners can control who sees download buttons.
                </dd>
              </div>
              <div>
                <dt>Privacy &amp; Security</dt>
                <dd>
                  Thumbnails and widescreen display views have embedded file
                  metadata stripped during WebP processing, while original HD
                  files kept for download retain their original camera metadata
                  (except HEIC / HEIF files converted before upload). Vault
                  bookings and PDFs live in private storage, default to Personal
                  (owner-only), and are never exposed on public Chapter links.
                </dd>
              </div>
              <div>
                <dt>Current Beta Quotas</dt>
                <dd>
                  Up to {MAX_CHAPTERS_PER_USER} top-level chapters,{" "}
                  {MAX_SUBCHAPTERS_PER_CHAPTER} subchapters per chapter,{" "}
                  {MAX_PHOTOS_PER_CHAPTER} photos per chapter or subchapter,
                  files up to {formatBytes(MAX_FILE_SIZE_BYTES)}, and{" "}
                  {formatBytes(MAX_STORAGE_BYTES_PER_USER)} unified storage per
                  creator during Friends Beta (shared across Chapters and Vault
                  attachments).
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <nav className="about-footer-links" aria-label="About page links">
          <Link href="/demo">Explore Samples</Link>
          <Link href="/login">Get Started</Link>
          <Link href="/install">Install on Mobile</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
        </nav>
      </main>
      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-brand-wrap">
            <span className="landing-footer-brand">hiplah</span>
            <span>Plan the moments. Keep the memories.</span>
          </div>
          <nav aria-label="Footer">
            <Link href="/">Home</Link>
            <Link href="/demo">Samples</Link>
            <Link href="/install">Install</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
