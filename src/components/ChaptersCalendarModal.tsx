"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { assignChapterColors } from "@/config/brandPalette";
import { formatDateRange } from "@/lib/dates";

export type CalendarChapter = {
  id: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  coverUrl: string | null;
  href: string;
};

type ChaptersCalendarModalProps = {
  isOpen: boolean;
  onClose: () => void;
  chapters: CalendarChapter[];
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function ChaptersCalendarModal({
  isOpen,
  onClose,
  chapters,
}: ChaptersCalendarModalProps) {
  const router = useRouter();
  const isClient = useSyncExternalStore(
    subscribeToClient,
    getClientSnapshot,
    getServerSnapshot,
  );
  const datedChapters = useMemo(
    () =>
      chapters
        .filter((chapter) => chapter.startDate)
        .toSorted(compareCalendarChapters),
    [chapters],
  );
  const chapterColors = useMemo(
    () =>
      assignChapterColors(
        datedChapters.map((chapter) => ({
          id: chapter.id,
          event_date: chapter.startDate,
          end_date: chapter.endDate,
        })),
      ),
    [datedChapters],
  );
  const chapterTracks = useMemo(
    () => assignChapterTracks(datedChapters),
    [datedChapters],
  );
  const initialMonth = getInitialMonth(datedChapters);
  const [visibleMonth, setVisibleMonth] = useState(initialMonth);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [hoveredChapterId, setHoveredChapterId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const nextMonth = getInitialMonth(datedChapters);
    queueMicrotask(() => {
      setVisibleMonth(nextMonth);
      setSelectedDate(null);
      setHoveredChapterId(null);
    });
  }, [datedChapters, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const days = useMemo(
    () => getCalendarDays(visibleMonth.year, visibleMonth.month),
    [visibleMonth],
  );
  const yearOptions = useMemo(() => {
    const years = datedChapters.flatMap((chapter) => {
      const startYear = Number(chapter.startDate?.slice(0, 4));
      const endYear = Number(chapter.endDate?.slice(0, 4));
      return [startYear, endYear].filter(Number.isFinite);
    });
    const nowYear = new Date().getFullYear();
    const minimum = Math.min(nowYear, visibleMonth.year, ...years) - 2;
    const maximum = Math.max(nowYear, visibleMonth.year, ...years) + 2;
    return Array.from(
      { length: maximum - minimum + 1 },
      (_, index) => minimum + index,
    );
  }, [datedChapters, visibleMonth.year]);
  const selectedMatches = selectedDate
    ? chaptersForDate(datedChapters, selectedDate)
    : [];
  const hoveredChapter =
    datedChapters.find((chapter) => chapter.id === hoveredChapterId) ?? null;

  if (!isOpen || !isClient) return null;

  function changeMonth(offset: number) {
    setVisibleMonth((current) => {
      const next = new Date(current.year, current.month + offset, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
    setSelectedDate(null);
    setHoveredChapterId(null);
  }

  function openChapter(chapter: CalendarChapter) {
    onClose();
    router.push(chapter.href);
  }

  function selectDate(date: string) {
    const matches = chaptersForDate(datedChapters, date);
    if (matches.length === 1) {
      openChapter(matches[0]);
      return;
    }
    setSelectedDate(date);
  }

  return createPortal(
    <div className="chapters-calendar-backdrop" onClick={onClose}>
      <section
        className="chapters-calendar-shell"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chapters-calendar-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="chapters-calendar-card">
          <header className="chapters-calendar-header">
            <div>
              <p className="chapter-kicker">Your photo timeline</p>
              <h2 id="chapters-calendar-title">{MONTHS[visibleMonth.month]} {visibleMonth.year}</h2>
            </div>
            <div className="chapters-calendar-latest">
              <button
                type="button"
                onClick={() => {
                  setVisibleMonth(initialMonth);
                  setSelectedDate(null);
                }}
              >
                Latest
              </button>
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => changeMonth(-1)}
              >
                &lt;
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => changeMonth(1)}
              >
                &gt;
              </button>
              <button
                className="chapters-calendar-close"
                type="button"
                aria-label="Close calendar"
                onClick={onClose}
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
          </header>

          <div className="chapters-calendar-jump">
            <label>
              <span className="sr-only">Month</span>
              <select
                value={visibleMonth.month}
                onChange={(event) => {
                  setVisibleMonth((current) => ({
                    ...current,
                    month: Number(event.target.value),
                  }));
                  setSelectedDate(null);
                  setHoveredChapterId(null);
                }}
              >
                {MONTHS.map((month, index) => (
                  <option value={index} key={month}>{month}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Year</span>
              <select
                value={visibleMonth.year}
                onChange={(event) => {
                  setVisibleMonth((current) => ({
                    ...current,
                    year: Number(event.target.value),
                  }));
                  setSelectedDate(null);
                  setHoveredChapterId(null);
                }}
              >
                {yearOptions.map((year) => (
                  <option value={year} key={year}>{year}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="chapters-calendar-weekdays" aria-hidden="true">
            {WEEKDAYS.map((weekday) => <span key={weekday}>{weekday}</span>)}
          </div>
          <div className="chapters-calendar-grid">
            {days.map((day) => {
              const matches = day.inMonth
                ? chaptersForDate(datedChapters, day.key)
                : [];
              const primary =
                matches.find((chapter) => chapter.startDate === day.key) ??
                matches[0];
              const activeRangeChapters = [...matches]
                .sort(compareCalendarChapters)
                .filter((chapter) =>
                  isMultiDayInMonth(chapter, visibleMonth, day.key),
                );
              const visibleBars = activeRangeChapters
                .sort(
                  (left, right) =>
                    (chapterTracks.get(left.id) ?? 0) -
                    (chapterTracks.get(right.id) ?? 0),
                )
                .slice(0, 3);
              const firstVisibleDate = primary
                ? getFirstVisibleDate(primary, visibleMonth)
                : null;
              const isStart = Boolean(
                primary &&
                  firstVisibleDate &&
                  day.key === firstVisibleDate,
              );
              const isContinuation = Boolean(
                primary &&
                  firstVisibleDate &&
                  day.key > firstVisibleDate &&
                  day.key <= (primary.endDate || primary.startDate!),
              );
              const hovered = Boolean(
                hoveredChapter &&
                  chaptersForDate([hoveredChapter], day.key).length > 0,
              );
              const selected = selectedDate === day.key;
              return (
                <button
                  className={[
                    "chapters-calendar-day",
                    !day.inMonth ? "chapters-calendar-day-outside" : "",
                    isStart ? "chapters-calendar-day-start" : "",
                    isContinuation ? "chapters-calendar-day-continuation" : "",
                    hovered ? "chapters-calendar-day-hovered" : "",
                    selected ? "chapters-calendar-day-selected" : "",
                  ].filter(Boolean).join(" ")}
                  type="button"
                  key={day.key}
                  disabled={matches.length === 0}
                  aria-label={
                    matches.length > 0
                      ? `${day.label}, ${matches.length} ${matches.length === 1 ? "chapter" : "chapters"}`
                      : day.label
                  }
                  onClick={() => selectDate(day.key)}
                  onMouseEnter={() =>
                    setHoveredChapterId(primary?.id ?? null)
                  }
                  onMouseLeave={() => setHoveredChapterId(null)}
                >
                  {primary?.coverUrl ? (
                    <Image
                      className={
                        isContinuation
                          ? "calendar-day-thumb calendar-day-thumb--continuation"
                          : "calendar-day-thumb calendar-day-thumb--start"
                      }
                      src={primary.coverUrl}
                      alt=""
                      fill
                      sizes="(min-width: 700px) 110px, 46px"
                      unoptimized
                    />
                  ) : (
                    primary &&
                    <span
                      className={
                        isContinuation
                          ? "chapters-calendar-placeholder-dimmed"
                          : "chapters-calendar-placeholder"
                      }
                    />
                  )}
                  <span className="chapters-calendar-day-number">{day.day}</span>
                  {matches.length > 1 && (
                    <span className="chapters-calendar-day-count">
                      +{matches.length - 1}
                    </span>
                  )}
                  {visibleBars.length > 0 && (
                    <span className="chapters-calendar-day-bars" aria-hidden="true">
                      {visibleBars.map((chapter) => (
                        <span
                          className="chapters-calendar-day-bar"
                          key={chapter.id}
                          style={{
                            backgroundColor: chapterColors.get(chapter.id),
                          }}
                        />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedMatches.length > 1 && (
            <section className="chapters-calendar-picker" aria-label="Chapters on selected date">
              <p>{formatPickerDate(selectedDate)}</p>
              <div>
                {selectedMatches.map((chapter) => (
                  <button
                    className="chapters-calendar-picker-row"
                    type="button"
                    key={chapter.id}
                    onClick={() => openChapter(chapter)}
                    style={{ borderLeftColor: chapterColors.get(chapter.id) }}
                  >
                    <span className="chapters-calendar-picker-cover">
                      {chapter.coverUrl && (
                        <Image
                          src={chapter.coverUrl}
                          alt=""
                          fill
                          sizes="52px"
                          unoptimized
                        />
                      )}
                    </span>
                    <span>
                      <strong>{chapter.title}</strong>
                      <small>{formatDateRange(chapter.startDate, chapter.endDate)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}

function getInitialMonth(chapters: CalendarChapter[]) {
  const latest = chapters.at(-1)?.startDate;
  const date = latest ? parseLocalDate(latest) : new Date();
  return { year: date.getFullYear(), month: date.getMonth() };
}

function getCalendarDays(year: number, month: number) {
  const first = new Date(year, month, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - mondayOffset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return {
      key: toDateKey(date),
      day: date.getDate(),
      label: date.toLocaleDateString("en", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
      inMonth: date.getMonth() === month,
    };
  });
}

function chaptersForDate(chapters: CalendarChapter[], date: string) {
  return chapters
    .filter(
    (chapter) =>
      chapter.startDate &&
      chapter.startDate <= date &&
      date <= (chapter.endDate || chapter.startDate),
    )
    .sort(compareCalendarChapters);
}

function compareCalendarChapters(
  left: CalendarChapter,
  right: CalendarChapter,
) {
  return (
    (left.startDate ?? "").localeCompare(right.startDate ?? "") ||
    (right.endDate ?? right.startDate ?? "").localeCompare(
      left.endDate ?? left.startDate ?? "",
    ) ||
    left.id.localeCompare(right.id)
  );
}

function isMultiDayInMonth(
  chapter: CalendarChapter,
  visibleMonth: { year: number; month: number },
  date: string,
) {
  const firstVisibleDate = getFirstVisibleDate(chapter, visibleMonth);
  const endDate = chapter.endDate || chapter.startDate;
  return Boolean(
    firstVisibleDate &&
      endDate &&
      endDate > firstVisibleDate &&
      date >= firstVisibleDate &&
      date <= endDate,
  );
}

function assignChapterTracks(chapters: CalendarChapter[]) {
  const tracks = new Map<string, number>();
  const occupied: Array<{ chapter: CalendarChapter; track: number }> = [];

  for (const chapter of [...chapters].sort(compareCalendarChapters)) {
    const usedTracks = new Set(
      occupied
        .filter((entry) => calendarRangesOverlap(entry.chapter, chapter))
        .map((entry) => entry.track),
    );
    let track = 0;
    while (usedTracks.has(track)) track += 1;
    tracks.set(chapter.id, track);
    occupied.push({ chapter, track });
  }

  return tracks;
}

function calendarRangesOverlap(left: CalendarChapter, right: CalendarChapter) {
  if (!left.startDate || !right.startDate) return false;
  const leftEnd = left.endDate || left.startDate;
  const rightEnd = right.endDate || right.startDate;
  return left.startDate <= rightEnd && right.startDate <= leftEnd;
}

function getFirstVisibleDate(
  chapter: CalendarChapter,
  visibleMonth: { year: number; month: number },
) {
  if (!chapter.startDate) return null;
  const monthStart = toDateKey(
    new Date(visibleMonth.year, visibleMonth.month, 1),
  );
  return chapter.startDate > monthStart ? chapter.startDate : monthStart;
}

function parseLocalDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toDateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatPickerDate(value: string | null) {
  return value
    ? parseLocalDate(value).toLocaleDateString("en", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
}

function subscribeToClient() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}
