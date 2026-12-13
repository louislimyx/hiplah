import type { Metadata } from "next";
import Link from "next/link";
import InstallGuide from "./InstallGuide";

export const metadata: Metadata = {
  title: "Install hiplah",
  description: "Install hiplah on your iPhone or Android phone from the mobile browser.",
};

export default function InstallPage() {
  return (
    <div className="install-page">
      <header className="install-header">
        <Link className="auth-brand" href="/" aria-label="hiplah home">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <Link className="install-back-link" href="/">Back to Home</Link>
      </header>

      <main className="install-main">
        <section className="install-intro">
          <p className="chapter-kicker">Made for your phone</p>
          <h1>Install hiplah on your phone</h1>
          <p>
            Add hiplah directly from your mobile browser. There is no app store
            download. It opens full-screen, stays fast, and remains ad-free.
          </p>
        </section>

        <aside className="install-callout">
          <strong>Open in your phone&apos;s browser first</strong>
          <p>
            If hiplah opened inside WhatsApp, Telegram, or Instagram, open this
            page in Safari on iPhone or Chrome on Android to see the install
            option.
          </p>
        </aside>

        <InstallGuide />
      </main>

      <footer className="landing-footer install-footer">
        <div>
          <span className="landing-footer-brand">hiplah</span>
          <span>Ad-free photo chapters and group tools for trips and special moments.</span>
        </div>
        <nav aria-label="Install page footer">
          <Link href="/about">About</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
        </nav>
      </footer>
    </div>
  );
}
