"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function InstallGuide() {
  const [platform, setPlatform] = useState<"iphone" | "android">("iphone");
  const [installPrompt, setInstallPrompt] =
    useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const userAgent = navigator.userAgent.toLowerCase();
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (/android/.test(userAgent)) setPlatform("android");
      else if (/iphone|ipad|ipod/.test(userAgent)) setPlatform("iphone");
    });

    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function installNow() {
    if (!installPrompt || installed) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstalled(choice.outcome === "accepted");
    setInstallPrompt(null);
  }

  return (
    <div className="install-guide">
      <div className="install-platform-toggle" role="tablist" aria-label="Phone platform">
        <button
          type="button"
          role="tab"
          aria-selected={platform === "iphone"}
          onClick={() => setPlatform("iphone")}
        >
          iPhone
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={platform === "android"}
          onClick={() => setPlatform("android")}
        >
          Android
        </button>
      </div>

      <div className="install-platform-grid">
        <section
          className={`install-platform-card ${platform === "iphone" ? "install-platform-active" : ""}`}
          aria-labelledby="iphone-install-title"
        >
          <p className="chapter-kicker">Safari</p>
          <h2 id="iphone-install-title">iPhone</h2>
          <ol>
            <li>
              <span>1</span>
              <div>
                <strong>Open hiplah in Safari</strong>
                <p>Visit this page in Safari on your iPhone.</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>Tap the Share button</strong>
                <p>
                  Tap the Share icon
                  <svg className="install-inline-icon" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M10 13V2.5m0 0L6.5 6m3.5-3.5L13.5 6M4 8.5v8h12v-8" />
                  </svg>
                  in Safari&apos;s bottom toolbar.
                </p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Add to Home Screen</strong>
                <p>
                  Scroll down, tap <b>Add to Home Screen</b>, then tap <b>Add</b>{" "}
                  in the top-right corner.
                  <svg className="install-inline-icon" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M10 4v12M4 10h12" />
                  </svg>
                </p>
              </div>
            </li>
          </ol>
        </section>

        <section
          className={`install-platform-card ${platform === "android" ? "install-platform-active" : ""}`}
          aria-labelledby="android-install-title"
        >
          <p className="chapter-kicker">Chrome</p>
          <h2 id="android-install-title">Android</h2>
          {(installPrompt || installed) && (
            <button
              className="install-now-button"
              type="button"
              disabled={installed}
              onClick={() => void installNow()}
            >
              {installed ? "Installed" : "Install hiplah Now"}
            </button>
          )}
          <ol>
            <li>
              <span>1</span>
              <div>
                <strong>Open hiplah in Chrome</strong>
                <p>Visit this page in Google Chrome on your Android phone.</p>
              </div>
            </li>
            <li>
              <span>2</span>
              <div>
                <strong>Open the Chrome menu</strong>
                <p>
                  Tap the three-dot menu icon
                  <svg className="install-inline-icon" viewBox="0 0 20 20" aria-hidden="true">
                    <circle cx="10" cy="4.5" r="1" />
                    <circle cx="10" cy="10" r="1" />
                    <circle cx="10" cy="15.5" r="1" />
                  </svg>
                  in the top-right corner of Chrome.
                </p>
              </div>
            </li>
            <li>
              <span>3</span>
              <div>
                <strong>Install the app</strong>
                <p>
                  Tap <b>Add to Home screen</b> or <b>Install app</b>, then
                  confirm <b>Install</b>.
                </p>
              </div>
            </li>
          </ol>
        </section>
      </div>

      <div className="install-ready-card">
        <div>
          <h2>Ready to start?</h2>
          <p>Create a photo chapter and keep the first highlights close.</p>
        </div>
        <Link href="/login">Start a Chapter</Link>
      </div>
    </div>
  );
}
