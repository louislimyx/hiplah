"use client";

import Link from "next/link";
import { useActionState } from "react";
import { sendMagicLink } from "@/app/actions/auth";

export default function LoginPage() {
  const [state, action, pending] = useActionState(sendMagicLink, {
    message: "",
    sent: false,
  });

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
        <h1 id="login-title">Sign in to your chapters</h1>
        <p className="auth-intro">
          No password to remember. We will send a private sign-in link to your inbox.
        </p>

        {state.sent ? (
          <div className="auth-confirmation" role="status">
            <span aria-hidden="true">✓</span>
            <div>
              <strong>{state.message}</strong>
              <p>Open the link in that email to continue to your dashboard.</p>
            </div>
          </div>
        ) : (
          <form action={action} className="auth-form">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
            />
            {state.message && <p className="form-error" role="alert">{state.message}</p>}
            <button type="submit" disabled={pending}>
              {pending ? "Sending..." : "Send Magic Link"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
