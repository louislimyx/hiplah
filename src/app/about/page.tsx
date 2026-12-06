import type { Metadata } from "next";
import Link from "next/link";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_FILE_SIZE_BYTES,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_SUBCHAPTERS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";

export const metadata: Metadata = {
  title: "About | hiplah",
  description:
    "An ad-free, widescreen-first digital photo chapter app for sharing high-definition memories via a single magic link.",
};

export default function AboutPage() {
  return (
    <div className="terms-page">
      <header className="terms-header">
        <Link className="auth-brand" href="/" aria-label="hiplah home">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <Link className="terms-back-link" href="/">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m12.75 4.5-5.5 5.5 5.5 5.5M7.75 10h8" />
          </svg>
          Back to hiplah
        </Link>
      </header>

      <main className="terms-main">
        <div className="terms-heading">
          <p className="chapter-kicker">About</p>
          <h1>About hiplah</h1>
          <p>A quieter place for the photos worth keeping</p>
        </div>

        <div className="terms-intro">
          hiplah is an ad-free, widescreen-first digital photo app for sharing
          full-resolution memories through a single magic link. No app
          downloads, no guest accounts, and no crushed chat-app compression.
        </div>

        <div className="terms-list about-list">
          <section>
            <h2>Why we built it</h2>
            <p>
              Most photos either end up buried in chat threads that strip away
              quality or dumped into cluttered cloud folders. hiplah gives your
              photos breathing room, preserving crisp resolution alongside short
              captions and guest margin notes while keeping sharing private by
              default.
            </p>
            <p>
              As your library grows, chapters and subchapters keep everything
              organized so it is easy to browse and find specific moments later.
              Group a trip or event into a chapter, split it into smaller
              subchapters by day or stop, and tag them by location or category.
            </p>
          </section>

          <section>
            <h2>Supported Formats &amp; Specs</h2>
            <dl className="about-specs">
              <div>
                <dt>Supported Uploads</dt>
                <dd>
                  JPEG (.jpg, .jpeg), PNG (.png), WebP (.webp), and iPhone
                  HEIC / HEIF (.heic, .heif). HEIC and HEIF files are
                  automatically converted in-browser before upload.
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
                  Subchapter photos are organized into matching ZIP folders.
                </dd>
              </div>
              <div>
                <dt>Privacy &amp; EXIF</dt>
                <dd>
                  GPS location coordinates are stripped during processing for
                  privacy. Camera details such as camera, lens, aperture,
                  shutter, and ISO are preserved for display.
                </dd>
              </div>
              <div>
                <dt>Current Beta Quotas</dt>
                <dd>
                  Up to {MAX_CHAPTERS_PER_USER} top-level chapters,{" "}
                  {MAX_SUBCHAPTERS_PER_CHAPTER} subchapters per chapter,{" "}
                  {MAX_PHOTOS_PER_CHAPTER} photos per chapter, files up to{" "}
                  {formatBytes(MAX_FILE_SIZE_BYTES)}, and{" "}
                  {formatBytes(MAX_STORAGE_BYTES_PER_USER)} total storage per
                  creator during Friends Beta.
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <nav className="about-footer-links" aria-label="About page links">
          <Link href="/demo">View Sample Chapter</Link>
          <Link href="/login">Start a Chapter</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
        </nav>
      </main>
    </div>
  );
}
