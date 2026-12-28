import type { Metadata } from "next";
import Link from "next/link";
import PublicFooter from "@/components/PublicFooter";
import PublicHeader from "@/components/PublicHeader";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_FILE_SIZE_BYTES,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_SUBCHAPTERS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  MAX_VIDEO_FILE_SIZE_BYTES,
  formatBytes,
} from "@/lib/quotas";

export const metadata: Metadata = {
  title: "About",
  description:
    "A quieter home for ad-free photo and video chapters, itineraries, private booking vaults, multi-currency expense tracking, and offline trip packs.",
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
          hiplah brings together ad-free, widescreen-first photo and video
          chapters, continuous Book Mode monographs, multi-day itineraries,
          private booking vaults, multi-currency expense tracking, and offline
          trip packs for trips, celebrations, and milestones. No app-store
          clutter, no guest accounts, and no crushed chat-app compression.
        </div>

        <div className="terms-list about-list">
          <section>
            <h2>Why we built it</h2>
            <p>
              Most photos and video clips either end up buried in chat threads
              that strip away quality or in cluttered cloud folders. Meanwhile,
              the logistics behind those moments end up scattered across
              spreadsheets, group chats, PDF attachments, and currency apps that
              fail the moment you lose signal.
            </p>
            <p>
              hiplah brings the entire arc together into one calm, ad-free place
              without forcing sign-ups on friends and family.{" "}
              <strong>hiplah Chapters</strong> stays at the heart of the
              experience: full-resolution photos and tap-to-play video clips
              together in widescreen galleries, mobile Rotate-to-Cinema,
              continuous vertical Book Mode (crisp poster thumbnails with
              duration badges and zero noisy autoplay), optional HD or ZIP
              downloads, and zero-login guest reactions and margin notes.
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
              View every part of the suite right away with no account required:
            </p>
            <div className="about-sample-pills">
              <Link href="/demo">All Products</Link>
              <Link href="/demo/chapter">Chapters</Link>
              <Link href="/demo/plan">Plan</Link>
              <Link href="/demo/vault">Vault</Link>
              <Link href="/demo/finance">Finance</Link>
            </div>
          </section>

          <section>
            <h2>Supported Formats &amp; Specs</h2>
            <dl className="about-specs">
              <div>
                <dt>Supported Uploads</dt>
                <dd>
                  Chapters: Photos in JPEG (.jpg, .jpeg), PNG (.png), WebP
                  (.webp), and iPhone HEIC / HEIF (.heic, .heif), converted
                  in-browser before upload; Videos in MP4 (.mp4), MOV (.mov),
                  and WebM (.webm). Vault attachments: PDF, JPEG, PNG, WebP, and
                  HEIC up to 10 MB per file.
                </dd>
              </div>
              <div>
                <dt>File Size Limit</dt>
                <dd>
                  Up to {formatBytes(MAX_FILE_SIZE_BYTES)} per photo and up to{" "}
                  {formatBytes(MAX_VIDEO_FILE_SIZE_BYTES)} per video.
                </dd>
              </div>
              <div>
                <dt>Quality &amp; Optimization</dt>
                <dd>
                  Photos use three-tier processing for fast thumbnails, crisp
                  widescreen display views, and full HD originals available for
                  single-item or bulk ZIP download. Larger videos offer smart
                  on-device compression (1080p or 720p H.264 MP4) before upload
                  to save storage, with the option to keep originals. Subchapter
                  media is organized into matching ZIP folders, and chapter
                  owners control who sees download buttons.
                </dd>
              </div>
              <div>
                <dt>Privacy &amp; Security</dt>
                <dd>
                  Photo thumbnails and widescreen display views have embedded
                  file metadata stripped during WebP processing, while original
                  HD photos and uncompressed original videos retain their device
                  metadata (compressed videos and converted HEIC / HEIF files
                  are re-encoded on your device before upload). Videos follow
                  the exact same Private, Link-only, or On Profile sharing and
                  download permissions as photos. Vault bookings and PDFs live
                  in private storage, default to Personal (owner-only), and are
                  never exposed on public Chapter links.
                </dd>
              </div>
              <div>
                <dt>Current Beta Quotas</dt>
                <dd>
                  Up to {MAX_CHAPTERS_PER_USER} top-level chapters,{" "}
                  {MAX_SUBCHAPTERS_PER_CHAPTER} subchapters per chapter,{" "}
                  {MAX_PHOTOS_PER_CHAPTER} photos or videos per chapter or
                  subchapter, up to {formatBytes(MAX_FILE_SIZE_BYTES)} per photo
                  or {formatBytes(MAX_VIDEO_FILE_SIZE_BYTES)} per video, and{" "}
                  {formatBytes(MAX_STORAGE_BYTES_PER_USER)} unified storage per
                  creator during Friends Beta (shared across Chapter photos,
                  Chapter videos, and Vault attachments).
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
