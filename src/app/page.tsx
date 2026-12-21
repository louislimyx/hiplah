import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import Header from "@/components/Header";
import { createClient } from "@/lib/supabase/server";

const SUITE_INDEX = [
  {
    name: "Chapters",
    line: "Widescreen HD photo archives and vertical Book Mode, shared with a link.",
  },
  {
    name: "Plan",
    line: "Multi-day itineraries with AI import and PIN companion access.",
  },
  {
    name: "Finance",
    line: "Multi-currency expense tracking, live FX rates, and fair group splits.",
  },
  {
    name: "Vault",
    line: "Private bookings, PNR codes, taxi cards, and offline PDF tickets.",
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
      <Header showBeta showNav />

      <main className="landing-shell landing-minimal-shell flex-1 flex flex-col justify-center">
        <section className="landing-hero" aria-labelledby="landing-title">
          <p className="chapter-kicker">TRAVEL &amp; MEMORY SUITE</p>
          <h1 id="landing-title">
            <span className="block">Plan the moments.</span>
            <span className="block">Keep the memories.</span>
          </h1>
          <p>
            A quiet, ad-free home for trip plans, private bookings, shared
            expenses, and widescreen photo archives.
          </p>
          <div className="landing-actions">
            <Link className="landing-primary" href="/login">
              Get Started
            </Link>
            <Link className="landing-secondary" href="/demo">
              Try Samples
            </Link>
          </div>
        </section>

        <section
          className="landing-index-section"
          aria-label="hiplah suite overview"
        >
          <div className="landing-index-grid">
            {SUITE_INDEX.map((item) => (
              <div key={item.name} className="landing-index-item">
                <h2>{item.name}</h2>
                <p>{item.line}</p>
              </div>
            ))}
          </div>

          <div className="landing-traits-bar">
            <p className="landing-traits-text">
              Offline ready · Private by default · Zero-login sharing
            </p>
            <Link className="landing-explore-link" href="/demo">
              Explore products &amp; live samples <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div>
          <span className="landing-footer-brand">hiplah</span>
          <span>Plan the moments. Keep the memories.</span>
        </div>
        <nav aria-label="Footer">
          <Link href="/demo">Samples</Link>
          <Link href="/about">About</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
