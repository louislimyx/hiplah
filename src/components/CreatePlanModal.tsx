"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import ChapterSelect from "@/components/ChapterSelect";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import { getLocalTodayDateString } from "@/lib/dates";
import {
  buildConvertChatPrompt,
  buildFromScratchPrompt,
  parsePlanImportText,
  type NormalizedPlanImport,
} from "@/lib/planImport";
import type { PlanChapterSummary } from "@/lib/plan-types";

type CreatePlanMode = "manual" | "ai";
type ChapterLinkMode = "standalone" | "create" | "existing";

export default function CreatePlanModal({
  onClose,
  unlinkedChapters,
  favoriteCountries,
}: {
  onClose: () => void;
  unlinkedChapters: PlanChapterSummary[];
  favoriteCountries: string[];
}) {
  const router = useRouter();
  const today = getLocalTodayDateString();
  const [mode, setMode] = useState<CreatePlanMode>("manual");

  // Manual fields
  const [title, setTitle] = useState("");
  const [country, setCountry] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  // AI Import fields
  const [promptMode, setPromptMode] = useState<"convert" | "scratch">("convert");
  const [destination, setDestination] = useState("");
  const [dates, setDates] = useState("");
  const [group, setGroup] = useState("");
  const [showFullPrompt, setShowFullPrompt] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [rawText, setRawText] = useState("");
  const [parsed, setParsed] = useState<NormalizedPlanImport | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [expandedDays, setExpandedDays] = useState<Set<number>>(new Set());
  const [aiTitle, setAiTitle] = useState("");
  const [aiCountry, setAiCountry] = useState("");

  // Shared Photo Chapter linking + visibility footer
  const [chapterLinkMode, setChapterLinkMode] =
    useState<ChapterLinkMode>("standalone");
  const [chapterId, setChapterId] = useState("");
  const [showOnChapter, setShowOnChapter] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const prompt = useMemo(
    () =>
      promptMode === "convert"
        ? buildConvertChatPrompt()
        : buildFromScratchPrompt({
            destinationOrOccasion: destination,
            datesOrDays: dates,
            groupAndStyle: group,
          }),
    [dates, destination, group, promptMode],
  );

  const stats = parsed
    ? {
        days: parsed.days.length,
        stops: parsed.days.reduce((total, day) => total + day.stops.length, 0),
        stays: parsed.days.filter((day) => day.stay_name).length,
      }
    : null;

  const isLinkingChapter =
    chapterLinkMode === "create" ||
    (chapterLinkMode === "existing" && Boolean(chapterId));

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, submitting]);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = prompt;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 2000);
  }

  function parseResponse() {
    const result = parsePlanImportText(rawText);
    if (!result.ok) {
      setError(result.error);
      setParsed(null);
      setWarnings([]);
      return;
    }
    setError("");
    setParsed(result.data);
    setWarnings(result.warnings);
    setAiTitle(result.data.title);
    setAiCountry(result.data.country ?? "");
  }

  async function submitPlan() {
    if (submitting) return;
    if (chapterLinkMode === "existing" && !chapterId) {
      setError("Choose an existing chapter or select standalone.");
      return;
    }

    if (mode === "manual") {
      if (!title.trim()) {
        setError("A plan title is required.");
        return;
      }
      setSubmitting(true);
      setError("");
      try {
        const response = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            country,
            start_date: startDate,
            end_date: endDate,
            createLinkedChapter: chapterLinkMode === "create",
            chapterId:
              chapterLinkMode === "existing" && chapterId ? chapterId : undefined,
            show_on_chapter: isLinkingChapter ? showOnChapter : false,
          }),
        });
        const payload = (await response.json()) as {
          error?: string;
          plan?: { id: string };
        };
        if (!response.ok || !payload.plan) {
          throw new Error(payload.error ?? "Unable to create plan.");
        }
        router.push(`/dashboard/plans/${payload.plan.id}/edit`);
        onClose();
      } catch (createError) {
        setError(
          createError instanceof Error
            ? createError.message
            : "Unable to create plan.",
        );
        setSubmitting(false);
      }
      return;
    }

    if (!parsed) {
      setError("Paste and parse an AI JSON reply first.");
      return;
    }
    if (!aiTitle.trim()) {
      setError("A plan title is required.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/plans/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          importData: parsed,
          titleOverride: aiTitle,
          countryOverride: aiCountry || null,
          createLinkedChapter: chapterLinkMode === "create",
          chapterId:
            chapterLinkMode === "existing" && chapterId ? chapterId : null,
          show_on_chapter: isLinkingChapter ? showOnChapter : false,
        }),
      });
      const payload = (await response.json()) as {
        planId?: string;
        error?: string;
      };
      if (!response.ok || !payload.planId) {
        throw new Error(payload.error ?? "Unable to import this plan.");
      }
      router.push(`/dashboard/plans/${payload.planId}`);
      onClose();
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : "Unable to import plan.",
      );
      setSubmitting(false);
    }
  }

  const canSubmit =
    mode === "manual"
      ? Boolean(title.trim())
      : Boolean(parsed && aiTitle.trim());

  return (
    <div
      className="plan-modal-backdrop plan-create-unified-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        className="plan-modal plan-create-unified-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-plan-title"
      >
        <div className="plan-create-modal-sticky-head">
          <div className="plan-modal-header">
            <div>
              <p className="plan-kicker">NEW PLAN</p>
              <h2 id="create-plan-title">Create a plan</h2>
            </div>
            <button
              className="plan-icon-button"
              type="button"
              aria-label="Close create plan"
              disabled={submitting}
              onClick={onClose}
            >
              Close
            </button>
          </div>
          <div className="plan-create-mode-tabs" role="tablist" aria-label="Start method">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "manual"}
              className={mode === "manual" ? "is-active" : ""}
              onClick={() => {
                setMode("manual");
                setError("");
              }}
            >
              Start manually
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "ai"}
              className={mode === "ai" ? "is-active" : ""}
              onClick={() => {
                setMode("ai");
                setError("");
              }}
            >
              Import from AI
            </button>
          </div>
        </div>

        <div className="plan-create-modal-body">
          {mode === "manual" ? (
            <div className="plan-create-manual-fields">
              <label className="plan-field plan-select-field">
                <span>Plan title</span>
                <input
                  value={title}
                  maxLength={120}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setError("");
                  }}
                  placeholder="Kyoto autumn trip or weekend celebration"
                  autoFocus
                />
              </label>
              <div className="plan-create-selects">
                <CountrySelect
                  value={country}
                  onChange={setCountry}
                  initialFavoriteCountries={favoriteCountries}
                />
                <DateRangeSelect
                  startDate={startDate}
                  endDate={endDate}
                  onChange={(start, end) => {
                    setStartDate(start);
                    setEndDate(end);
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="plan-create-ai-flow">
              <section className="plan-ai-import-section">
                <div className="plan-ai-import-section-title">
                  <span>1</span>
                  <div>
                    <h3>Copy a prompt for your AI</h3>
                    <p>Use it for a trip, wedding, gathering, or special moment.</p>
                  </div>
                </div>
                <div className="plan-ai-import-tabs">
                  <button
                    type="button"
                    className={promptMode === "convert" ? "is-active" : ""}
                    onClick={() => setPromptMode("convert")}
                  >
                    Convert existing chat
                  </button>
                  <button
                    type="button"
                    className={promptMode === "scratch" ? "is-active" : ""}
                    onClick={() => setPromptMode("scratch")}
                  >
                    Start from scratch
                  </button>
                </div>
                {promptMode === "scratch" && (
                  <div className="plan-ai-import-prompt-fields">
                    <label>
                      Destination or occasion
                      <input
                        value={destination}
                        onChange={(event) => setDestination(event.target.value)}
                        placeholder="Kyoto in autumn or 40th birthday"
                      />
                    </label>
                    <label>
                      Dates or days
                      <input
                        value={dates}
                        onChange={(event) => setDates(event.target.value)}
                        placeholder="18 to 22 April or 4 days"
                      />
                    </label>
                    <label>
                      Group &amp; pace notes
                      <input
                        value={group}
                        onChange={(event) => setGroup(event.target.value)}
                        placeholder="Family of four, relaxed pace"
                      />
                    </label>
                  </div>
                )}
                <pre
                  className={`plan-ai-import-prompt ${
                    showFullPrompt ? "" : "is-collapsed"
                  }`}
                >
                  {prompt}
                </pre>
                <div className="plan-ai-import-prompt-actions">
                  <button
                    type="button"
                    className="plan-prompt-expand-btn"
                    onClick={() => setShowFullPrompt((current) => !current)}
                  >
                    {showFullPrompt ? "Hide full prompt" : "Show full prompt"}
                  </button>
                  <button
                    type="button"
                    className="plan-prompt-copy-btn"
                    onClick={() => void copyPrompt()}
                  >
                    {copiedPrompt ? "Copied" : "Copy Prompt"}
                  </button>
                </div>
              </section>

              <section className="plan-ai-import-section">
                <div className="plan-ai-import-section-title">
                  <span>2</span>
                  <div>
                    <h3>Paste AI response</h3>
                    <p>Paste the JSON reply from ChatGPT, Gemini, or Claude.</p>
                  </div>
                </div>
                <textarea
                  value={rawText}
                  onChange={(event) => {
                    setRawText(event.target.value);
                    setError("");
                  }}
                  placeholder="Paste the JSON reply here..."
                  spellCheck={false}
                />
                <div className="plan-ai-import-parse-actions">
                  {rawText && (
                    <button
                      type="button"
                      onClick={() => {
                        setRawText("");
                        setParsed(null);
                        setWarnings([]);
                        setError("");
                      }}
                    >
                      Clear
                    </button>
                  )}
                  <button
                    className="plan-primary-button"
                    type="button"
                    disabled={!rawText.trim()}
                    onClick={parseResponse}
                  >
                    Parse &amp; Preview
                  </button>
                </div>
              </section>

              {parsed && stats && (
                <section className="plan-ai-import-section plan-ai-import-preview">
                  <div className="plan-ai-import-section-title">
                    <span>3</span>
                    <div>
                      <h3>Preview &amp; review</h3>
                    </div>
                  </div>
                  <div className="plan-ai-import-summary">
                    <strong>
                      {stats.days} {stats.days === 1 ? "day" : "days"} · {stats.stops}{" "}
                      {stats.stops === 1 ? "stop" : "stops"} · {stats.stays}{" "}
                      {stats.stays === 1 ? "stay" : "stays"}
                    </strong>
                    {warnings.length > 0 && (
                      <details>
                        <summary>
                          {warnings.length} note{warnings.length === 1 ? "" : "s"}
                        </summary>
                        <ul>
                          {warnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                  <div className="plan-ai-import-days">
                    {parsed.days.map((day) => {
                      const expanded = expandedDays.has(day.day_number);
                      return (
                        <article key={day.day_number}>
                          <div>
                            <p>
                              Day {day.day_number}
                              {day.plan_date ? ` · ${day.plan_date}` : ""}
                            </p>
                            <h4>{day.title}</h4>
                            <span>
                              {[day.night_area, day.stay_name]
                                .filter(Boolean)
                                .join(" · ") || "No night details"}
                            </span>
                            {day.transports.length > 0 && (
                              <div className="plan-ai-import-transports">
                                {day.transports.map((transport) => (
                                  <i key={transport}>{transport}</i>
                                ))}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDays((current) => {
                                const next = new Set(current);
                                if (next.has(day.day_number)) {
                                  next.delete(day.day_number);
                                } else {
                                  next.add(day.day_number);
                                }
                                return next;
                              })
                            }
                          >
                            {day.stops.length} stops {expanded ? "-" : "+"}
                          </button>
                          {expanded && (
                            <ol>
                              {day.stops.map((stop, index) => (
                                <li key={`${stop.title}-${index}`}>
                                  <span>{stop.start_time || "-"}</span>
                                  <strong>{stop.title}</strong>
                                </li>
                              ))}
                            </ol>
                          )}
                        </article>
                      );
                    })}
                  </div>
                  <div className="plan-create-selects">
                    <label className="plan-field">
                      <span>Plan title</span>
                      <input
                        value={aiTitle}
                        maxLength={120}
                        onChange={(event) => {
                          setAiTitle(event.target.value);
                          setError("");
                        }}
                      />
                    </label>
                    <CountrySelect
                      value={aiCountry}
                      onChange={setAiCountry}
                      initialFavoriteCountries={favoriteCountries}
                    />
                  </div>
                </section>
              )}
            </div>
          )}

          <section
            className="plan-create-chapter-section"
            aria-label="Photo chapter link"
          >
            <p className="plan-kicker">PHOTO CHAPTER (OPTIONAL)</p>
            <div className="plan-chapter-link-radios" role="radiogroup" aria-label="Photo chapter option">
              <label className={chapterLinkMode === "standalone" ? "is-selected" : ""}>
                <input
                  type="radio"
                  name="plan-chapter-link-mode"
                  checked={chapterLinkMode === "standalone"}
                  onChange={() => {
                    setChapterLinkMode("standalone");
                    setChapterId("");
                    setError("");
                  }}
                />
                <span>
                  <strong>Keep standalone for now</strong>
                  <small>Link or create a photo chapter anytime later.</small>
                </span>
              </label>
              <label className={chapterLinkMode === "create" ? "is-selected" : ""}>
                <input
                  type="radio"
                  name="plan-chapter-link-mode"
                  checked={chapterLinkMode === "create"}
                  onChange={() => {
                    setChapterLinkMode("create");
                    setChapterId("");
                    setError("");
                  }}
                />
                <span>
                  <strong>Also create a linked photo chapter</strong>
                  <small>
                    Creates a matching photo chapter with the same title, country,
                    and day subchapters.
                  </small>
                </span>
              </label>
              {unlinkedChapters.length > 0 && (
                <label className={chapterLinkMode === "existing" ? "is-selected" : ""}>
                  <input
                    type="radio"
                    name="plan-chapter-link-mode"
                    checked={chapterLinkMode === "existing"}
                    onChange={() => {
                      setChapterLinkMode("existing");
                      setError("");
                    }}
                  />
                  <span>
                    <strong>Link an existing chapter</strong>
                    <small>Connect this plan to a chapter you already created.</small>
                  </span>
                </label>
              )}
            </div>

            {chapterLinkMode === "existing" && unlinkedChapters.length > 0 && (
              <div className="plan-chapter-select-wrap">
                <ChapterSelect
                  value={chapterId}
                  onChange={(nextId) => {
                    setChapterId(nextId);
                    setError("");
                  }}
                  chapters={unlinkedChapters}
                  label="Choose a chapter"
                  allowNone
                />
              </div>
            )}

            {isLinkingChapter && (
              <label className="plan-field plan-visibility-field">
                <span>Itinerary on chapter</span>
                <select
                  value={showOnChapter ? "show" : "private"}
                  onChange={(event) =>
                    setShowOnChapter(event.target.value === "show")
                  }
                >
                  <option value="private">Private (only you see it)</option>
                  <option value="show">Show on chapter</option>
                </select>
                <small>
                  Private hides the itinerary from visitors. You can still open
                  your plan from the chapter.
                </small>
              </label>
            )}
          </section>

          {error && (
            <p className="plan-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="plan-create-modal-sticky-foot">
          <button type="button" disabled={submitting} onClick={onClose}>
            Cancel
          </button>
          <button
            className="plan-primary-button"
            type="button"
            disabled={submitting || !canSubmit}
            onClick={() => void submitPlan()}
          >
            {submitting ? "Creating..." : "Create Plan"}
          </button>
        </div>
      </section>
    </div>
  );
}
