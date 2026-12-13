"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [googlePending, setGooglePending] = useState(false);
  const [googleError, setGoogleError] = useState("");

  async function continueWithGoogle() {
    if (googlePending) return;
    setGooglePending(true);
    setGoogleError("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      setGoogleError(error.message);
      setGooglePending(false);
    }
  }

  return (
    <main className="auth-shell">
      <Link className="auth-brand" href="/" aria-label="hiplah home">
        <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
          <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
          <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
        </svg>
        <span>hiplah</span>
      </Link>

      <section className="auth-card" aria-labelledby="login-title">
        <p className="chapter-kicker">Creator access</p>
        <h1 id="login-title">Sign in to hiplah</h1>
        <p className="auth-intro">
          Sign in with Google to plan occasions and create, edit, and share
          your photo chapters.
        </p>

        <button
          className="google-auth-button"
          type="button"
          onClick={() => void continueWithGoogle()}
          disabled={googlePending}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.4-.18-2.07H12v3.92h5.38a4.6 4.6 0 0 1-2 3.02v2.54h3.24c1.9-1.75 2.98-4.33 2.98-7.41Z" />
            <path fill="#34A853" d="M12 22c2.7 0 4.97-.9 6.62-2.36l-3.24-2.54c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.06v2.61A10 10 0 0 0 12 22Z" />
            <path fill="#FBBC05" d="M6.41 13.94A6 6 0 0 1 6.1 12c0-.67.11-1.32.31-1.94V7.45H3.06A10 10 0 0 0 2 12c0 1.62.39 3.15 1.06 4.55l3.35-2.61Z" />
            <path fill="#EA4335" d="M12 5.94c1.47 0 2.78.5 3.82 1.5l2.87-2.87A9.63 9.63 0 0 0 12 2a10 10 0 0 0-8.94 5.45l3.35 2.61C7.2 7.7 9.4 5.94 12 5.94Z" />
          </svg>
          {googlePending ? "Redirecting..." : "Continue with Google"}
        </button>
        {googleError && (
          <p className="form-error google-auth-error" role="alert">
            {googleError}
          </p>
        )}
      </section>
    </main>
  );
}
