"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { formatDateRange } from "@/lib/dates";
import type { PlanChapterSummary } from "@/lib/plan-types";

type ChapterSelectProps = {
  value: string;
  onChange: (value: string) => void;
  chapters: PlanChapterSummary[];
  label?: string;
  placeholder?: string;
  allowNone?: boolean;
  noneLabel?: string;
};

type ChapterOption = PlanChapterSummary | null;

export default function ChapterSelect({
  value,
  onChange,
  chapters,
  label = "Chapter",
  placeholder = "Choose a chapter",
  allowNone = false,
  noneLabel = "None (standalone)",
}: ChapterSelectProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = chapters.find((chapter) => chapter.id === value);
  const matchingChapters = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return chapters.filter((chapter) =>
      [
        chapter.title,
        chapter.country,
        formatChapterDate(chapter),
      ].some((text) => text?.toLocaleLowerCase().includes(normalizedQuery)),
    );
  }, [chapters, query]);
  const options: ChapterOption[] = [
    ...(allowNone ? [null] : []),
    ...matchingChapters,
  ];

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        closeMenu();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open || !options.length) return;
    document
      .getElementById(`${listboxId}-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listboxId, open, options.length]);

  function closeMenu() {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }

  function selectOption(index: number) {
    const option = options[index];
    if (option === undefined) return;
    onChange(option?.id ?? "");
    closeMenu();
  }

  function handleKeyboard(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
      return;
    }
    if (
      event.target instanceof HTMLButtonElement &&
      !event.target.classList.contains("chapter-select-trigger")
    ) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) =>
        options.length ? (current + 1) % options.length : 0,
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        options.length
          ? (current - 1 + options.length) % options.length
          : 0,
      );
      return;
    }
    if (event.key === "Enter" && options.length) {
      event.preventDefault();
      selectOption(activeIndex);
    }
  }

  return (
    <div className="chapter-select" ref={rootRef}>
      <span className="chapter-select-label">{label}</span>
      <button
        className="chapter-select-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          setActiveIndex(0);
          setOpen((current) => !current);
        }}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setOpen(true);
          } else if (open) {
            handleKeyboard(event);
          }
        }}
      >
        <span>{selected?.title || (allowNone && !value ? noneLabel : placeholder)}</span>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div className="chapter-select-popover" onKeyDown={handleKeyboard}>
          <div className="chapter-select-search">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" />
            </svg>
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              placeholder="Search chapters..."
              aria-label="Search chapters"
              aria-controls={listboxId}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear chapter search"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  searchRef.current?.focus();
                }}
              >
                ×
              </button>
            )}
          </div>
          <div
            className="chapter-select-list"
            id={listboxId}
            role="listbox"
            aria-label="Chapters"
            aria-activedescendant={
              options.length ? `${listboxId}-${activeIndex}` : undefined
            }
          >
            {options.map((option, index) => (
              <button
                className={`chapter-select-row${
                  activeIndex === index ? " chapter-select-row-active" : ""
                }`}
                id={`${listboxId}-${index}`}
                key={option?.id ?? "none"}
                type="button"
                role="option"
                aria-selected={option?.id === value || (!option && !value)}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectOption(index)}
              >
                <span>
                  <strong>{option?.title ?? noneLabel}</strong>
                  {option && formatChapterDate(option) && (
                    <small>{formatChapterDate(option)}</small>
                  )}
                </span>
                {option?.country && <small>{option.country}</small>}
              </button>
            ))}
            {options.length === 0 && (
              <p className="chapter-select-empty">No matching chapters</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function formatChapterDate(chapter: PlanChapterSummary) {
  return formatDateRange(
    chapter.event_date,
    chapter.end_date,
    "",
  );
}
