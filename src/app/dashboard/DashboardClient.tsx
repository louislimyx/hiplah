"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signOut } from "@/app/actions/auth";
import { createChapter } from "@/app/actions/chapters";
import type { Database } from "@/types/database";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

export default function DashboardClient({ chapters }: { chapters: ChapterRow[] }) {
  const [state, action, pending] = useActionState(createChapter, { message: "" });
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  async function copyLink(token: string) {
    const copied = await copyText(`${window.location.origin}/c/${token}`);
    if (copied) {
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(null), 1800);
    }
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <Link className="auth-brand" href="/" aria-label="hiplah home">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <form action={signOut}>
          <button className="text-button" type="submit">Sign out</button>
        </form>
      </header>

      <section className="dashboard-title">
        <p className="chapter-kicker">Creator dashboard</p>
        <h1>Your chapters</h1>
      </section>

      <div className="dashboard-grid">
        <section className="chapter-list" aria-label="Your chapters">
          {chapters.length === 0 ? (
            <div className="empty-card">
              <p>No chapters yet.</p>
              <span>Create the first one to begin your visual diary.</span>
            </div>
          ) : (
            chapters.map((chapter) => (
              <article className="chapter-card" key={chapter.id}>
                <div>
                  <p>{chapter.visibility === "link_only" ? "Link only" : "Private"}</p>
                  <h2>{chapter.title}</h2>
                  {chapter.subtitle && <span>{chapter.subtitle}</span>}
                </div>
                <div className="chapter-card-meta">
                  {chapter.event_date && (
                    <time dateTime={chapter.event_date}>
                      {new Date(`${chapter.event_date}T00:00:00`).toLocaleDateString("en", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </time>
                  )}
                  <div className="chapter-card-actions">
                    <Link href={`/c/${chapter.share_token}`}>Open chapter</Link>
                    <Link href={`/dashboard/chapters/${chapter.id}`}>Edit / Add Photos</Link>
                    <button type="button" onClick={() => copyLink(chapter.share_token)}>
                      {copiedToken === chapter.share_token ? "Copied" : "Copy link"}
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>

        <section className="new-chapter-card" aria-labelledby="new-chapter-title">
          <p className="chapter-kicker">A fresh page</p>
          <h2 id="new-chapter-title">New Chapter</h2>
          <form action={action} className="new-chapter-form">
            <label htmlFor="title">Title</label>
            <input id="title" name="title" placeholder="Spring in Melbourne" required />

            <label htmlFor="subtitle">Subtitle</label>
            <textarea id="subtitle" name="subtitle" placeholder="A few words about the chapter" />

            <label htmlFor="eventDate">Event date</label>
            <input id="eventDate" name="eventDate" type="date" />

            <label htmlFor="visibility">Visibility</label>
            <select id="visibility" name="visibility" defaultValue="link_only">
              <option value="link_only">Link only</option>
              <option value="private">Private</option>
            </select>

            <button type="submit" disabled={pending}>
              {pending ? "Creating..." : "Create Chapter"}
            </button>
          </form>

          {state.message && <p className="form-message" role="status">{state.message}</p>}
          {state.shareToken && (
            <div className="generated-link">
              <Link href={`/c/${state.shareToken}`}>/c/{state.shareToken}</Link>
              <button type="button" onClick={() => copyLink(state.shareToken!)}>
                {copiedToken === state.shareToken ? "Copied" : "Copy Link"}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const input = document.createElement("textarea");
    input.value = value;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    return copied;
  }
}
