"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import ChapterSelect from "@/components/ChapterSelect";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import { formatDateRange } from "@/lib/dates";
import type {
  Plan,
  PlanDay,
  PlanDetail,
  PlanStop,
} from "@/lib/plan-types";

type StopDraft = {
  start_time: string;
  title: string;
  drive_duration: string;
  address: string;
  map_url: string;
  notes: string;
  backup_option: string;
};

const emptyStop: StopDraft = {
  start_time: "",
  title: "",
  drive_duration: "",
  address: "",
  map_url: "",
  notes: "",
  backup_option: "",
};

export default function TripPlanWorkspace({
  planId,
  initialDetail,
  displayName,
  username,
  avatarUrl,
  email,
  favoriteCountries,
  readOnly = false,
}: {
  planId: string;
  initialDetail?: PlanDetail;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  favoriteCountries: string[];
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<PlanDetail | null>(initialDetail ?? null);
  const [activeDayId, setActiveDayId] = useState(initialDetail?.days[0]?.id ?? "");
  const [loading, setLoading] = useState(!initialDetail);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [stopEditor, setStopEditor] = useState<{ stop: PlanStop | null } | null>(null);
  const [stopDraft, setStopDraft] = useState<StopDraft>(emptyStop);
  const [unlinkConfirm, setUnlinkConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [linkChapterId, setLinkChapterId] = useState("");
  const activeDay = detail?.days.find((day) => day.id === activeDayId) ?? detail?.days[0];

  async function reload() {
    const response = await fetch(`/api/plans/${planId}`);
    const payload = (await response.json()) as PlanDetail & { error?: string };
    if (!response.ok || !payload.plan) {
      throw new Error(payload.error ?? "Unable to load this plan.");
    }
    setDetail(payload);
    setActiveDayId((current) =>
      payload.days.some((day) => day.id === current)
        ? current
        : payload.days[0]?.id ?? "",
    );
  }

  useEffect(() => {
    if (initialDetail) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void reload()
        .catch((loadError) => {
          if (active) {
            setError(
              loadError instanceof Error
                ? loadError.message
                : "Unable to load this plan.",
            );
          }
        })
        .finally(() => active && setLoading(false));
    });
    return () => {
      active = false;
    };
    // The endpoint is fixed by planId for this workspace instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetail, planId]);

  async function action<T>(
    url: string,
    method: "POST" | "PATCH" | "DELETE",
    body?: unknown,
  ): Promise<T> {
    setWorking(true);
    setError("");
    try {
      const response = await fetch(url, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const payload = (await response.json()) as T & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "That change could not be saved.");
      }
      return payload;
    } finally {
      setWorking(false);
    }
  }

  async function savePlan(nextPlan: Partial<Plan>) {
    try {
      await action(`/api/plans/${planId}`, "PATCH", nextPlan);
      await reload();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save plan.");
    }
  }

  async function changeLink(body: { chapterId?: string | null; createChapter?: boolean }) {
    try {
      await action(`/api/plans/${planId}/link`, "PATCH", body);
      setUnlinkConfirm(false);
      await reload();
    } catch (linkError) {
      setError(linkError instanceof Error ? linkError.message : "Unable to change link.");
    }
  }

  async function saveDay(dayId: string, patch: Pick<PlanDay, "title" | "plan_date" | "summary">) {
    try {
      await action(`/api/plans/${planId}/days/${dayId}`, "PATCH", patch);
      await reload();
    } catch (dayError) {
      setError(dayError instanceof Error ? dayError.message : "Unable to save day.");
    }
  }

  async function addDay() {
    try {
      const payload = await action<{ day: PlanDay }>(
        `/api/plans/${planId}/days`,
        "POST",
        {},
      );
      await reload();
      setActiveDayId(payload.day.id);
    } catch (dayError) {
      setError(dayError instanceof Error ? dayError.message : "Unable to add day.");
    }
  }

  async function deleteDay(dayId: string) {
    try {
      await action(`/api/plans/${planId}/days/${dayId}`, "DELETE");
      await reload();
    } catch (dayError) {
      setError(dayError instanceof Error ? dayError.message : "Unable to delete day.");
    }
  }

  async function generateSubchapters(dayId?: string) {
    try {
      await action(`/api/plans/${planId}/subchapters`, "POST", {
        ...(dayId ? { dayId } : { generateAll: true }),
      });
      await reload();
    } catch (subchapterError) {
      setError(
        subchapterError instanceof Error
          ? subchapterError.message
          : "Unable to create subchapters.",
      );
    }
  }

  async function saveStop(event: FormEvent) {
    event.preventDefault();
    if (!activeDay || !stopDraft.title.trim()) {
      setError("A stop title is required.");
      return;
    }
    try {
      if (stopEditor?.stop) {
        await action(`/api/plans/${planId}/stops/${stopEditor.stop.id}`, "PATCH", stopDraft);
      } else {
        await action(
          `/api/plans/${planId}/days/${activeDay.id}/stops`,
          "POST",
          stopDraft,
        );
      }
      setStopEditor(null);
      setStopDraft(emptyStop);
      await reload();
    } catch (stopError) {
      setError(stopError instanceof Error ? stopError.message : "Unable to save stop.");
    }
  }

  async function moveStop(stop: PlanStop, direction: -1 | 1) {
    if (!detail) return;
    const ordered = detail.stops
      .filter((item) => item.day_id === stop.day_id)
      .sort((left, right) => left.sort_order - right.sort_order);
    const index = ordered.findIndex((item) => item.id === stop.id);
    const next = index + direction;
    if (next < 0 || next >= ordered.length) return;
    const reordered = [...ordered];
    [reordered[index], reordered[next]] = [reordered[next], reordered[index]];
    try {
      await action(
        `/api/plans/${planId}/days/${stop.day_id}/stops/reorder`,
        "PATCH",
        { orderedStopIds: reordered.map((item) => item.id) },
      );
      await reload();
    } catch (stopError) {
      setError(stopError instanceof Error ? stopError.message : "Unable to move stop.");
    }
  }

  if (loading || !detail) {
    return (
      <main className="plan-shell">
        <PlanDashboardHeader
          displayName={displayName}
          username={username}
          avatarUrl={avatarUrl}
          email={email}
        />
        <section className="plan-loading-state">
          <p>{error || "Opening your plan..."}</p>
          {error && <Link href="/dashboard/plans">Back to all plans</Link>}
        </section>
      </main>
    );
  }

  const { plan } = detail;
  const activeStops = detail.stops.filter((stop) => stop.day_id === activeDay?.id);

  return (
    <main className="plan-shell">
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
      />

      <div className="plan-workspace-topline">
        <Link href="/dashboard/plans">← All Plans</Link>
        <span>{readOnly ? "Shared itinerary" : "Plan workspace"}</span>
      </div>

      {!readOnly && (
        <PlanMetaEditor
          plan={plan}
          favoriteCountries={favoriteCountries}
          disabled={working}
          onSave={savePlan}
        />
      )}
      {readOnly && (
        <section className="plan-readonly-title">
          <p className="plan-kicker">{plan.country || "Trip itinerary"}</p>
          <h1>{plan.title}</h1>
          <p>{formatDateRange(plan.start_date, plan.end_date, "Dates not set")}</p>
        </section>
      )}

      <section className={`plan-link-bar ${plan.linked_chapter ? "is-linked" : ""}`}>
        {plan.linked_chapter ? (
          <>
            <div>
              <span className="plan-link-label">Linked Photo Chapter</span>
              <strong>{plan.linked_chapter.title}</strong>
            </div>
            <div className="plan-link-actions">
              <Link href={`/dashboard/chapters/${plan.linked_chapter.id}`}>Open Chapter</Link>
              {!readOnly && (
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void generateSubchapters()}
                >
                  Generate Subchapters
                </button>
              )}
              {!readOnly && !unlinkConfirm && (
                <button type="button" onClick={() => setUnlinkConfirm(true)}>Unlink</button>
              )}
            </div>
            {unlinkConfirm && (
              <div className="plan-inline-confirm">
                <span>Keep the chapter and remove only this link?</span>
                <button
                  type="button"
                  onClick={() => void changeLink({ chapterId: null })}
                >
                  Unlink
                </button>
                <button type="button" onClick={() => setUnlinkConfirm(false)}>Cancel</button>
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <span className="plan-link-label">Standalone plan</span>
              <strong>Link a Photo Chapter when you are ready.</strong>
            </div>
            {!readOnly && (
              <div className="plan-link-actions">
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void changeLink({ createChapter: true })}
                >
                  Create &amp; Link Chapter
                </button>
                <ChapterSelect
                  value={linkChapterId}
                  onChange={(chapterId) => {
                    setLinkChapterId(chapterId);
                    if (chapterId) {
                      void changeLink({ chapterId });
                    }
                  }}
                  chapters={detail.unlinkedChapters}
                  label="Link existing chapter"
                  placeholder="Choose a chapter"
                />
              </div>
            )}
          </>
        )}
      </section>

      <TripDaySwitcher
        days={detail.days}
        activeDayId={activeDay?.id ?? ""}
        onSelect={setActiveDayId}
        onAdd={readOnly ? undefined : () => void addDay()}
      />

      {activeDay ? (
        <>
          <ActiveDayEditor
            key={activeDay.id}
            day={activeDay}
            plan={plan}
            readOnly={readOnly}
            onSave={(patch) => void saveDay(activeDay.id, patch)}
            onDelete={() => void deleteDay(activeDay.id)}
            onCreateSubchapter={() => void generateSubchapters(activeDay.id)}
            working={working}
          />
          <TripStopTimeline
            stops={activeStops}
            readOnly={readOnly}
            onMove={(stop, direction) => void moveStop(stop, direction)}
            onEdit={(stop) => {
              setStopDraft(stopToDraft(stop));
              setStopEditor({ stop });
            }}
            onDelete={async (stop) => {
              try {
                await action(`/api/plans/${planId}/stops/${stop.id}`, "DELETE");
                await reload();
              } catch (stopError) {
                setError(
                  stopError instanceof Error ? stopError.message : "Unable to delete stop.",
                );
              }
            }}
            onAdd={() => {
              setStopDraft(emptyStop);
              setStopEditor({ stop: null });
            }}
          />
        </>
      ) : (
        <section className="plan-empty-state compact">
          <h2>Add your first day.</h2>
          {!readOnly && <button className="plan-primary-button" onClick={() => void addDay()}>+ Day</button>}
        </section>
      )}

      {!readOnly && (
        <section className="plan-settings">
          <div>
            <p className="plan-kicker">PLAN SETTINGS</p>
            <h2>Visibility and cleanup</h2>
          </div>
          <label className="plan-field">
            <span>Itinerary on chapter</span>
            <select
              value={plan.show_on_chapter ? "show" : "private"}
              disabled={!plan.linked_chapter || working}
              onChange={(event) =>
                void savePlan({ show_on_chapter: event.target.value === "show" })
              }
            >
              <option value="private">Private</option>
              <option value="show">Show on chapter</option>
            </select>
            {!plan.linked_chapter && (
              <small>Link a photo chapter before showing this itinerary there.</small>
            )}
          </label>
          <div className="plan-delete-zone">
            {!deleteConfirm ? (
              <button type="button" onClick={() => setDeleteConfirm(true)}>Delete Plan</button>
            ) : (
              <div className="plan-inline-confirm">
                <span>The linked Photo Chapter and its subchapters will stay untouched.</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await action(`/api/plans/${planId}`, "DELETE");
                      router.push("/dashboard/plans");
                    } catch (deleteError) {
                      setError(
                        deleteError instanceof Error
                          ? deleteError.message
                          : "Unable to delete plan.",
                      );
                    }
                  }}
                >
                  Delete plan
                </button>
                <button type="button" onClick={() => setDeleteConfirm(false)}>Cancel</button>
              </div>
            )}
          </div>
        </section>
      )}

      {error && <p className="plan-error plan-workspace-error" role="alert">{error}</p>}

      {stopEditor && !readOnly && (
        <div className="plan-modal-backdrop" role="presentation">
          <form
            className="plan-modal plan-stop-modal"
            aria-label={stopEditor.stop ? "Edit stop" : "Add stop"}
            onSubmit={(event) => void saveStop(event)}
          >
            <div className="plan-modal-header">
              <div>
                <p className="plan-kicker">{activeDay ? `DAY ${activeDay.day_number}` : "STOP"}</p>
                <h2>{stopEditor.stop ? "Edit stop" : "Add a stop"}</h2>
              </div>
              <button
                className="plan-icon-button"
                type="button"
                aria-label="Close stop editor"
                onClick={() => setStopEditor(null)}
              >
                Close
              </button>
            </div>
            <div className="plan-stop-form-grid">
              <label className="plan-field">
                <span>Time</span>
                <input
                  type="time"
                  value={stopDraft.start_time}
                  onChange={(event) =>
                    setStopDraft((draft) => ({ ...draft, start_time: event.target.value }))
                  }
                />
              </label>
              <label className="plan-field plan-stop-title-field">
                <span>Stop title</span>
                <input
                  required
                  value={stopDraft.title}
                  onChange={(event) =>
                    setStopDraft((draft) => ({ ...draft, title: event.target.value }))
                  }
                  autoFocus
                />
              </label>
              <label className="plan-field">
                <span>Drive or travel time</span>
                <input
                  value={stopDraft.drive_duration}
                  onChange={(event) =>
                    setStopDraft((draft) => ({
                      ...draft,
                      drive_duration: event.target.value,
                    }))
                  }
                  placeholder="45 min drive"
                />
              </label>
              <label className="plan-field">
                <span>Address</span>
                <input
                  value={stopDraft.address}
                  onChange={(event) =>
                    setStopDraft((draft) => ({ ...draft, address: event.target.value }))
                  }
                />
              </label>
              <label className="plan-field plan-stop-wide">
                <span>Map link</span>
                <input
                  type="url"
                  value={stopDraft.map_url}
                  onChange={(event) =>
                    setStopDraft((draft) => ({ ...draft, map_url: event.target.value }))
                  }
                  placeholder="https://"
                />
              </label>
              <label className="plan-field plan-stop-wide">
                <span>Notes</span>
                <textarea
                  value={stopDraft.notes}
                  onChange={(event) =>
                    setStopDraft((draft) => ({ ...draft, notes: event.target.value }))
                  }
                />
              </label>
              <label className="plan-field plan-stop-wide">
                <span>Backup or rainy-day option</span>
                <textarea
                  value={stopDraft.backup_option}
                  onChange={(event) =>
                    setStopDraft((draft) => ({
                      ...draft,
                      backup_option: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <div className="plan-modal-actions">
              <button type="button" onClick={() => setStopEditor(null)}>Cancel</button>
              <button className="plan-primary-button" disabled={working} type="submit">
                {working ? "Saving..." : "Save Stop"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

function PlanMetaEditor({
  plan,
  favoriteCountries,
  disabled,
  onSave,
}: {
  plan: Plan;
  favoriteCountries: string[];
  disabled: boolean;
  onSave: (plan: Partial<Plan>) => void;
}) {
  const [title, setTitle] = useState(plan.title);
  const [country, setCountry] = useState(plan.country ?? "");
  const [startDate, setStartDate] = useState(plan.start_date ?? "");
  const [endDate, setEndDate] = useState(plan.end_date ?? "");
  const dirty =
    title !== plan.title ||
    country !== (plan.country ?? "") ||
    startDate !== (plan.start_date ?? "") ||
    endDate !== (plan.end_date ?? "");
  return (
    <section className="plan-meta-editor">
      <p className="plan-kicker">HIPLAH PLAN</p>
      <label className="sr-only" htmlFor="plan-title-input">Plan title</label>
      <input
        id="plan-title-input"
        type="text"
        className="plan-title-input"
        value={title}
        placeholder="Trip title..."
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="plan-meta-fields">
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
        <button
          className="plan-primary-button"
          type="button"
          disabled={disabled || !dirty || !title.trim()}
          onClick={() =>
            onSave({
              title: title.trim(),
              country: country || null,
              start_date: startDate || null,
              end_date: endDate || null,
            })
          }
        >
          Save
        </button>
      </div>
    </section>
  );
}

export function TripDaySwitcher({
  days,
  activeDayId,
  onSelect,
  onAdd,
}: {
  days: PlanDay[];
  activeDayId: string;
  onSelect: (dayId: string) => void;
  onAdd?: () => void;
}) {
  return (
    <nav className="plan-day-switcher" aria-label="Trip days">
      {days.map((day) => (
        <button
          className={day.id === activeDayId ? "is-active" : ""}
          type="button"
          key={day.id}
          onClick={() => onSelect(day.id)}
          aria-current={day.id === activeDayId ? "step" : undefined}
        >
          <strong>Day {day.day_number}</strong>
          <span>{formatShortDate(day.plan_date)}</span>
        </button>
      ))}
      {onAdd && <button className="plan-add-day" type="button" onClick={onAdd}>+ Day</button>}
    </nav>
  );
}

function ActiveDayEditor({
  day,
  plan,
  readOnly,
  working,
  onSave,
  onDelete,
  onCreateSubchapter,
}: {
  day: PlanDay;
  plan: Plan;
  readOnly: boolean;
  working: boolean;
  onSave: (patch: Pick<PlanDay, "title" | "plan_date" | "summary">) => void;
  onDelete: () => void;
  onCreateSubchapter: () => void;
}) {
  const [title, setTitle] = useState(day.title);
  const [summary, setSummary] = useState(day.summary ?? "");
  const [planDate, setPlanDate] = useState(day.plan_date ?? "");
  const dirty =
    title !== day.title ||
    summary !== (day.summary ?? "") ||
    planDate !== (day.plan_date ?? "");
  return (
    <section className="plan-active-day">
      <div className="plan-active-day-heading">
        <div className="plan-day-title-block">
          <p className="plan-kicker">DAY {day.day_number}</p>
          {readOnly ? (
            <h2>{day.title || `Day ${day.day_number}`}</h2>
          ) : (
            <input
              type="text"
              aria-label={`Day ${day.day_number} title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={`Day ${day.day_number}`}
            />
          )}
        </div>
        {!readOnly && (
          <div className="plan-day-header-controls">
            <label className="plan-day-date">
              <span>Date</span>
              <input
                type="date"
                value={planDate}
                onChange={(event) => setPlanDate(event.target.value)}
              />
            </label>
            <button
              className="plan-quiet-button"
              type="button"
              disabled={working || !dirty}
              onClick={() => onSave({ title, plan_date: planDate || null, summary })}
            >
              Save day
            </button>
          </div>
        )}
      </div>
      {!readOnly ? (
        <label className="plan-field plan-day-summary-field">
          <span>Short summary</span>
          <textarea
            rows={2}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="A slow morning, then the coast."
          />
        </label>
      ) : (
        day.summary && <p className="plan-day-summary">{day.summary}</p>
      )}
      <div className="plan-subchapter-action">
        {day.linked_subchapter ? (
          <Link
            className="plan-linked-pill"
            href={`/dashboard/chapters/${day.linked_subchapter.id}`}
          >
            Subchapter linked: {day.linked_subchapter.title}
          </Link>
        ) : plan.linked_chapter && !readOnly ? (
          <button type="button" disabled={working} onClick={onCreateSubchapter}>
            Create Subchapter
          </button>
        ) : (
          <span>Link a chapter to generate subchapters.</span>
        )}
        {!readOnly && (
          <button className="plan-delete-day" type="button" onClick={onDelete}>
            Delete day
          </button>
        )}
      </div>
    </section>
  );
}

export function TripStopTimeline({
  stops,
  readOnly = false,
  onMove,
  onEdit,
  onDelete,
  onAdd,
}: {
  stops: PlanStop[];
  readOnly?: boolean;
  onMove: (stop: PlanStop, direction: -1 | 1) => void;
  onEdit: (stop: PlanStop) => void;
  onDelete: (stop: PlanStop) => void;
  onAdd: () => void;
}) {
  const orderedStops = useMemo(
    () => [...stops].sort((left, right) => left.sort_order - right.sort_order),
    [stops],
  );
  return (
    <section className="plan-timeline-section" aria-label="Stops">
      <div className="plan-timeline-heading">
        <div>
          <p className="plan-kicker">TIMELINE</p>
          <h2>Stops for the day</h2>
        </div>
        {!readOnly && (
          <button className="plan-primary-button" type="button" onClick={onAdd}>
            + Add Stop
          </button>
        )}
      </div>
      {orderedStops.length ? (
        <ol className="plan-stop-timeline">
          {orderedStops.map((stop, index) => (
            <li className="plan-stop-card" key={stop.id}>
              <div className="plan-stop-time">
                <span>{stop.start_time || "Anytime"}</span>
                {stop.drive_duration && <small>{stop.drive_duration}</small>}
              </div>
              <div className="plan-stop-content">
                <h3>{stop.title}</h3>
                {stop.address && (
                  <p className="plan-stop-address">
                    {stop.address}
                    <a
                      href={
                        stop.map_url ||
                        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.address)}`
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Maps
                    </a>
                  </p>
                )}
                {stop.notes && <p>{stop.notes}</p>}
                {stop.backup_option && (
                  <div className="plan-rainy-backup">
                    <strong>Rainy-day backup</strong>
                    <span>{stop.backup_option}</span>
                  </div>
                )}
              </div>
              {!readOnly && (
                <div className="plan-stop-controls">
                  <button
                    type="button"
                    disabled={index === 0}
                    aria-label={`Move ${stop.title} up`}
                    onClick={() => onMove(stop, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={index === orderedStops.length - 1}
                    aria-label={`Move ${stop.title} down`}
                    onClick={() => onMove(stop, 1)}
                  >
                    ↓
                  </button>
                  <button type="button" onClick={() => onEdit(stop)}>Edit</button>
                  <button type="button" onClick={() => onDelete(stop)}>Delete</button>
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className="plan-timeline-empty">
          <p>No stops yet. Leave room for the day, or add the first place.</p>
          {!readOnly && <button className="plan-quiet-button" onClick={onAdd}>Add stop</button>}
        </div>
      )}
    </section>
  );
}

function stopToDraft(stop: PlanStop): StopDraft {
  return {
    start_time: stop.start_time ?? "",
    title: stop.title,
    drive_duration: stop.drive_duration ?? "",
    address: stop.address ?? "",
    map_url: stop.map_url ?? "",
    notes: stop.notes ?? "",
    backup_option: stop.backup_option ?? "",
  };
}

function formatShortDate(value: string | null) {
  if (!value) return "No date";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}
