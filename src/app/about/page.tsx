import type { Metadata } from "next";
import Link from "next/link";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_FILE_SIZE_BYTES,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";

export const metadata: Metadata = {
  title: "About — hiplah",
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
          hiplah is an ad-free, widescreen-first digital photo chapter app.
          Creators curate a trip, event, or story into a clean visual chapter and
          share it with a single magic link—no app downloads, no guest accounts,
          and no crushed messaging-app compression.
        </div>

        <ol className="terms-list about-list">
          <li>
            <h2>Why we built it</h2>
            <p>
              Most photo sharing today is either buried in chat threads that
              strip away quality or locked behind cluttered cloud folders.
              hiplah gives your photos breathing room—preserving crisp
              resolution, pairing them with editorial captions and guest margin
              notes, and keeping sharing private by default.
            </p>
          </li>

          <li>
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
                  single or bulk ZIP download.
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
                  Up to {MAX_CHAPTERS_PER_USER} chapters,{" "}
                  {MAX_PHOTOS_PER_CHAPTER} photos per chapter, and{" "}
                  {formatBytes(MAX_STORAGE_BYTES_PER_USER)} total storage per
                  creator during Friends Beta.
                </dd>
              </div>
            </dl>
          </li>
        </ol>

        <nav className="about-footer-links" aria-label="About page links">
          <Link href="/demo">View Sample Chapter</Link>
          <Link href="/login">Start a Chapter</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
        </nav>
      </main>
    </div>
  );
}
