import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import Header from "@/components/Header";
import { createClient } from "@/lib/supabase/server";
import landingPhoto from "../../public/sample-photos/Landing/Singapore.jpg";

const SUITE_PILLARS = [
  {
    num: "01",
    title: "hiplah Chapters",
    beta: false,
    body: "Widescreen-first HD photo archive with mobile Rotate-to-Cinema, continuous vertical Book Mode (staggered fine-art monograph), zero-login guest reactions and margin notes, and optional Original HD or ZIP downloads.",
  },
  {
    num: "02",
    title: "hiplah Plan",
    beta: false,
    body: "Multi-day itinerary builder with Day Switcher, Stay and Transport logistics, Bring Your Own AI JSON import at $0 AI cost, PIN-protected companion view, and direct day linking to your photo Chapter.",
  },
  {
    num: "03",
    title: "hiplah Finance",
    beta: true,
    body: "Multi-currency Expense Tracker with daily FX rates, a sticky Quick Currency Converter, Bring Your Own AI receipt or bank import, equal, exact, or share splitting with simplified settlements, and PIN-protected companion logging.",
  },
  {
    num: "04",
    title: "hiplah Vault",
    beta: true,
    body: "Private booking organizer with zero inbox OAuth. At-the-Counter cards with 1-tap PNR copy, Show to Driver local-language taxi cards, in-app PDF and QR ticket viewing, Personal vs Shared companion split, and Push to Plan or Finance.",
  },
  {
    num: "05",
    title: "Offline Packs",
    beta: false,
    body: "Download an entire trip's Plan, Vault tickets and PDFs, Expense Tracker, and FX converter to your phone before boarding, with a bookmarkable device-local offline link and offline expense logging that auto-syncs when signal returns.",
  },
];

const LIVE_SAMPLES = [
  {
    kicker: "CHAPTERS · GALLERY",
    title: "Gallery View",
    description:
      "Browse widescreen HD frames, EXIF details, filmstrip navigation, and zero-login guest notes.",
    href: "/demo",
    cta: "Try Gallery View",
  },
  {
    kicker: "CHAPTERS · MONOGRAPH",
    title: "Book Mode",
    description:
      "Read a continuous vertical fine-art photo book with staggered editorial spreads and margin notes.",
    href: "/demo?view=book",
    cta: "Try Book Mode",
  },
  {
    kicker: "PLAN · ITINERARY",
    title: "Interactive Itinerary",
    description:
      "Explore a 5-day Kyoto & Osaka schedule with Day Switcher, stays, transport notes, and map links.",
    href: "/demo/plan",
    cta: "Try Sample Plan",
  },
  {
    kicker: "FINANCE · EXPENSE TRACKER",
    title: "Multi-Currency Tracker & FX",
    description:
      "Convert JPY to SGD live, switch Expenses, Balances, and Settlements, and test adding a sample expense.",
    href: "/demo/finance",
    cta: "Try Sample Finance",
  },
  {
    kicker: "VAULT · AT THE COUNTER",
    title: "Bookings, Taxi Card & Tickets",
    description:
      "Test 1-tap PNR copy, Show to Driver Japanese taxi card, Ticket viewer, and Personal vs Shared views.",
    href: "/demo/vault",
    cta: "Try Sample Vault",
  },
];

const SUITE_PRINCIPLES = [
  {
    title: "Private by default",
    body: "Vault stays completely isolated from public Chapters and never asks for email or inbox OAuth access.",
  },
  {
    title: "Zero-login sharing",
    body: "Share Chapters with one clean link and collaborate on Plans, Expense Trackers, and shared Vault bookings via a simple PIN.",
  },
  {
    title: "Bring Your Own AI",
    body: "Copy structured prompts into ChatGPT, Gemini, or Claude and paste JSON back into Plan, Finance, or Vault.",
  },
  {
    title: "Built for airplane mode",
    body: "Save linked Trip Packs locally on your phone so itineraries, PNR codes, taxi cards, PDFs, and FX rates open without signal.",
  },
];

