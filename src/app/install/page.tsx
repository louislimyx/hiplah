import type { Metadata } from "next";
import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import PublicFooter from "@/components/PublicFooter";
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
          <BrandMark />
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

      <PublicFooter />
    </div>
  );
}
