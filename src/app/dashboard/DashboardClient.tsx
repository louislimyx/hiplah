"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { signOut } from "@/app/actions/auth";
import { MAX_CHAPTERS_PER_USER } from "@/lib/quotas";
import type { Database } from "@/types/database";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

export type DashboardChapter = ChapterRow & {
  photoCount: number;
  subchapterCount: number;
  coverUrl: string | null;
};

export default function DashboardClient({
  chapters,
  usageLabel,
}: {
  chapters: DashboardChapter[];
  usageLabel: string;
}) {
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [regionFilter, setRegionFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [sortBy, setSortBy] = useState("event-newest");
  const regions = [...new Set(chapters.map((chapter) => chapter.region).filter(Boolean))].sort();
  const countries = [...new Set(chapters.map((chapter) => chapter.country).filter(Boolean))].sort();
  const categories = [...new Set(chapters.map((chapter) => chapter.category).filter(Boolean))].sort();
  const filtersActive = Boolean(regionFilter || countryFilter || categoryFilter);
  const filteredChapters = chapters
    .filter((chapter) => !regionFilter || chapter.region === regionFilter)
    .filter((chapter) => !countryFilter || chapter.country === countryFilter)
    .filter((chapter) => !categoryFilter || chapter.category === categoryFilter)
    .toSorted((left, right) => {
      if (sortBy === "created") {
        return right.created_at.localeCompare(left.created_at);
      }
      if (sortBy === "event-oldest") {
        return (left.event_date ?? "9999").localeCompare(right.event_date ?? "9999");
      }
      return (right.event_date ?? "").localeCompare(left.event_date ?? "");
    });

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
        {chapters.length >= MAX_CHAPTERS_PER_USER ? (
          <span className="new-chapter-limit">Chapter limit reached</span>
        ) : (
          <Link className="new-chapter-toggle" href="/dashboard/chapters/new">
            <span aria-hidden="true">+</span>
            New Chapter
          </Link>
        )}
      </div>

      {chapters.length > 0 && (
        <section className="chapter-filter-bar" aria-label="Filter and sort chapters">
          <label>
            Region
            <select value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}>
              <option value="">All</option>
              {regions.map((region) => <option key={region} value={region!}>{region}</option>)}
            </select>
          </label>
          <label>
            Country
            <select value={countryFilter} onChange={(event) => setCountryFilter(event.target.value)}>
              <option value="">All</option>
              {countries.map((country) => <option key={country} value={country!}>{country}</option>)}
            </select>
          </label>
          <label>
            Category
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="">All</option>
              {categories.map((category) => <option key={category} value={category!}>{category}</option>)}
            </select>
          </label>
          <label>
            Sort
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="event-newest">Event Date (Newest)</option>
              <option value="event-oldest">Event Date (Oldest)</option>
              <option value="created">Recently Created</option>
            </select>
          </label>
          {filtersActive && (
            <button type="button" onClick={() => {
              setRegionFilter("");
              setCountryFilter("");
              setCategoryFilter("");
            }}>Clear</button>
          )}
        </section>
      )}

      <section className="chapter-list dashboard-card-grid" aria-label="Your chapters">
          {filteredChapters.length === 0 ? (
            <div className="empty-card">
              <p>{chapters.length === 0 ? "No chapters yet." : "No chapters match these filters."}</p>
              <span>{chapters.length === 0 ? "Create the first one to begin your visual diary." : "Clear a filter to see more chapters."}</span>
            </div>
          ) : (
            filteredChapters.map((chapter) => (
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
                  {(chapter.country || chapter.category) && (
                    <div className="chapter-taxonomy">
                      {chapter.country && <span>{chapter.country}</span>}
                      {chapter.category && <span>{chapter.category}</span>}
                    </div>
                  )}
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
                    {chapter.subchapterCount > 0 && (
                      <span>{chapter.subchapterCount} {chapter.subchapterCount === 1 ? "subchapter" : "subchapters"}</span>
                    )}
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
