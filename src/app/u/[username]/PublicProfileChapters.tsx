"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  extractUniqueFilterCountries,
  formatCountriesDisplay,
  getChapterCountries,
  matchesCountryFilter,
} from "@/lib/countries";
import { formatDateRange } from "@/lib/dates";
import { CHAPTER_CATEGORIES } from "@/lib/taxonomy";
import BrandMark from "@/components/BrandMark";

import {
  loadChaptersCalendarModal,
  loadChaptersMapModal,
} from "@/lib/lazy-modals";

const ChaptersCalendarModal = dynamic(loadChaptersCalendarModal, { ssr: false });
const ChaptersMapModal = dynamic(loadChaptersMapModal, { ssr: false });

export type PublicProfileChapter = {
  id: string;
  title: string;
  subtitle: string | null;
  share_token: string;
  city: string | null;
  region: string | null;
  country: string | null;
  countries?: string[] | null;
  category: string | null;
  event_date: string | null;
  end_date: string | null;
  coverUrl: string | null;
  photoCount: number;
  subchapterCount: number;
};

export default function PublicProfileChapters({
  chapters,
}: {
  chapters: PublicProfileChapter[];
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [calendarMounted, setCalendarMounted] = useState(false);
  const [mapMounted, setMapMounted] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const countries = extractUniqueFilterCountries(chapters);
  const categories = CHAPTER_CATEGORIES;
  const activeFilterCount =
    Number(Boolean(searchQuery.trim())) +
    Number(Boolean(countryFilter)) +
    Number(Boolean(categoryFilter));
  const filteredChapters = chapters
    .filter((chapter) => {
      if (!normalizedSearch) return true;
      return [
        chapter.title,
        chapter.subtitle,
        chapter.country,
        ...getChapterCountries(chapter),
        chapter.category,
      ].some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
    })
    .filter((chapter) => matchesCountryFilter(chapter, countryFilter))
    .filter((chapter) => !categoryFilter || chapter.category === categoryFilter);
  const calendarChapters = filteredChapters.map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    startDate: chapter.event_date,
    endDate: chapter.end_date,
    coverUrl: chapter.coverUrl,
    href: `/c/${chapter.share_token}`,
  }));
  const mapChapters = filteredChapters.map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    coverUrl: chapter.coverUrl,
    startDate: chapter.event_date,
    endDate: chapter.end_date,
    city: chapter.city,
    region: chapter.region,
    country: chapter.country,
    href: `/c/${chapter.share_token}`,
  }));

  function resetFilters() {
    setSearchQuery("");
    setCountryFilter("");
    setCategoryFilter("");
  }

  return (
    <>
      <div className="public-profile-bookshelf-heading">
        <div>
          <p className="chapter-kicker">Published chapters</p>
          <span>{chapters.length} {chapters.length === 1 ? "chapter" : "chapters"}</span>
        </div>
        <div className="public-profile-tools">
          <button
            className="dashboard-filter-toggle"
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="public-profile-filter-panel"
            onClick={() => setFiltersOpen((current) => !current)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 5h14M5.5 10h9M8 15h4" />
            </svg>
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>
          <button
            className="dashboard-filter-toggle"
            type="button"
            aria-haspopup="dialog"
            onMouseEnter={() => void loadChaptersCalendarModal()}
            onFocus={() => void loadChaptersCalendarModal()}
            onClick={() => {
              setCalendarMounted(true);
              setCalendarOpen(true);
            }}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 5.5h12v11H4zM4 8.5h12M7 3.5v4M13 3.5v4" />
            </svg>
            Calendar
          </button>
          <button
            className="dashboard-filter-toggle"
            type="button"
            aria-haspopup="dialog"
            onMouseEnter={() => void loadChaptersMapModal()}
            onFocus={() => void loadChaptersMapModal()}
            onClick={() => {
              setMapMounted(true);
              setMapOpen(true);
            }}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3.5 5.5 7.5 4l5 2 4-1.5v10l-4 1.5-5-2-4 1.5zM7.5 4v10M12.5 6v10" />
            </svg>
            Map
          </button>
        </div>
      </div>

      {filtersOpen && (
        <section
          className="chapter-filter-panel public-profile-filter-panel"
          id="public-profile-filter-panel"
          aria-label="Filter chapters"
        >
          <div className="chapter-filter-bar">
            <label className="chapter-search-field">
              Search
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search chapters..."
              />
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
          </div>
          <div className="chapter-filter-panel-footer">
            <span>{filteredChapters.length} {filteredChapters.length === 1 ? "chapter" : "chapters"} shown</span>
            <div>
              {activeFilterCount > 0 && (
                <button type="button" onClick={resetFilters}>Reset</button>
              )}
              <button type="button" onClick={() => setFiltersOpen(false)}>Done</button>
            </div>
          </div>
        </section>
      )}

      <div className="public-profile-grid">
        {filteredChapters.length === 0 ? (
          <div className="public-profile-empty">
            No chapters match these filters.
          </div>
        ) : filteredChapters.map((chapter) => (
          <article className="public-profile-chapter" key={chapter.id}>
            <Link
              className="public-profile-chapter-cover"
              href={`/c/${chapter.share_token}`}
              aria-label={`View ${chapter.title}`}
            >
              {chapter.coverUrl ? (
                <Image
                  src={chapter.coverUrl}
                  alt=""
                  fill
                  sizes="(min-width: 1100px) 30vw, (min-width: 640px) 46vw, 100vw"
                  unoptimized
                />
              ) : (
                <span className="public-profile-cover-placeholder" aria-hidden="true">
                  <BrandMark className="brand-mark chapter-cover-placeholder-logo" />
                </span>
              )}
            </Link>
            <div className="public-profile-chapter-body">
              <Link href={`/c/${chapter.share_token}`}>
                <h2>{chapter.title}</h2>
              </Link>
              {chapter.subtitle && <p>{chapter.subtitle}</p>}
              {(getChapterCountries(chapter).length > 0 || chapter.category) && (
                <div className="chapter-taxonomy">
                  {getChapterCountries(chapter).length > 0 && (
                    <span>
                      {formatCountriesDisplay(getChapterCountries(chapter), {
                        maxVisible: 2,
                        separator: ", ",
                      })}
                    </span>
                  )}
                  {chapter.category && <span>{chapter.category}</span>}
                </div>
              )}
              <div className="public-profile-chapter-meta">
                {chapter.event_date ? (
                  <time dateTime={chapter.event_date}>
                    {formatDateRange(chapter.event_date, chapter.end_date)}
                  </time>
                ) : (
                  <span>Undated</span>
                )}
                <span>{chapter.photoCount} {chapter.photoCount === 1 ? "photo" : "photos"}</span>
                {chapter.subchapterCount > 0 && (
                  <span>
                    {chapter.subchapterCount}{" "}
                    {chapter.subchapterCount === 1 ? "subchapter" : "subchapters"}
                  </span>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

      {calendarMounted && (
        <ChaptersCalendarModal
          isOpen={calendarOpen}
          onClose={() => setCalendarOpen(false)}
          chapters={calendarChapters}
        />
      )}
      {mapMounted && (
        <ChaptersMapModal
          isOpen={mapOpen}
          onClose={() => setMapOpen(false)}
          chapters={mapChapters}
        />
      )}
    </>
  );
}
