"use client";

import { useEffect, useState } from "react";

export default function Header() {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyMagicLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = window.location.href;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      textArea.remove();
    }
    setCopied(true);
  }

  return (
    <header className="site-header">
      <a className="brand" href="#chapter" aria-label="hiplah chapter viewer home">
        <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
          <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
          <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
        </svg>
        <span>hiplah</span>
      </a>

      <button className="share-button" type="button" onClick={copyMagicLink}>
        Share Magic Link
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7.4 5.25 13.85 10 7.4 14.75" />
        </svg>
      </button>

      <div className={`toast ${copied ? "toast-visible" : ""}`} role="status" aria-live="polite">
        Magic link copied
      </div>
    </header>
  );
}
