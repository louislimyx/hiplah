"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useState } from "react";
import { signOut } from "@/app/actions/auth";
import { createChapter } from "@/app/actions/chapters";
import type { Database } from "@/types/database";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

export type DashboardChapter = ChapterRow & {
  photoCount: number;
  coverUrl: string | null;
};

export default function DashboardClient({
  chapters,
  usageLabel,
}: {
  chapters: DashboardChapter[];
  usageLabel: string;
}) {
  const [state, action, pending] = useActionState(createChapter, { message: "" });
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [newChapterOpen, setNewChapterOpen] = useState(false);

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
        <Link className="auth-brand" href="/dashboard" aria-label="hiplah dashboard">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <span className="dashboard-usage">{usageLabel}</span>
        <form action={signOut}>
          <button className="text-button" type="submit">Sign out</button>
        </form>
      </header>

      <div className="dashboard-title-row">
        <section className="dashboard-title">
          <p className="chapter-kicker">Creator dashboard</p>
          <h1>Your chapters</h1>
        </section>
        <button
          className="new-chapter-toggle"
          type="button"
          onClick={() => setNewChapterOpen((current) => !current)}
          aria-expanded={newChapterOpen}
          aria-controls="new-chapter-panel"
        >
          <span aria-hidden="true">{newChapterOpen ? "−" : "+"}</span>
          New Chapter
        </button>
      </div>

      {newChapterOpen && (
        <section className="new-chapter-panel" id="new-chapter-panel" aria-labelledby="new-chapter-title">
          <div className="new-chapter-panel-heading">
            <p className="chapter-kicker">A fresh page</p>
            <h2 id="new-chapter-title">New Chapter</h2>
          </div>
          <form action={action} className="new-chapter-form">
            <div className="form-field">
              <label htmlFor="title">Title</label>
              <input id="title" name="title" placeholder="A Weekend in Widescreen" required />
            </div>
            <div className="form-field">
              <label htmlFor="subtitle">Subtitle</label>
              <input id="subtitle" name="subtitle" type="text" placeholder="A few words about the chapter" />
            </div>
            <div className="form-field form-field-compact">
              <label htmlFor="eventDate">Event date</label>
              <input id="eventDate" name="eventDate" type="date" />
            </div>
            <div className="form-field form-field-compact">
              <label htmlFor="visibility">Visibility</label>
              <select id="visibility" name="visibility" defaultValue="link_only">
                <option value="link_only">Shareable</option>
                <option value="private">Private</option>
              </select>
            </div>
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
      )}

      <section className="chapter-list dashboard-card-grid" aria-label="Your chapters">
          {chapters.length === 0 ? (
            <div className="empty-card">
              <p>No chapters yet.</p>
              <span>Create the first one to begin your visual diary.</span>
            </div>
          ) : (
            chapters.map((chapter) => (
              <article className="chapter-card" key={chapter.id}>
                <Link className="chapter-card-cover" href={`/c/${chapter.share_token}`} aria-label={`View ${chapter.title}`}>
                  {chapter.coverUrl ? (
                    <Image
                      src={chapter.coverUrl}
                      alt=""
                      fill
                      sizes="(min-width: 1280px) 28vw, (min-width: 720px) 45vw, 100vw"
                      unoptimized
                    />
                  ) : (
                    <span className="chapter-cover-placeholder">
                      <span aria-hidden="true">◇</span>
                      No photos yet
                    </span>
                  )}
                </Link>
                <div className="chapter-card-body">
                  <Link className="chapter-card-title" href={`/c/${chapter.share_token}`}>
                    <h2>{chapter.title}</h2>
                  </Link>
                  {chapter.subtitle && <p className="chapter-card-subtitle">{chapter.subtitle}</p>}
                  <div className="chapter-card-meta">
                    <span className="visibility-badge">
                      {chapter.visibility === "link_only" ? "Shareable" : "Private"}
                    </span>
                    {chapter.event_date ? (
                    <time dateTime={chapter.event_date}>
                      {new Date(`${chapter.event_date}T00:00:00`).toLocaleDateString("en", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </time>
                    ) : (
                      <span>Undated</span>
                    )}
                    <span>{chapter.photoCount} {chapter.photoCount === 1 ? "photo" : "photos"}</span>
                    <span>{chapter.view_count} {chapter.view_count === 1 ? "view" : "views"}</span>
                  </div>
                  <div className="chapter-card-actions">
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
