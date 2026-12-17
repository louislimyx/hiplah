import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How hiplah handles account details, photos, plans, companion access, and guest interactions.",
};

export default function PrivacyPage() {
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
          <p className="chapter-kicker">Privacy</p>
          <h1>Privacy Policy</h1>
          <p>Last Updated: December 2026</p>
        </div>

        <div className="terms-intro">
          hiplah collects only the information needed to run your account,
          display your photos and plans, and keep shared chapters usable and
          safe.
        </div>

        <div className="terms-list about-list privacy-list">
          <section>
            <h2>Account &amp; Profile Preferences</h2>
            <p>
              When you sign in with Google through Supabase Auth, hiplah
              receives basic profile information including your name, email
              address, and profile ID to create and authenticate your account.
              Optional profile settings can include a username, display name,
              bio, avatar, and saved favourite countries. hiplah does not
              access Google Drive, Google Photos, contacts, or other Google
              services.
            </p>
          </section>

          <section>
            <h2>Photos &amp; EXIF Metadata</h2>
            <p>
              Uploaded photos are processed and stored securely in Cloudflare
              R2. Thumbnails and widescreen display views have embedded file
              metadata stripped during WebP processing, while original HD files
              kept for download retain their original embedded metadata (except
              HEIC and HEIF files converted in-browser before upload). Camera
              EXIF details, including camera model, lens, aperture, shutter
              speed, ISO, and GPS coordinates when present in the photo, are
              extracted and retained for optional display in chapters. If you
              prefer not to share location coordinates, remove location data on
              your device before uploading or disable chapter downloads.
            </p>
          </section>

          <section>
            <h2>Plans &amp; Companion Access</h2>
            <p>
              Plan titles, dates, stops, addresses, map links, notes, and
              rainy-day backups are private to the owner by default. A plan
              appears on a shared photo chapter only when its owner explicitly
              enables Show on chapter. Private companion links and PINs are
              never exposed on public chapters.
            </p>
            <p>
              Companion access uses a separate share URL protected by a salted,
              hashed PIN. Unlocking sets an HttpOnly session cookie and records
              the companion&apos;s entered display name on stops they add. IP
              addresses are held temporarily in server memory only for PIN rate
              limiting and spam prevention.
            </p>
          </section>

          <section>
            <h2>Guest Interactions</h2>
            <p>
              Guests viewing a shared chapter do not need an account. Margin
              notes store the name and text submitted. Heart reactions use a
              random identifier stored in the browser&apos;s localStorage to
              remember reaction toggles. An HttpOnly guest token cookie lets
              guests edit or delete their own margin notes. IP addresses are
              held temporarily in server memory only for rate limiting and spam
              prevention.
            </p>
          </section>

          <section>
            <h2>Sharing &amp; Visibility</h2>
            <p>
              Private chapters are visible only to you. Link-only chapters can
              be viewed by anyone with the magic link. On Profile chapters can
              be opened by link and also appear on your public creator profile.
              Shared chapter pages include noindex metadata to discourage
              search engine indexing. Chapter download buttons can be limited
              to Everyone or Only me, but anyone with access to a shared page
              may still capture or redistribute displayed content.
            </p>
            <p>
              Profile details are shown publicly only after you set a username,
              and chapters appear there only when you choose On Profile.
            </p>
          </section>

          <section>
            <h2>Third-Party Infrastructure</h2>
            <p>
              hiplah relies on trusted infrastructure providers to operate:
              Google for authentication, Supabase for database and
              authentication services, Cloudflare R2 for photo storage, and
              Vercel for web hosting. hiplah does not sell your data and does
              not run ads.
            </p>
          </section>

          <section>
            <h2>Data Deletion &amp; Contact</h2>
            <p>
              Deleting a photo or chapter removes its database record and
              stored image files from Cloudflare R2. Deleting a plan removes
              its days and stops without deleting linked photo chapters. For
              account deletion or a privacy request under the Singapore
              Personal Data Protection Act, contact{" "}
              <a href="mailto:admin@hiplah.com">admin@hiplah.com</a>.
            </p>
          </section>
        </div>

        <nav className="about-footer-links" aria-label="Privacy page links">
          <Link href="/about">About</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
          <Link href="/">Back to hiplah</Link>
        </nav>
      </main>
    </div>
  );
}
