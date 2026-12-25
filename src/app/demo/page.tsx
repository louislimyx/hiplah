import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import PublicFooter from "@/components/PublicFooter";
import PublicHeader from "@/components/PublicHeader";

export const metadata: Metadata = {
  title: "Samples · hiplah",
  description:
    "Explore every hiplah product and view interactive zero-login samples of Chapters, Book Mode, Plan, Expense Tracker, and Vault.",
};

const PRODUCT_SAMPLES = [
  {
    num: "01",
    title: "hiplah Chapters",
    beta: false,
    description:
      "Widescreen HD photo archives and continuous vertical Book Mode monographs. Share with one link, let guests leave reactions and margin notes without creating an account, and offer optional HD or ZIP downloads.",
    actions: [
      { label: "View Gallery", href: "/demo/chapter", primary: true },
      { label: "View Book Mode", href: "/demo/chapter?view=book", primary: false },
    ],
  },
  {
    num: "02",
    title: "hiplah Plan",
    beta: false,
    description:
      "Multi-day itinerary builder with Day Switcher, Stay and Transport cards, Bring Your Own AI JSON import at $0 AI cost, and PIN-protected companion viewing that links straight to your photo Chapter.",
    actions: [{ label: "View Plan Sample", href: "/demo/plan", primary: true }],
  },
  {
    num: "03",
    title: "hiplah Finance",
    beta: true,
    description:
      "Multi-currency Expense Tracker with a sticky Quick Currency Converter, daily FX rates, Bring Your Own AI bank or receipt screenshot import, flexible group splits, and simplified balance settlements.",
    actions: [
      { label: "View Finance Sample", href: "/demo/finance", primary: true },
    ],
  },
  {
    num: "04",
    title: "hiplah Vault",
    beta: true,
    description:
      "Private At-the-Counter booking cards with zero inbox OAuth. Copy PNR codes in one tap, open Show to Driver local-language taxi cards, view PDF and QR tickets in-app, split Personal vs Shared bookings for companions, and stay completely isolated from public Chapters.",
    actions: [
      { label: "View Vault Sample", href: "/demo/vault", primary: true },
    ],
  },
];

export default async function DemoSamplesHubPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  if (view === "book") {
    redirect("/demo/chapter?view=book");
  }

  return (
    <div className="landing-page min-h-screen flex flex-col">
      <PublicHeader showBeta />

      <main className="landing-shell samples-hub-shell flex-1">
        <header className="samples-hub-header">
          <p className="chapter-kicker">PRODUCTS &amp; LIVE SAMPLES</p>
          <h1>Explore hiplah</h1>
          <p>
            View every tool live with zero sign-in required. Each sample uses
            curated demo data so you can explore freely before creating an
            account.
          </p>
        </header>

        <section
          className="samples-hub-grid"
          aria-label="hiplah products and interactive samples"
        >
          {PRODUCT_SAMPLES.map((product) => (
            <article key={product.num} className="samples-hub-card">
              <span className="samples-hub-num">{product.num}</span>
              <h2>
                {product.title}
                {product.beta && (
                  <span className="public-beta-badge">Beta</span>
                )}
              </h2>
              <p>{product.description}</p>
              <div className="samples-hub-actions">
                {product.actions.map((action) => (
                  <Link
                    key={action.href}
                    href={action.href}
                    className={
                      action.primary
                        ? "samples-hub-btn-primary"
                        : "samples-hub-btn-secondary"
                    }
                  >
                    {action.label} <span aria-hidden="true">↗</span>
                  </Link>
                ))}
              </div>
            </article>
          ))}
        </section>

        <section
          className="samples-offline-strip"
          aria-label="Offline Packs and principles"
        >
          <div className="samples-offline-copy">
            <p className="chapter-kicker">OFFLINE PACKS · /OFFLINE</p>
            <h2>Ready for airplane mode before you board</h2>
            <p>
              Download a trip&apos;s Plan, Vault PDFs and tickets, Expense
              Tracker, and FX converter straight to your phone with a
              bookmarkable offline link. Log expenses without signal and sync
              automatically once you land.
            </p>
            <p className="samples-principles-line">
              Private by default · Bring Your Own AI · Zero-login sharing
            </p>
          </div>
          <div className="samples-offline-cta">
            <Link className="landing-primary" href="/login">
              Get Started Free
            </Link>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
