"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import ChapterSelect from "@/components/ChapterSelect";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import PlanAiImportModal from "@/components/PlanAiImportModal";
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
  companionMode = false,
  companionName = "",
  onLock,
  onFinishEditing,
  apiBase,
  builder = false,
}: {
  planId: string;
  initialDetail?: PlanDetail;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  favoriteCountries: string[];
  readOnly?: boolean;
  companionMode?: boolean;
  companionName?: string;
  onLock?: () => void;
  onFinishEditing?: () => void;
  apiBase?: string;
  builder?: boolean;
}) {
  const router = useRouter();
  const baseApi = apiBase ?? `/api/plans/${planId}`;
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
  const [importOpen, setImportOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState("");
  const [syncing, setSyncing] = useState(false);
  const saveMetadataBeforeSyncRef = useRef<() => Promise<void>>(async () => {});
  const saveActiveDayBeforeSyncRef = useRef<() => Promise<void>>(async () => {});
  const activeDay = detail?.days.find((day) => day.id === activeDayId) ?? detail?.days[0];

  async function reload() {
    const response = await fetch(baseApi);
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
      await action(baseApi, "PATCH", nextPlan);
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

  async function saveDay(
    dayId: string,
    patch: Pick<
      PlanDay,
      | "title"
      | "plan_date"
      | "summary"
      | "night_area"
      | "stay_name"
      | "stay_map_url"
      | "transports"
    >,
  ) {
    try {
      await action(`${baseApi}/days/${dayId}`, "PATCH", patch);
      await reload();
    } catch (dayError) {
      setError(dayError instanceof Error ? dayError.message : "Unable to save day.");
    }
  }

  async function addDay() {
    try {
      const payload = await action<{ day: PlanDay }>(
        `${baseApi}/days`,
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

  async function syncWithChapter() {
    if (syncing || !detail?.plan.chapter_id) return;
    setSyncing(true);
    setError("");
    setSyncStatus("");
    try {
      await saveMetadataBeforeSyncRef.current();
      await saveActiveDayBeforeSyncRef.current();
      const response = await fetch(`/api/plans/${planId}/sync-chapter`, {
        method: "POST",
      });
      const payload = (await response.json()) as {
        error?: string;
        updatedSubchapters?: number;
        createdSubchapters?: number;
        skippedAtCap?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to sync with chapter.");
      }
      const changed =
        (payload.updatedSubchapters ?? 0) +
        (payload.createdSubchapters ?? 0);
      setSyncStatus(
        changed > 0
          ? `Synced with chapter: ${payload.updatedSubchapters ?? 0} subchapters updated, ${payload.createdSubchapters ?? 0} created.${payload.skippedAtCap ? ` ${payload.skippedAtCap} skipped at the chapter limit.` : ""}`
          : `Synced with chapter (all days up to date).${payload.skippedAtCap ? ` ${payload.skippedAtCap} skipped at the chapter limit.` : ""}`,
      );
      await reload();
    } catch (syncError) {
      setError(
        syncError instanceof Error
          ? syncError.message
          : "Unable to sync with chapter.",
      );
    } finally {
      setSyncing(false);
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
        await action(`${baseApi}/stops/${stopEditor.stop.id}`, "PATCH", stopDraft);
      } else {
        await action(
          `${baseApi}/days/${activeDay.id}/stops`,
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
        `${baseApi}/days/${stop.day_id}/stops/reorder`,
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
        {!companionMode && (
          <PlanDashboardHeader
            displayName={displayName}
            username={username}
            avatarUrl={avatarUrl}
            email={email}
          />
        )}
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
      {!companionMode ? (
        <PlanDashboardHeader
          displayName={displayName}
          username={username}
          avatarUrl={avatarUrl}
          email={email}
        />
      ) : (
        <header className="plan-companion-header">
          <span className="plan-companion-wordmark">hiplah</span>
          <div>
            <strong>{plan.title}</strong>
            <span>
              {[plan.country, formatDateRange(plan.start_date, plan.end_date, "Dates not set")]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <div className="plan-companion-identity">
            <span>Editing as {companionName || "Guest"}</span>
            <button type="button" onClick={onLock}>Lock</button>
          </div>
        </header>
      )}

      {!companionMode && (
        <div className="plan-workspace-topline">
          <Link href="/dashboard/plans">← Plans</Link>
          {!builder && <span>{readOnly ? "Shared itinerary" : "Plan workspace"}</span>}
        </div>
      )}

      {!readOnly && !companionMode && (
        <PlanMetaEditor
          plan={plan}
          favoriteCountries={favoriteCountries}
          disabled={working || syncing}
          onSave={savePlan}
          builder={builder}
          planId={planId}
          onImport={() => setImportOpen(true)}
          saveBeforeSyncRef={saveMetadataBeforeSyncRef}
        />
      )}
      {(readOnly || companionMode) && (
        <section className="plan-readonly-title">
          <p className="plan-kicker">{plan.country || "Plan itinerary"}</p>
          <h1>{plan.title}</h1>
          <p>{formatDateRange(plan.start_date, plan.end_date, "Dates not set")}</p>
          {onFinishEditing && (
            <button
              className="plan-companion-edit-toggle"
              type="button"
              onClick={onFinishEditing}
            >
              Done Editing
            </button>
          )}
        </section>
      )}

      {!companionMode && <section className={`plan-link-bar ${plan.linked_chapter ? "is-linked" : ""}`}>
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
                  disabled={working || syncing}
                  className="plan-sync-button"
                  onClick={() => void syncWithChapter()}
                >
                  {syncing ? "Syncing..." : "Sync with Chapter"}
                </button>
              )}
              {!readOnly && !unlinkConfirm && (
                <button type="button" onClick={() => setUnlinkConfirm(true)}>Unlink</button>
              )}
            </div>
            {syncStatus && (
              <p className="plan-sync-status" role="status">{syncStatus}</p>
            )}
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
      </section>}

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
            previousDay={
              detail.days.find(
                (day) => day.day_number === activeDay.day_number - 1,
              ) ?? null
            }
            plan={plan}
            readOnly={readOnly}
            onSave={(patch) => void saveDay(activeDay.id, patch)}
            onDelete={() => void deleteDay(activeDay.id)}
            onCreateSubchapter={() => void generateSubchapters(activeDay.id)}
            working={working}
            canDeleteDay={!companionMode}
            showOwnerActions={!companionMode}
            saveBeforeSyncRef={saveActiveDayBeforeSyncRef}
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
                await action(`${baseApi}/stops/${stop.id}`, "DELETE");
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

      {!readOnly && !companionMode && (
        <section className="plan-settings">
          <div>
            <p className="plan-kicker">PLAN SETTINGS</p>
            <h2>Visibility and cleanup</h2>
          </div>
          <CompanionAccessCard plan={plan} onSaved={reload} disabled={working} />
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
            {plan.linked_chapter && (
              <small>
                Private hides the itinerary from visitors. You can still view and
                open your plan from the chapter.
              </small>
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
      {importOpen && detail && builder && (
        <PlanAiImportModal
          mode="existing"
          onClose={() => setImportOpen(false)}
          planId={planId}
          existingDayCount={detail.days.length}
          existingStopCount={detail.stops.length}
          linkedSubchapterCount={
            detail.days.filter((day) => day.linked_subchapter_id).length
          }
          onImported={(nextDetail) => {
            setDetail(nextDetail);
            setActiveDayId(nextDetail.days[0]?.id ?? "");
          }}
        />
      )}
    </main>
  );
}

function PlanMetaEditor({
  plan,
  favoriteCountries,
  disabled,
  onSave,
  builder,
  planId,
  onImport,
  saveBeforeSyncRef,
}: {
  plan: Plan;
  favoriteCountries: string[];
  disabled: boolean;
  onSave: (plan: Partial<Plan>) => Promise<void>;
  builder: boolean;
  planId: string;
  onImport: () => void;
  saveBeforeSyncRef: RefObject<() => Promise<void>>;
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
  useEffect(() => {
    saveBeforeSyncRef.current = async () => {
      if (!dirty || !title.trim()) return;
      await onSave({
        title: title.trim(),
        country: country || null,
        start_date: startDate || null,
        end_date: endDate || null,
      });
    };
  }, [
    country,
    dirty,
    endDate,
    onSave,
    saveBeforeSyncRef,
    startDate,
    title,
  ]);
  return (
    <section className="plan-meta-editor">
      <div className="plan-meta-heading-row">
        <p className="plan-kicker">HIPLAH PLAN</p>
        {builder && (
          <div className="plan-builder-page-actions">
            <button type="button" onClick={onImport}>Import from AI</button>
            <Link href={`/dashboard/plans/${planId}`}>View Plan</Link>
          </div>
        )}
      </div>
      <label className="sr-only" htmlFor="plan-title-input">Plan title</label>
      <input
        id="plan-title-input"
        type="text"
        className="plan-title-input"
        value={title}
        placeholder="Plan title..."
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
    <nav className="plan-day-switcher" aria-label="Plan days">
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
  previousDay,
  plan,
  readOnly,
  working,
  onSave,
  onDelete,
  onCreateSubchapter,
  canDeleteDay = true,
  showOwnerActions = true,
  saveBeforeSyncRef,
}: {
  day: PlanDay;
  previousDay: PlanDay | null;
  plan: Plan;
  readOnly: boolean;
  working: boolean;
  onSave: (
    patch: Pick<
      PlanDay,
      | "title"
      | "plan_date"
      | "summary"
      | "night_area"
      | "stay_name"
      | "stay_map_url"
      | "transports"
    >,
  ) => void;
  onDelete: () => void;
  onCreateSubchapter: () => void;
  canDeleteDay?: boolean;
  showOwnerActions?: boolean;
  saveBeforeSyncRef?: RefObject<() => Promise<void>>;
}) {
  const [title, setTitle] = useState(day.title);
  const [summary, setSummary] = useState(day.summary ?? "");
  const [planDate, setPlanDate] = useState(day.plan_date ?? "");
  const [nightArea, setNightArea] = useState(day.night_area ?? "");
  const [stayName, setStayName] = useState(day.stay_name ?? "");
  const [stayMapUrl, setStayMapUrl] = useState(day.stay_map_url ?? "");
  const [transports, setTransports] = useState(day.transports ?? []);
  const [transportInput, setTransportInput] = useState("");
  const dirty =
    title !== day.title ||
    summary !== (day.summary ?? "") ||
    planDate !== (day.plan_date ?? "") ||
    nightArea !== (day.night_area ?? "") ||
    stayName !== (day.stay_name ?? "") ||
    stayMapUrl !== (day.stay_map_url ?? "") ||
    transports.join("\n") !== (day.transports ?? []).join("\n");
  useEffect(() => {
    if (!saveBeforeSyncRef) return;
    saveBeforeSyncRef.current = async () => {
      if (!dirty || !title.trim()) return;
      await onSave({
        title,
        plan_date: planDate || null,
        summary,
        night_area: nightArea || null,
        stay_name: stayName || null,
        stay_map_url: stayMapUrl || null,
        transports,
      });
    };
  }, [
    dirty,
    nightArea,
    onSave,
    planDate,
    saveBeforeSyncRef,
    stayMapUrl,
    stayName,
    summary,
    title,
    transports,
  ]);

  function addTransport(value: string) {
    const next = value.trim();
    if (
      !next ||
      transports.some((item) => item.toLocaleLowerCase() === next.toLocaleLowerCase()) ||
      transports.length >= 10
    ) {
      return;
    }
    setTransports((current) => [...current, next]);
    setTransportInput("");
  }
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
              onClick={() =>
                onSave({
                  title,
                  plan_date: planDate || null,
                  summary,
                  night_area: nightArea || null,
                  stay_name: stayName || null,
                  stay_map_url: stayMapUrl || null,
                  transports,
                })
              }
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
      {!readOnly && (
        <section className="plan-night-transport" aria-label="Night and transport">
          <div className="plan-night-transport-heading">
            <div>
              <p className="plan-kicker">NIGHT &amp; TRANSPORT</p>
              <span>Keep the practical details close to the day.</span>
            </div>
            {previousDay && (previousDay.night_area || previousDay.stay_name) && (
              <button
                type="button"
                onClick={() => {
                  setNightArea(previousDay.night_area ?? "");
                  setStayName(previousDay.stay_name ?? "");
                  setStayMapUrl(previousDay.stay_map_url ?? "");
                }}
              >
                Copy from Day {previousDay.day_number}
              </button>
            )}
          </div>
          <div className="plan-night-fields">
            <label className="plan-field">
              <span>Area for the night</span>
              <input
                value={nightArea}
                onChange={(event) => setNightArea(event.target.value)}
                placeholder="e.g. Shinjuku or Apollo Bay"
              />
            </label>
            <label className="plan-field">
              <span>Hotel / Stay</span>
              <input
                value={stayName}
                onChange={(event) => setStayName(event.target.value)}
                placeholder="e.g. Park Hyatt or Coastal Airbnb"
              />
            </label>
            <label className="plan-field">
              <span>Stay map link</span>
              <input
                type="url"
                value={stayMapUrl}
                onChange={(event) => setStayMapUrl(event.target.value)}
                placeholder="https://..."
              />
            </label>
          </div>
          <div className="plan-transport-builder">
            <span className="plan-transport-label">Transport</span>
            <div className="plan-transport-pills">
              {transports.map((transport) => (
                <span key={transport}>
                  {transport}
                  <button
                    type="button"
                    aria-label={`Remove ${transport}`}
                    onClick={() =>
                      setTransports((current) =>
                        current.filter((item) => item !== transport),
                      )
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="plan-transport-add">
              <input
                value={transportInput}
                maxLength={80}
                onChange={(event) => setTransportInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addTransport(transportInput);
                  }
                }}
                placeholder="SQ215 or Avis 8-seater"
              />
              <button
                type="button"
                disabled={!transportInput.trim() || transports.length >= 10}
                onClick={() => addTransport(transportInput)}
              >
                Add
              </button>
            </div>
            <div className="plan-transport-suggestions">
              {["Flight", "Car Rental", "Train", "Bus", "Ferry", "Taxi / Grab", "Walk"].map(
                (transport) => (
                  <button
                    type="button"
                    key={transport}
                    disabled={
                      transports.length >= 10 ||
                      transports.some(
                        (item) =>
                          item.toLocaleLowerCase() === transport.toLocaleLowerCase(),
                      )
                    }
                    onClick={() => addTransport(transport)}
                  >
                    {transport}
                  </button>
                ),
              )}
            </div>
          </div>
        </section>
      )}
      {showOwnerActions && <div className="plan-subchapter-action">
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
        {!readOnly && canDeleteDay && (
          <button className="plan-delete-day" type="button" onClick={onDelete}>
            Delete day
          </button>
        )}
      </div>}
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
                {stop.added_by && (
                  <p className="plan-stop-added-by">Added by {stop.added_by}</p>
                )}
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

function CompanionAccessCard({
  plan,
  onSaved,
  disabled,
}: {
  plan: Plan;
  onSaved: () => Promise<void>;
  disabled: boolean;
}) {
  const [enabled, setEnabled] = useState(plan.companion_enabled);
  const [hasPin, setHasPin] = useState(Boolean(plan.has_pin));
  const [pin, setPin] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resetConfirm, setResetConfirm] = useState(false);

  async function update(body: Record<string, unknown>) {
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/plans/${plan.id}/companion`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as {
        error?: string;
        companion_enabled?: boolean;
        has_pin?: boolean;
        share_token?: string;
      };
      if (!response.ok) throw new Error(payload.error ?? "Unable to save companion access.");
      setEnabled(Boolean(payload.companion_enabled));
      setHasPin(Boolean(payload.has_pin));
      setPin("");
      setResetConfirm(false);
      setMessage("Companion access saved.");
      await onSaved();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to save companion access.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function copyLink() {
    if (!plan.share_token) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/plan/${encodeURIComponent(plan.share_token)}`,
      );
      setMessage("Companion link copied.");
    } catch {
      setError("Copy failed. Select and copy the link manually.");
    }
  }

  return (
    <div className="plan-companion-card">
      <div>
        <p className="plan-kicker">COMPANION ACCESS</p>
        <h3>Plan together</h3>
      </div>
      <label className="plan-field">
        <span>Access</span>
        <select
          value={enabled ? "enabled" : "disabled"}
          disabled={disabled || working}
          onChange={(event) => {
            const nextEnabled = event.target.value === "enabled";
            if (nextEnabled && !hasPin) {
              setError("Set a PIN before enabling companion access.");
              return;
            }
            void update({ enabled: nextEnabled });
          }}
        >
          <option value="disabled">Disabled</option>
          <option value="enabled">Enabled with PIN</option>
        </select>
      </label>
      <div className="plan-companion-pin-row">
        <label className="plan-field">
          <span>Plan PIN</span>
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            minLength={4}
            maxLength={8}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 8))}
            placeholder="4 to 8 digits"
            autoComplete="new-password"
          />
        </label>
        <button
          className="plan-primary-button"
          type="button"
          disabled={disabled || working || pin.length < 4}
          onClick={() => void update({ enabled, pin })}
        >
          {hasPin ? "Update PIN" : "Set PIN"}
        </button>
      </div>
      {enabled && plan.share_token && (
        <div className="plan-companion-link-row">
          <code>/plan/{plan.share_token}</code>
          <button type="button" onClick={() => void copyLink()}>Copy Companion Link</button>
        </div>
      )}
      <p>Friends with this link and PIN can view the itinerary and add or edit stops without an account.</p>
      {enabled && (
        !resetConfirm ? (
          <button
            className="plan-text-button"
            type="button"
            onClick={() => setResetConfirm(true)}
          >
            Reset Link
          </button>
        ) : (
          <div className="plan-inline-confirm">
            <span>The old companion link will stop working.</span>
            <button type="button" onClick={() => void update({ enabled, regenerateToken: true })}>Reset</button>
            <button type="button" onClick={() => setResetConfirm(false)}>Cancel</button>
          </div>
        )
      )}
      {message && <p className="plan-inline-success" role="status">{message}</p>}
      {error && <p className="plan-error" role="alert">{error}</p>}
    </div>
  );
}
