"use client";

import Link from "next/link";

export type DemoSampleTab = "chapter" | "book" | "plan" | "finance" | "vault";

const DEMO_TABS: { id: DemoSampleTab; label: string; href: string }[] = [
  { id: "chapter", label: "Chapter", href: "/demo/chapter" },
  { id: "book", label: "Book Mode", href: "/demo/chapter?view=book" },
  { id: "plan", label: "Plan", href: "/demo/plan" },
  { id: "finance", label: "Finance", href: "/demo/finance" },
  { id: "vault", label: "Vault", href: "/demo/vault" },
];

export default function DemoPreviewBar({
  active,
}: {
  active: DemoSampleTab;
}) {
  return (
    <div
      className="demo-preview-bar"
      role="region"
      aria-label="Sample preview navigation"
    >
      <div className="demo-preview-bar-inner">
        <div className="demo-preview-meta">
          <Link href="/demo" className="demo-preview-all-link">
            ← All Samples
          </Link>
          <span className="demo-preview-sep" aria-hidden="true">
            ·
          </span>
          <span className="demo-preview-label">Sample Preview</span>
        </div>

        <nav className="demo-preview-tabs" aria-label="Switch sample pillar">
          {DEMO_TABS.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              className={`demo-preview-tab ${active === tab.id ? "is-active" : ""}`}
              aria-current={active === tab.id ? "page" : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>

        <div className="demo-preview-actions">
          <Link href="/" className="demo-preview-home">
            Home
          </Link>
          <Link href="/login" className="demo-preview-cta">
            Get Started
          </Link>
        </div>
      </div>
    </div>
  );
}
