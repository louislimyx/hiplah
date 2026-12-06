import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import Header from "@/components/Header";
import { createClient } from "@/lib/supabase/server";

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
            Ad-free, high-definition photo chapters that feel like a private
            gallery. Share the whole story with a single magic link.
          </p>
          <div className="landing-actions">
            <Link className="landing-primary" href="/login">Start a Chapter</Link>
            <Link className="landing-secondary" href="/demo">
              View Sample Chapter <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </section>

        <section className="landing-showcase" aria-label="hiplah preview and features">
          <div className="landing-preview-frame">
            <Image
              src="/sample-photos/Landing/Singapore.jpg"
              alt="A luminous indoor garden waterfall beneath a geometric glass canopy"
              fill
              sizes="(min-width: 901px) 430px, 100vw"
              priority
            />
          </div>

          <div className="landing-pillars">
            <article>
              <span>01</span>
              <h2>Widescreen-First</h2>
              <p>Every photograph gets the room it deserves, with portrait images preserved rather than cropped.</p>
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
          <Link href="/terms">Terms &amp; Conditions</Link>
          <Link href="/login">Sign in</Link>
        </nav>
      </footer>
    </div>
  );
}
