import Link from "next/link";

export default function PublicFooter() {
  return (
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
  );
}
