"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { getLocalTodayDateString } from "@/lib/dates";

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
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const YEARS = Array.from({ length: 171 }, (_, index) => 1900 + index);

type DateRangeSelectProps = {
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
  onComplete?: () => void;
};

export default function DateRangeSelect({
  startDate,
  endDate,
  onChange,
  onComplete,
}: DateRangeSelectProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const initialDate = parseDate(startDate) ?? parseDate(getLocalTodayDateString())!;
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(initialDate.getUTCMonth());
  const [year, setYear] = useState(initialDate.getUTCFullYear());
  const [selectingEnd, setSelectingEnd] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const margin = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(340, Math.max(260, vw - margin * 2));
    const measuredHeight = popoverRef.current?.offsetHeight || 396;

    // Align right edge when trigger is near right side of viewport, else align left
    let left =
      rect.left + width > vw - margin ? rect.right - width : rect.left;
    left = Math.max(margin, Math.min(left, vw - width - margin));

    // Place below trigger by default; flip upward or clamp if clipped at bottom
    let top = rect.bottom + 6;
    if (top + measuredHeight > vh - margin) {
      const aboveTop = rect.top - measuredHeight - 6;
      if (aboveTop >= margin) {
        top = aboveTop;
      } else {
        top = Math.max(margin, vh - measuredHeight - margin);
      }
    }

    setPopoverCoords({ top, left, width });
  }, []);

  const calendarDays = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const daysInPreviousMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: 42 }, (_, index) => {
      const dayNumber = index - firstWeekday + 1;
      if (dayNumber < 1) {
        return {
          date: toDateString(year, month - 1, daysInPreviousMonth + dayNumber),
          outsideMonth: true,
        };
      }
      if (dayNumber > daysInMonth) {
        return {
          date: toDateString(year, month, dayNumber),
          outsideMonth: true,
        };
      }
      return {
        date: toDateString(year, month, dayNumber),
        outsideMonth: false,
      };
    });
  }, [month, year]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const raf = window.requestAnimationFrame(updatePopoverPosition);
    window.addEventListener("resize", updatePopoverPosition);
    window.addEventListener("scroll", updatePopoverPosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePopoverPosition);
      window.removeEventListener("scroll", updatePopoverPosition, true);
    };
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      const inRoot = rootRef.current?.contains(event.target) ?? false;
      const inPopover = popoverRef.current?.contains(event.target) ?? false;
      if (!inRoot && !inPopover) {
        setOpen(false);
        setSelectingEnd(false);
        onComplete?.();
      }
    }
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        setSelectingEnd(false);
        onComplete?.();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onComplete, open]);

  function openCalendar() {
    const selected = parseDate(startDate);
    if (selected) {
      setMonth(selected.getUTCMonth());
      setYear(selected.getUTCFullYear());
    }
    setSelectingEnd(false);
    setOpen(true);
  }

  function moveMonth(offset: number) {
    const next = new Date(Date.UTC(year, month + offset, 1));
    setMonth(next.getUTCMonth());
    setYear(next.getUTCFullYear());
  }

  function selectDate(date: string) {
    if (!selectingEnd || !startDate || date < startDate) {
      onChange(date, date);
      setSelectingEnd(true);
      return;
    }
    onChange(startDate, date);
    setSelectingEnd(false);
  }

  function jumpToToday() {
    const today = parseDate(getLocalTodayDateString())!;
    setMonth(today.getUTCMonth());
    setYear(today.getUTCFullYear());
  }

  return (
    <div className="date-range-select" ref={rootRef}>
      <span className="date-range-label">Date Range</span>
      <button
        ref={triggerRef}
        type="button"
        className="date-range-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => {
          if (open) {
            setOpen(false);
            setSelectingEnd(false);
            onComplete?.();
          } else {
            openCalendar();
          }
        }}
      >
        <span>{formatDateRange(startDate, endDate)}</span>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            className="date-range-popover date-range-popover-portal"
            id={popoverId}
            role="dialog"
            aria-label="Choose date range"
            style={
              popoverCoords
                ? {
                    position: "fixed",
                    top: `${popoverCoords.top}px`,
                    left: `${popoverCoords.left}px`,
                    width: `${popoverCoords.width}px`,
                  }
                : {
                    position: "fixed",
                    visibility: "hidden",
                    top: 0,
                    left: 0,
                  }
            }
          >
          <div className="date-range-summary">
            <div>
              <span>Start</span>
              <strong>{formatLongDate(startDate)}</strong>
            </div>
            <span aria-hidden="true">-</span>
            <div>
              <span>End</span>
              <strong>{formatLongDate(endDate || startDate)}</strong>
            </div>
          </div>
          <div className="date-range-month-controls">
            <button
              type="button"
              onClick={() => moveMonth(-1)}
              aria-label="Previous month"
            >
              ←
            </button>
            <select
              value={month}
              onChange={(event) => setMonth(Number(event.target.value))}
              aria-label="Month"
            >
              {MONTHS.map((name, index) => (
                <option value={index} key={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
              aria-label="Year"
            >
              {YEARS.map((value) => (
                <option value={value} key={value}>
                  {value}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => moveMonth(1)}
              aria-label="Next month"
            >
              →
            </button>
          </div>
          <div className="date-range-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="date-range-calendar" role="grid">
            {calendarDays.map(({ date, outsideMonth }) => {
              const isStart = date === startDate;
              const isEnd = date === (endDate || startDate);
              const inRange =
                Boolean(startDate) &&
                date > startDate &&
                date < (endDate || startDate);
              return (
                <button
                  type="button"
                  role="gridcell"
                  key={date}
                  className={[
                    outsideMonth ? "date-range-outside-month" : "",
                    inRange ? "date-range-in-range" : "",
                    isStart ? "date-range-start" : "",
                    isEnd ? "date-range-end" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-label={formatLongDate(date)}
                  aria-selected={isStart || isEnd || inRange}
                  onClick={() => selectDate(date)}
                >
                  {Number(date.slice(-2))}
                </button>
              );
            })}
          </div>
          <div className="date-range-footer">
            <button type="button" onClick={jumpToToday}>
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setSelectingEnd(false);
                onComplete?.();
              }}
            >
              Done
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function toDateString(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month, day));
  return date.toISOString().slice(0, 10);
}

function formatDateRange(startDate: string, endDate: string) {
  const start = parseDate(startDate);
  if (!start) return "Choose dates";
  const end = parseDate(endDate);
  if (!end || startDate === endDate) return formatLongDate(startDate);
  if (start.getUTCFullYear() !== end.getUTCFullYear()) {
    return `${formatLongDate(startDate)} - ${formatLongDate(endDate)}`;
  }
  return `${formatShortDate(startDate)} - ${formatLongDate(endDate)}`;
}

function formatShortDate(value: string) {
  const date = parseDate(value);
  if (!date) return "Not set";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

function formatLongDate(value: string) {
  const date = parseDate(value);
  if (!date) return "Not set";
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