export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");

  return (
    <div className="landing-page min-h-screen flex flex-col">
      <Header showBeta />
      <main className="landing-shell flex-1 flex flex-col justify-center">
        <section className="landing-hero" aria-labelledby="landing-title">
          <p className="chapter-kicker">YOUR MOMENTS, THOUGHTFULLY CURATED</p>
          <h1 id="landing-title">
            <span className="block">Plan the moments.</span>
            <span className="block">Keep the memories.</span>
          </h1>
          <p>
            A calm, ad-free suite for trips, weddings, and milestones. Plan
            multi-day itineraries, keep private booking tickets and shared
            expenses organized offline, and preserve full-resolution photo
            chapters with zero clutter.
          </p>
          <div className="landing-actions">
            <Link className="landing-primary" href="/login">
              Get Started
            </Link>
            <a className="landing-secondary" href="#live-samples">
              Explore Samples <span aria-hidden="true">↓</span>
            </a>
            <Link className="landing-install" href="/install">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="6.25" y="2.75" width="7.5" height="14.5" rx="1.5" />
                <path d="M9 14.75h2" />
              </svg>
              Install on Mobile
            </Link>
          </div>
        </section>

        <section
          className="landing-showcase landing-suite-showcase"
          aria-label="hiplah preview and suite"
        >
          <div className="landing-preview-frame">
            <Image
              src={landingPhoto}
              alt="A luminous indoor garden waterfall beneath a geometric glass canopy"
              fill
              sizes="(min-width: 901px) 540px, 100vw"
              priority
              loading="eager"
            />
          </div>

          <div className="landing-suite-intro">
            <p className="chapter-kicker">ONE QUIET SUITE</p>
            <h2>Use each tool on its own, or link a whole trip together.</h2>
            <p>
              Start with a photo Chapter for a weekend celebration, or connect
              Plan, Vault, Expense Tracker, and Offline Packs into one seamless
              trip workspace.
            </p>
          </div>
        </section>

        <section
          className="landing-suite-section"
          aria-labelledby="landing-suite-heading"
        >
          <div className="landing-section-head">
            <p className="chapter-kicker">THE HIPLAH SUITE</p>
            <h2 id="landing-suite-heading">
              Four focused pillars, ready for airplane mode
            </h2>
          </div>

          <div className="landing-suite-grid">
            {SUITE_PILLARS.map((pillar) => (
              <article key={pillar.num} className="landing-suite-card">
                <span className="landing-suite-num">{pillar.num}</span>
                <h3>
                  {pillar.title}
                  {pillar.beta && (
                    <small className="workspace-menu-beta">BETA</small>
                  )}
                </h3>
                <p>{pillar.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          id="live-samples"
          className="landing-samples-section"
          aria-labelledby="landing-samples-heading"
        >
          <div className="landing-section-head">
            <p className="chapter-kicker">EXPLORE LIVE SAMPLES</p>
            <h2 id="landing-samples-heading">
              Try every part of hiplah with zero sign-in
            </h2>
            <p className="landing-section-sub">
              Click any sample below to explore a read-only preview of Chapters,
              Book Mode, Plan, Expense Tracker, and Vault.
            </p>
          </div>

          <div className="landing-samples-grid">
            {LIVE_SAMPLES.map((sample) => (
              <Link
                key={sample.href}
                href={sample.href}
                className="landing-sample-card"
              >
                <span className="landing-sample-kicker">{sample.kicker}</span>
                <h3>{sample.title}</h3>
                <p>{sample.description}</p>
                <span className="landing-sample-cta">
                  {sample.cta} <span aria-hidden="true">↗</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section
          className="landing-principles-section"
          aria-label="hiplah design principles"
        >
          <div className="landing-principles-grid">
            {SUITE_PRINCIPLES.map((item) => (
              <article key={item.title} className="landing-principle-item">
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div>
          <span className="landing-footer-brand">hiplah</span>
          <span>
            Ad-free photo chapters, private bookings, itineraries, and shared
            expense tracking for trips and special moments.
          </span>
        </div>
        <nav aria-label="Footer">
          <Link href="/about">About</Link>
          <Link href="/demo">Samples</Link>
          <Link href="/install">Install</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/login">Sign in</Link>
        </nav>
      </footer>
    </div>
  );
}
