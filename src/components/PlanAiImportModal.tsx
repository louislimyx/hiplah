"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import ChapterSelect from "@/components/ChapterSelect";
import CountrySelect from "@/components/CountrySelect";
import {
  buildConvertChatPrompt,
  buildFromScratchPrompt,
  parsePlanImportText,
  type NormalizedPlanImport,
} from "@/lib/planImport";
import type { PlanChapterSummary, PlanDetail } from "@/lib/plan-types";

type CreateProps = {
  mode: "create";
  onClose: () => void;
  unlinkedChapters: PlanChapterSummary[];
  favoriteCountries: string[];
};

type ExistingProps = {
  mode: "existing";
  onClose: () => void;
  planId: string;
  existingDayCount: number;
  existingStopCount: number;
  linkedSubchapterCount: number;
  onImported: (detail: PlanDetail) => void;
};

export default function PlanAiImportModal(props: CreateProps | ExistingProps) {
  const router = useRouter();
  const [promptMode, setPromptMode] = useState<"convert" | "scratch">("convert");
  const [destination, setDestination] = useState("");
  const [dates, setDates] = useState("");
  const [group, setGroup] = useState("");
  const [copied, setCopied] = useState(false);
  const [showFullPrompt, setShowFullPrompt] = useState(false);
  const [rawText, setRawText] = useState("");
  const [parsed, setParsed] = useState<NormalizedPlanImport | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const [expandedDays, setExpandedDays] = useState<Set<number>>(new Set());
  const [planTitle, setPlanTitle] = useState("");
  const [country, setCountry] = useState("");
  const [createChapter, setCreateChapter] = useState(false);
  const [chapterId, setChapterId] = useState("");
  const [showOnChapter, setShowOnChapter] = useState(false);
  const [importMode, setImportMode] = useState<"append" | "replace">(
    props.mode === "existing" && props.existingStopCount === 0
      ? "replace"
      : "append",
  );
  const [updateMetadata, setUpdateMetadata] = useState(false);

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

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [props]);

  async function copyPrompt() {
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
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
    setPlanTitle(result.data.title);
    setCountry(result.data.country ?? "");
  }

  async function importPlan() {
    if (!parsed || importing) return;
    setImporting(true);
    setError("");
    try {
      const endpoint =
        props.mode === "create"
          ? "/api/plans/import"
          : `/api/plans/${props.planId}/import`;
      const body =
        props.mode === "create"
          ? {
              importData: parsed,
              titleOverride: planTitle,
              countryOverride: country || null,
              createLinkedChapter: createChapter,
              chapterId: !createChapter && chapterId ? chapterId : null,
              show_on_chapter: showOnChapter,
            }
          : {
              importData: parsed,
              mode: importMode,
              updateMetadata,
            };
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as
        | ({ planId?: string; error?: string })
        | (PlanDetail & { error?: string });
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to import this plan.");
      }
      if (props.mode === "create") {
        const planId = (payload as { planId?: string }).planId;
        if (!planId) throw new Error("The new plan could not be opened.");
        router.push(`/dashboard/plans/${planId}`);
      } else {
        props.onImported(payload as PlanDetail);
      }
      props.onClose();
    } catch (importError) {
      setError(
        importError instanceof Error ? importError.message : "Unable to import plan.",
      );
      setImporting(false);
    }
  }

  return (
    <div
      className="plan-ai-import-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section
        className="plan-ai-import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-ai-import-title"
      >
        <header>
          <div>
            <p className="plan-kicker">BRING YOUR OWN AI</p>
            <h2 id="plan-ai-import-title">Import a plan from AI</h2>
          </div>
          <button type="button" onClick={props.onClose} aria-label="Close AI import">
            ×
          </button>
        </header>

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
              {copied ? "Copied" : "Copy Prompt"}
            </button>
          </div>
        </section>

        <section className="plan-ai-import-section">
          <div className="plan-ai-import-section-title">
            <span>2</span>
            <div>
              <h3>Paste AI response</h3>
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
          {error && <p className="plan-ai-import-error" role="alert">{error}</p>}
        </section>

        {parsed && stats && (
          <section className="plan-ai-import-section plan-ai-import-preview">
            <div className="plan-ai-import-section-title">
              <span>3</span>
              <div>
                <h3>Preview &amp; confirm</h3>
              </div>
            </div>
            <div className="plan-ai-import-summary">
              <strong>{stats.days} days · {stats.stops} stops · {stats.stays} stays</strong>
              {warnings.length > 0 && (
                <details>
                  <summary>{warnings.length} note{warnings.length === 1 ? "" : "s"}</summary>
                  <ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
                </details>
              )}
            </div>
            <div className="plan-ai-import-days">
              {parsed.days.map((day) => {
                const expanded = expandedDays.has(day.day_number);
                return (
                  <article key={day.day_number}>
                    <div>
                      <p>Day {day.day_number}{day.plan_date ? ` · ${day.plan_date}` : ""}</p>
                      <h4>{day.title}</h4>
                      <span>{[day.night_area, day.stay_name].filter(Boolean).join(" · ") || "No night details"}</span>
                      {day.transports.length > 0 && (
                        <div className="plan-ai-import-transports">
                          {day.transports.map((transport) => <i key={transport}>{transport}</i>)}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDays((current) => {
                          const next = new Set(current);
                          if (next.has(day.day_number)) next.delete(day.day_number);
                          else next.add(day.day_number);
                          return next;
                        })
                      }
                    >
                      {day.stops.length} stops {expanded ? "−" : "+"}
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

            {props.mode === "create" ? (
              <div className="plan-ai-import-confirm">
                <label className="plan-field">
                  <span>Plan title</span>
                  <input
                    value={planTitle}
                    maxLength={120}
                    onChange={(event) => setPlanTitle(event.target.value)}
                  />
                </label>
                <CountrySelect
                  value={country}
                  onChange={setCountry}
                  initialFavoriteCountries={props.favoriteCountries}
                />
                <label className="plan-toggle-row">
                  <input
                    type="checkbox"
                    checked={createChapter}
                    onChange={(event) => {
                      setCreateChapter(event.target.checked);
                      if (event.target.checked) setChapterId("");
                    }}
                  />
                  <span>
                    <strong>Also create a photo chapter</strong>
                  </span>
                </label>
                {!createChapter && (
                  <ChapterSelect
                    value={chapterId}
                    onChange={setChapterId}
                    chapters={props.unlinkedChapters}
                    label="Or link an existing chapter"
                    allowNone
                  />
                )}
                <label className="plan-field plan-visibility-field">
                  <span>Itinerary on chapter</span>
                  <select
                    value={showOnChapter ? "show" : "private"}
                    onChange={(event) =>
                      setShowOnChapter(event.target.value === "show")
                    }
                  >
                    <option value="private">Private</option>
                    <option value="show">Show on chapter</option>
                  </select>
                  <small>
                    {createChapter || chapterId
                      ? "Private hides the itinerary from visitors. You can still open your plan from the chapter."
                      : "Takes effect once linked to a photo chapter."}
                  </small>
                </label>
                <button
                  className="plan-primary-button"
                  type="button"
                  disabled={importing || !planTitle.trim()}
                  onClick={() => void importPlan()}
                >
                  {importing ? "Creating..." : "Create Plan"}
                </button>
              </div>
            ) : (
              <div className="plan-ai-import-confirm">
                {props.existingStopCount > 0 ? (
                  <div className="plan-ai-import-mode">
                    <button
                      type="button"
                      className={importMode === "append" ? "is-active" : ""}
                      onClick={() => setImportMode("append")}
                    >
                      Append after Day {props.existingDayCount}
                    </button>
                    <button
                      type="button"
                      className={importMode === "replace" ? "is-active" : ""}
                      onClick={() => setImportMode("replace")}
                    >
                      Replace all days
                    </button>
                  </div>
                ) : (
                  <p className="plan-ai-import-mode-note">
                    The current days will be replaced.
                  </p>
                )}
                {importMode === "replace" && props.existingStopCount > 0 && (
                  <p className="plan-ai-import-warning">
                    Existing stops in this plan will be replaced.
                    {props.linkedSubchapterCount > 0 &&
                      " Day links to photo subchapters will be cleared. The photo subchapters remain safe in hiplah Chapters."}
                  </p>
                )}
                <label className="plan-toggle-row">
                  <input
                    type="checkbox"
                    checked={updateMetadata}
                    onChange={(event) => setUpdateMetadata(event.target.checked)}
                  />
                  <span>
                    <strong>Also update plan title, country, and dates</strong>
                  </span>
                </label>
                <button
                  className="plan-primary-button"
                  type="button"
                  disabled={importing}
                  onClick={() => void importPlan()}
                >
                  {importing
                    ? "Importing..."
                    : `Import ${stats.days} ${stats.days === 1 ? "Day" : "Days"}`}
                </button>
              </div>
            )}
          </section>
        )}
      </section>
    </div>
  );
}
