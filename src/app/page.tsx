import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import PublicHeader from "@/components/PublicHeader";
import { createClient } from "@/lib/supabase/server";
import landingPhoto from "../../public/sample-photos/Landing/Singapore.jpg";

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
      <PublicHeader showBeta />
      <main className="landing-shell flex-1 flex flex-col justify-center">
        <section className="landing-hero" aria-labelledby="landing-title">
          <p className="chapter-kicker">YOUR MOMENTS, THOUGHTFULLY CURATED</p>
          <h1 id="landing-title">
            <span className="block">Plan the moments</span>
            <span className="block">Keep the memories</span>
          </h1>
          <p>
            Ad-free, full-resolution photo chapters for trips, celebrations, and
            milestones. Plan the schedule, keep bookings and expenses ready
            offline, and share memories with one link.
          </p>
          <div className="landing-actions">
            <Link className="landing-primary" href="/login">
              Start a Chapter
            </Link>
            <Link className="landing-secondary" href="/demo">
              Try Samples <span aria-hidden="true">↗</span>
            </Link>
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
          className="landing-showcase"
          aria-label="hiplah preview and features"
        >
          <div className="landing-preview-frame">
            <Image
              src={landingPhoto}
              alt="A luminous indoor garden waterfall beneath a geometric glass canopy"
              fill
              sizes="(min-width: 960px) 52vw, 100vw"
              priority
              loading="eager"
            />
          </div>

          <div className="landing-pillars">
            <article>
              <span>01</span>
              <h2>hiplah Chapters</h2>
              <p>
                Organize trips, weddings, and weekends into widescreen HD
                chapters and vertical Book Mode monographs. Share with one link,
                optional downloads, and zero-login guest notes.
              </p>
            </article>
            <article>
              <span>02</span>
              <h2>hiplah Plan</h2>
              <p>
                Mobile-first itineraries with times, stays, map links, and Bring
                Your Own AI import. Share via private PIN and link each day
                straight to your photo chapter.
              </p>
            </article>
            <article>
              <span>03</span>
              <h2>
                hiplah Finance{" "}
                <span className="public-beta-badge">Beta</span>
              </h2>
              <p>
                Multi-currency Expense Tracker with live FX converter, AI
                screenshot import, and fair group splits for shared trips and
                celebrations.
              </p>
            </article>
            <article>
              <span>04</span>
              <h2>
                hiplah Vault <span className="public-beta-badge">Beta</span>
              </h2>
              <p>
                Private booking confirmations, PNR codes, local taxi cards, and
                in-app PDF tickets kept completely separate from public
                chapters.
              </p>
            </article>
            <div className="landing-pillars-offline">
              <strong>Offline Packs</strong> · Download Plan, Vault, Finance,
              and FX rates to your phone for airplane mode.
            </div>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-brand-wrap">
            <span className="landing-footer-brand">hiplah</span>
            <span>
              Ad-free photo chapters and group tools for trips and special
              moments.
            </span>
          </div>
          <nav aria-label="Footer">
            <Link href="/demo">Samples</Link>
            <Link href="/about">About</Link>
            <Link href="/install">Install</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
