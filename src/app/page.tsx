import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import Header from "@/components/Header";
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
      <Header showBeta />
      <main className="landing-shell flex-1 flex flex-col justify-center">
        <section className="landing-hero" aria-labelledby="landing-title">
          <p className="chapter-kicker">Your life, thoughtfully curated</p>
          <h1 id="landing-title">Your highlights, in widescreen.</h1>
          <p>
            Ad-free, high-definition photo chapters for multi-day trips and
            events. Break the story into subchapters and share it all with one
            magic link.
          </p>
          <div className="landing-actions">
            <Link className="landing-primary" href="/login">Start a Chapter</Link>
            <Link className="landing-secondary" href="/demo">
              View Sample Chapter <span aria-hidden="true">↗</span>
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

        <section className="landing-showcase" aria-label="hiplah preview and features">
          <div className="landing-preview-frame">
            <Image
              src={landingPhoto}
              alt="A luminous indoor garden waterfall beneath a geometric glass canopy"
              fill
              sizes="(min-width: 901px) 430px, 100vw"
              priority
              loading="eager"
            />
          </div>

          <div className="landing-pillars">
            <article>
              <span>01</span>
              <h2>Chapters &amp; Subchapters</h2>
              <p>Keep every day, city, or part of the story in order under one clean chapter.</p>
            </article>
            <article>
              <span>02</span>
              <h2>Zero-Login Sharing</h2>
              <p>Send one private link. Friends can browse, react, and leave notes without creating an account.</p>
            </article>
            <article>
              <span>03</span>
              <h2>Original HD Downloads</h2>
              <p>Keep the full-resolution original close, with clean display and thumbnail editions for effortless browsing.</p>
            </article>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <div>
          <span className="landing-footer-brand">hiplah</span>
          <span>Ad-free widescreen photo chapters.</span>
        </div>
        <nav aria-label="Footer">
          <Link href="/about">About</Link>
          <Link href="/install">Install</Link>
          <Link href="/terms">Terms &amp; Conditions</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/login">Sign in</Link>
        </nav>
      </footer>
    </div>
  );
}
