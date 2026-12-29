"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import ChapterSelect from "@/components/ChapterSelect";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
import type { AccountQuotaUsage } from "@/lib/quotas";
import { loadPlanAiImportModal } from "@/lib/lazy-modals";

const PlanAiImportModal = dynamic(loadPlanAiImportModal, { ssr: false });
import { formatDateRange } from "@/lib/dates";
import { computePlanSyncDiff } from "@/lib/planSync";
import {
  buildProgressiveGeocodeQueries,
  detectExplicitCountry,
  extractCoordsFromMapsUrl,
  formatCoord,
  geocodeQueriesViaApi,
  isGoogleMapsShortUrl,
  parseCoordPair,
  resolveShortMapLinkViaApi,
} from "@/lib/planMaps";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";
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
  coords_text: string;
  latitude: number | null;
  longitude: number | null;
  notes: string;
  backup_option: string;
};

type PlanMetaDraft = {
  title: string;
  country: string;
  start_date: string;
  end_date: string;
};

type DayDraft = {
  title: string;
  plan_date: string;
  summary: string;
  night_area: string;
  stay_name: string;
  stay_map_url: string;
  stay_coords_text: string;
  stay_latitude: number | null;
  stay_longitude: number | null;
  transports: string[];
};

type WorkspaceTab = "itinerary" | "settings";

type PendingNavigation = {
  label: string;
  run: () => void;
};

const emptyStop: StopDraft = {
  start_time: "",
  title: "",
  drive_duration: "",
  address: "",
  map_url: "",
  coords_text: "",
  latitude: null,
  longitude: null,
  notes: "",
  backup_option: "",
};

const TRANSPORT_SUGGESTIONS = [
  "Flight",
  "Car Rental",
  "Train",
  "Bus",
  "Ferry",
  "Taxi / Grab",
  "Walk",
] as const;

export default function TripPlanWorkspace({
  planId,
  initialDetail,
  initialDayId,
  initialTab = "itinerary",
  displayName,
  username,
  avatarUrl,
  email,
  quota,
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
  initialDayId?: string;
  initialTab?: WorkspaceTab;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  quota?: AccountQuotaUsage | null;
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
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    companionMode ? "itinerary" : initialTab,
  );
  const [activeDayId, setActiveDayId] = useState(() => {
    if (
      initialDayId &&
      initialDetail?.days.some((day) => day.id === initialDayId)
    ) {
      return initialDayId;
    }
    return initialDetail?.days[0]?.id ?? "";
  });
  const [loading, setLoading] = useState(!initialDetail);
  const [working, setWorking] = useState(false);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [error, setError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [stopEditor, setStopEditor] = useState<{ stop: PlanStop | null } | null>(null);
  const [stopDraft, setStopDraft] = useState<StopDraft>(emptyStop);
  const [unlinkConfirm, setUnlinkConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteDayConfirm, setDeleteDayConfirm] = useState(false);
  const [linkChapterId, setLinkChapterId] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [stayExpanded, setStayExpanded] = useState(false);
  const [stayPinStatus, setStayPinStatus] = useState("");
  const [findingStayPin, setFindingStayPin] = useState(false);
  const [stopPinStatus, setStopPinStatus] = useState("");
  const [findingStopPin, setFindingStopPin] = useState(false);
  const [transportInput, setTransportInput] = useState("");
  const [pendingNav, setPendingNav] = useState<PendingNavigation | null>(null);

  const [metaDraft, setMetaDraft] = useState<PlanMetaDraft>(() =>
    initialDetail ? planToMetaDraft(initialDetail.plan) : emptyMetaDraft(),
  );
  const [dayDraft, setDayDraft] = useState<DayDraft>(() => {
    const first =
      (initialDayId
        ? initialDetail?.days.find((day) => day.id === initialDayId)
        : null) ?? initialDetail?.days[0];
    return first ? dayToDraft(first) : emptyDayDraft();
  });

  const activeDay = useMemo(
    () =>
      detail?.days.find((day) => day.id === activeDayId) ??
      detail?.days[0] ??
      null,
    [activeDayId, detail],
  );

  const previousDay = useMemo(() => {
    if (!detail || !activeDay) return null;
    return (
      detail.days.find((day) => day.day_number === activeDay.day_number - 1) ??
      null
    );
  }, [activeDay, detail]);

  const metaDirty = useMemo(() => {
    if (!detail || readOnly || companionMode) return false;
    return !metaDraftsEqual(metaDraft, planToMetaDraft(detail.plan));
  }, [companionMode, detail, metaDraft, readOnly]);

  const dayDirty = useMemo(() => {
    if (!activeDay || readOnly) return false;
    return !dayDraftsEqual(dayDraft, dayToDraft(activeDay));
  }, [activeDay, dayDraft, readOnly]);

  const hasUnsavedChanges = metaDirty || dayDirty;

  const syncDiff = useMemo(() => {
    if (!detail) return null;
    return computePlanSyncDiff(detail.plan, detail.days);
  }, [detail]);

  const applyLoadedDetail = useCallback(
    (payload: PlanDetail, preferredDayId?: string) => {
      setDetail(payload);
      setMetaDraft(planToMetaDraft(payload.plan));
      setActiveDayId((current) => {
        const candidate = preferredDayId ?? current;
        const resolved =
          payload.days.find((day) => day.id === candidate) ??
          payload.days[0] ??
          null;
        setDayDraft(resolved ? dayToDraft(resolved) : emptyDayDraft());
        return resolved?.id ?? "";
      });
    },
    [],
  );

  const reload = useCallback(
    async (preferredDayId?: string) => {
      const response = await fetch(baseApi);
      const payload = (await response.json()) as PlanDetail & { error?: string };
      if (!response.ok || !payload.plan) {
        throw new Error(payload.error ?? "Unable to load this plan.");
      }
      applyLoadedDetail(payload, preferredDayId);
      return payload;
    },
    [applyLoadedDetail, baseApi],
  );

  useEffect(() => {
    if (initialDetail) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void reload(initialDayId)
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
  }, [initialDayId, initialDetail, reload]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!pendingNav) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPendingNav(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [pendingNav]);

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
        headers:
          body === undefined
            ? undefined
            : { "Content-Type": "application/json" },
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

  async function saveDirtyDrafts(): Promise<boolean> {
    if (!detail) return true;
    if (!metaDirty && !dayDirty) return true;
    setSavingDrafts(true);
    setError("");
    setSaveNotice("");
    try {
      if (metaDirty) {
        if (!metaDraft.title.trim()) {
          throw new Error("A plan title is required.");
        }
        await action(baseApi, "PATCH", {
          title: metaDraft.title.trim(),
          country: metaDraft.country || null,
          start_date: metaDraft.start_date || null,
          end_date: metaDraft.end_date || null,
        });
      }
      if (dayDirty && activeDay) {
        if (!dayDraft.title.trim()) {
          throw new Error("A day title is required.");
        }
        await action(`${baseApi}/days/${activeDay.id}`, "PATCH", {
          title: dayDraft.title.trim(),
          plan_date: dayDraft.plan_date || null,
          summary: dayDraft.summary.trim() || null,
          night_area: dayDraft.night_area.trim() || null,
          stay_name: dayDraft.stay_name.trim() || null,
          stay_map_url: dayDraft.stay_map_url.trim() || null,
          stay_latitude: dayDraft.stay_latitude,
          stay_longitude: dayDraft.stay_longitude,
          transports: dayDraft.transports,
        });
      }
      await reload(activeDay?.id);
      setSaveNotice("Changes saved.");
      window.setTimeout(() => setSaveNotice(""), 2400);
      return true;
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save changes.",
      );
      return false;
    } finally {
      setSavingDrafts(false);
    }
  }

  function discardDirtyDrafts() {
    if (!detail) return;
    setMetaDraft(planToMetaDraft(detail.plan));
    setDayDraft(activeDay ? dayToDraft(activeDay) : emptyDayDraft());
    setTransportInput("");
    setError("");
  }

  function guardNavigation(label: string, run: () => void) {
    if (!hasUnsavedChanges) {
      run();
      return;
    }
    setPendingNav({ label, run });
  }

  function selectDay(day: PlanDay) {
    if (day.id === activeDay?.id) return;
    guardNavigation(`Day ${day.day_number}`, () => {
      setActiveDayId(day.id);
      setDayDraft(dayToDraft(day));
      setStayExpanded(false);
      setDeleteDayConfirm(false);
      setTransportInput("");
      setError("");
    });
  }

  function selectTab(nextTab: WorkspaceTab) {
    if (nextTab === activeTab) return;
    guardNavigation(
      nextTab === "settings" ? "Settings & Sharing" : "Itinerary",
      () => {
        setActiveTab(nextTab);
        setError("");
      },
    );
  }

  async function savePlanSetting(patch: Partial<Plan>) {
    try {
      await action(baseApi, "PATCH", patch);
      await reload(activeDay?.id);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Unable to save plan.",
      );
    }
  }

  async function changeLink(body: {
    chapterId?: string | null;
    createChapter?: boolean;
  }) {
    try {
      await action(`/api/plans/${planId}/link`, "PATCH", body);
      setUnlinkConfirm(false);
      setLinkChapterId("");
      setSyncStatus("");
      await reload(activeDay?.id);
    } catch (linkError) {
      setError(
        linkError instanceof Error
          ? linkError.message
          : "Unable to change link.",
      );
    }
  }

  async function addDay() {
    const executeAdd = async () => {
      try {
        const payload = await action<{ day: PlanDay }>(
          `${baseApi}/days`,
          "POST",
          {},
        );
        await reload(payload.day.id);
        setStayExpanded(false);
        setDeleteDayConfirm(false);
        setTransportInput("");
      } catch (dayError) {
        setError(
          dayError instanceof Error ? dayError.message : "Unable to add day.",
        );
      }
    };
    guardNavigation("adding a new day", () => {
      void executeAdd();
    });
  }

  async function deleteDay(dayId: string) {
    try {
      await action(`/api/plans/${planId}/days/${dayId}`, "DELETE");
      setDeleteDayConfirm(false);
      setStayExpanded(false);
      await reload();
    } catch (dayError) {
      setError(
        dayError instanceof Error ? dayError.message : "Unable to delete day.",
      );
    }
  }

  async function syncWithChapter() {
    if (syncing || !detail?.plan.chapter_id) return;
    setSyncing(true);
    setError("");
    setSyncStatus("");
    try {
      if (hasUnsavedChanges) {
        const saved = await saveDirtyDrafts();
        if (!saved) return;
      }
      const response = await fetch(`/api/plans/${planId}/sync-chapter`, {
        method: "POST",
      });
      const payload = (await response.json()) as PlanDetail & {
        error?: string;
        updatedSubchapters?: number;
        createdSubchapters?: number;
        skippedAtCap?: number;
      };
      if (!response.ok || !payload.plan) {
        throw new Error(payload.error ?? "Unable to sync with chapter.");
      }
      applyLoadedDetail(payload, activeDay?.id);
      const changed =
        (payload.updatedSubchapters ?? 0) + (payload.createdSubchapters ?? 0);
      setSyncStatus(
        changed > 0
          ? `Synced with chapter: ${payload.updatedSubchapters ?? 0} updated, ${payload.createdSubchapters ?? 0} created.${payload.skippedAtCap ? ` ${payload.skippedAtCap} skipped at the chapter limit.` : ""}`
          : `Synced with chapter (all days up to date).${payload.skippedAtCap ? ` ${payload.skippedAtCap} skipped at the chapter limit.` : ""}`,
      );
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
    const payload = {
      start_time: stopDraft.start_time,
      title: stopDraft.title,
      drive_duration: stopDraft.drive_duration,
      address: stopDraft.address,
      map_url: stopDraft.map_url,
      latitude: stopDraft.latitude,
      longitude: stopDraft.longitude,
      notes: stopDraft.notes,
      backup_option: stopDraft.backup_option,
    };
    try {
      if (stopEditor?.stop) {
        await action(
          `${baseApi}/stops/${stopEditor.stop.id}`,
          "PATCH",
          payload,
        );
      } else {
        await action(
          `${baseApi}/days/${activeDay.id}/stops`,
          "POST",
          payload,
        );
      }
      setStopEditor(null);
      setStopDraft(emptyStop);
      setStopPinStatus("");
      await reload(activeDay.id);
    } catch (stopError) {
      setError(
        stopError instanceof Error ? stopError.message : "Unable to save stop.",
      );
    }
  }

  async function handleFindStayPin() {
    const queries = buildProgressiveGeocodeQueries({
      kind: "stay",
      title: dayDraft.stay_name,
      nightArea: dayDraft.night_area,
      country: metaDraft.country,
    });
    if (queries.length === 0) {
      setStayPinStatus("Enter a stay name or area first.");
      return;
    }
    setFindingStayPin(true);
    setStayPinStatus("");
    const combinedStay = [dayDraft.stay_name, dayDraft.night_area]
      .filter(Boolean)
      .join(", ");
    const result = await geocodeQueriesViaApi(queries, {
      expectedCountry:
        detectExplicitCountry(combinedStay) ?? (metaDraft.country || null),
      isBroadStay: !/\b\d+[a-z]?\s+[a-z]/i.test(combinedStay),
    });
    setFindingStayPin(false);
    if (result) {
      const formatted = `${formatCoord(result.lat)}, ${formatCoord(result.lng)}`;
      setDayDraft((current) => ({
        ...current,
        stay_latitude: result.lat,
        stay_longitude: result.lng,
        stay_coords_text: formatted,
      }));
      setStayPinStatus("Pin found.");
    } else {
      setStayPinStatus("No pin found. Paste a Google Maps link or lat, lng.");
    }
  }

  async function handleFindStopPin() {
    const queries = buildProgressiveGeocodeQueries({
      kind: "stop",
      title: stopDraft.title,
      address: stopDraft.address,
      nightArea: dayDraft.night_area,
      country: metaDraft.country,
    });
    if (queries.length === 0) {
      setStopPinStatus("Enter a stop title or address first.");
      return;
    }
    setFindingStopPin(true);
    setStopPinStatus("");
    const combinedStop = [stopDraft.title, stopDraft.address, dayDraft.night_area]
      .filter(Boolean)
      .join(", ");
    const result = await geocodeQueriesViaApi(queries, {
      expectedCountry:
        detectExplicitCountry(combinedStop) ?? (metaDraft.country || null),
      isBroadStay: false,
    });
    setFindingStopPin(false);
    if (result) {
      const formatted = `${formatCoord(result.lat)}, ${formatCoord(result.lng)}`;
      setStopDraft((draft) => ({
        ...draft,
        latitude: result.lat,
        longitude: result.lng,
        coords_text: formatted,
      }));
      setStopPinStatus("Pin found.");
    } else {
      setStopPinStatus("No pin found. Paste a Google Maps link or lat, lng.");
    }
  }

  async function handleResolveStayShortUrl(url: string) {
    setFindingStayPin(true);
    setStayPinStatus("Resolving Google Maps link...");
    const resolved = await resolveShortMapLinkViaApi(url);
    setFindingStayPin(false);
    if (resolved) {
      const formatted = `${formatCoord(resolved.lat)}, ${formatCoord(resolved.lng)}`;
      setDayDraft((current) =>
        current.stay_map_url.trim() === url.trim()
          ? {
              ...current,
              stay_latitude: resolved.lat,
              stay_longitude: resolved.lng,
              stay_coords_text: formatted,
            }
          : current,
      );
      setStayPinStatus("Coordinates extracted from Google Maps link.");
    } else {
      setStayPinStatus("Could not extract coordinates from short link. Try Find pin or paste lat, lng.");
    }
  }

  async function handleResolveStopShortUrl(url: string) {
    setFindingStopPin(true);
    setStopPinStatus("Resolving Google Maps link...");
    const resolved = await resolveShortMapLinkViaApi(url);
    setFindingStopPin(false);
    if (resolved) {
      const formatted = `${formatCoord(resolved.lat)}, ${formatCoord(resolved.lng)}`;
      setStopDraft((draft) =>
        draft.map_url.trim() === url.trim()
          ? {
              ...draft,
              latitude: resolved.lat,
              longitude: resolved.lng,
              coords_text: formatted,
            }
          : draft,
      );
      setStopPinStatus("Coordinates extracted from Google Maps link.");
    } else {
      setStopPinStatus("Could not extract coordinates from short link. Try Find pin or paste lat, lng.");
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
      await reload(activeDay?.id);
    } catch (stopError) {
      setError(
        stopError instanceof Error ? stopError.message : "Unable to move stop.",
      );
    }
  }

  function addTransport(value: string) {
    const next = value.trim();
    if (
      !next ||
      dayDraft.transports.some(
        (item) => item.toLocaleLowerCase() === next.toLocaleLowerCase(),
      ) ||
      dayDraft.transports.length >= 10
    ) {
      return;
    }
    setDayDraft((current) => ({
      ...current,
      transports: [...current.transports, next],
    }));
    setTransportInput("");
  }

  function copyStayFromPreviousDay() {
    if (!previousDay) return;
    setDayDraft((current) => ({
      ...current,
      night_area: previousDay.night_area ?? "",
      stay_name: previousDay.stay_name ?? "",
      stay_map_url: previousDay.stay_map_url ?? "",
      stay_latitude: previousDay.stay_latitude ?? null,
      stay_longitude: previousDay.stay_longitude ?? null,
      stay_coords_text: formatCoordsInput(
        previousDay.stay_latitude,
        previousDay.stay_longitude,
      ),
    }));
    setStayExpanded(true);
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
            quota={quota}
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
  const activeStops = detail.stops.filter(
    (stop) => stop.day_id === activeDay?.id,
  );
  const staySummaryText = [
    dayDraft.night_area.trim(),
    dayDraft.stay_name.trim(),
    dayDraft.transports.join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
  const unsavedLabel =
    metaDirty && dayDirty
      ? "Unsaved plan and day edits"
      : dayDirty && activeDay
        ? `Unsaved edits on Day ${activeDay.day_number}`
        : "Unsaved plan details";

  return (
    <main className={`plan-shell ${hasUnsavedChanges ? "plan-shell-has-savebar" : ""}`}>
      {companionMode && (
        <header className="plan-companion-header">
          <span className="plan-companion-wordmark">hiplah</span>
          <div>
            <strong>{plan.title}</strong>
            <span>
              {[
                plan.country,
                formatDateRange(plan.start_date, plan.end_date, "Dates not set"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <div className="plan-companion-identity">
            <span>Editing as {companionName || "Guest"}</span>
            <button
              type="button"
              onClick={() =>
                guardNavigation("locking the plan", () => onLock?.())
              }
            >
              Lock
            </button>
          </div>
        </header>
      )}

      {!companionMode && (
        <UnifiedWorkspaceHeader
          activeModule="plan"
          title={metaDraft.title.trim() || plan.title}
          country={metaDraft.country || null}
          startDate={metaDraft.start_date || null}
          endDate={metaDraft.end_date || null}
          category={plan.linked_chapter?.category ?? null}
          links={{
            chapterId: plan.chapter_id ?? plan.linked_chapter?.id ?? null,
            planId: plan.id,
            vaultId: detail.linkedVault?.id ?? null,
            trackerId: detail.linkedFinanceTracker?.id ?? null,
          }}
          backHref={
            builder
              ? activeDay
                ? `/dashboard/plans/${planId}?day=${activeDay.id}`
                : `/dashboard/plans/${planId}`
              : "/dashboard"
          }
          backLabel={builder ? "View" : "Home"}
          ownerDisplayName={displayName}
          profileDisplayName={displayName}
          profileUsername={username}
          profileAvatarUrl={avatarUrl}
          profileEmail={email}
          profileQuota={quota}
          onNavigate={guardNavigation}
          extraActions={
            <>
              <span
                className={`unified-ws-inline-status ${hasUnsavedChanges ? "is-unsaved" : ""}`}
                role="status"
                aria-live="polite"
              >
                {savingDrafts
                  ? "Saving..."
                  : hasUnsavedChanges
                    ? "Unsaved"
                    : saveNotice || "Saved"}
                {syncDiff?.isLinked && !syncDiff.needsSync ? " · In sync" : ""}
              </span>
              {syncDiff?.isLinked && syncDiff.needsSync && (
                <button
                  type="button"
                  className="unified-ws-inline-sync-btn"
                  disabled={working || syncing || savingDrafts}
                  onClick={() => void syncWithChapter()}
                  title={syncDiff.summary}
                >
                  {syncing ? "Syncing..." : "Sync needed"}
                </button>
              )}
            </>
          }
        />
      )}

      {!readOnly && !companionMode && (
        <nav className="plan-workspace-tabs" aria-label="Plan editor sections">
          <div className="plan-workspace-tab-list" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "itinerary"}
              className={activeTab === "itinerary" ? "is-active" : ""}
              onClick={() => selectTab("itinerary")}
            >
              Itinerary
              <small>{detail.days.length}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "settings"}
              className={activeTab === "settings" ? "is-active" : ""}
              onClick={() => selectTab("settings")}
            >
              Settings &amp; Sharing
              {(metaDirty || syncDiff?.needsSync) && (
                <i className="plan-tab-dot" aria-hidden="true" />
              )}
            </button>
          </div>
          {builder && activeTab === "itinerary" && (
            <button
              type="button"
              className="plan-tab-ai-button"
              onClick={() =>
                guardNavigation("Import from AI", () => setImportOpen(true))
              }
            >
              Import from AI
            </button>
          )}
        </nav>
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
              onClick={() =>
                guardNavigation("viewing the plan", () => onFinishEditing())
              }
            >
              Done Editing
            </button>
          )}
        </section>
      )}

      {syncStatus && (
        <p className="plan-sync-status plan-workspace-sync-banner" role="status">
          {syncStatus}
        </p>
      )}

      {error && (
        <p className="plan-error plan-workspace-error" role="alert">
          {error}
        </p>
      )}

      {(activeTab === "itinerary" || companionMode || readOnly) && (
        <>
          <TripDaySwitcher
            days={detail.days}
            activeDayId={activeDay?.id ?? ""}
            onSelect={selectDay}
            onAdd={readOnly ? undefined : () => void addDay()}
          />

          {activeDay ? (
            <>
              <section className="plan-active-day">
                <div className="plan-active-day-heading">
                  <div className="plan-day-title-block">
                    <p className="plan-kicker">DAY {activeDay.day_number}</p>
                    {readOnly ? (
                      <h2>{activeDay.title || `Day ${activeDay.day_number}`}</h2>
                    ) : (
                      <input
                        type="text"
                        aria-label={`Day ${activeDay.day_number} title`}
                        maxLength={MAX_CHAPTER_TITLE_LENGTH}
                        value={dayDraft.title}
                        onChange={(event) =>
                          setDayDraft((current) => ({
                            ...current,
                            title: event.target.value,
                          }))
                        }
                        placeholder={`Day ${activeDay.day_number}`}
                      />
                    )}
                  </div>
                  {!readOnly && (
                    <div className="plan-day-header-controls">
                      <label className="plan-day-date">
                        <span>Date</span>
                        <input
                          type="date"
                          value={dayDraft.plan_date}
                          onChange={(event) =>
                            setDayDraft((current) => ({
                              ...current,
                              plan_date: event.target.value,
                            }))
                          }
                        />
                      </label>
                    </div>
                  )}
                </div>

                {!readOnly ? (
                  <label className="plan-field plan-day-summary-field">
                    <span>Short summary</span>
                    <textarea
                      rows={2}
                      value={dayDraft.summary}
                      onChange={(event) =>
                        setDayDraft((current) => ({
                          ...current,
                          summary: event.target.value,
                        }))
                      }
                      placeholder="A slow morning, then the coast."
                    />
                  </label>
                ) : (
                  activeDay.summary && (
                    <p className="plan-day-summary">{activeDay.summary}</p>
                  )
                )}

                {!readOnly && (
                  <section
                    className={`plan-stay-accordion ${stayExpanded ? "is-expanded" : ""}`}
                    aria-label="Stay and transport"
                  >
                    <div className="plan-stay-accordion-bar">
                      <button
                        type="button"
                        className="plan-stay-accordion-summary"
                        aria-expanded={stayExpanded}
                        onClick={() => setStayExpanded((current) => !current)}
                      >
                        <span className="plan-kicker">STAY &amp; TRANSPORT</span>
                        <span className="plan-stay-summary-line">
                          {staySummaryText || "No stay or transport added yet"}
                        </span>
                      </button>
                      <div className="plan-stay-accordion-actions">
                        {previousDay &&
                          (previousDay.night_area || previousDay.stay_name) && (
                            <button
                              type="button"
                              className="plan-stay-copy-button"
                              onClick={copyStayFromPreviousDay}
                            >
                              Copy from Day {previousDay.day_number}
                            </button>
                          )}
                        <button
                          type="button"
                          className="plan-stay-toggle-button"
                          aria-expanded={stayExpanded}
                          onClick={() => setStayExpanded((current) => !current)}
                        >
                          {stayExpanded ? "Done" : "Edit"}
                          <svg
                            className={stayExpanded ? "is-expanded" : ""}
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                          >
                            <path d="m4 6 4 4 4-4" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    {stayExpanded && (
                      <div className="plan-stay-accordion-body">
                        <div className="plan-night-fields">
                          <label className="plan-field">
                            <span>Area for the night</span>
                            <input
                              value={dayDraft.night_area}
                              onChange={(event) =>
                                setDayDraft((current) => ({
                                  ...current,
                                  night_area: event.target.value,
                                }))
                              }
                              placeholder="e.g. Shinjuku or Apollo Bay"
                            />
                          </label>
                          <label className="plan-field">
                            <span>Hotel / Stay</span>
                            <input
                              value={dayDraft.stay_name}
                              onChange={(event) =>
                                setDayDraft((current) => ({
                                  ...current,
                                  stay_name: event.target.value,
                                }))
                              }
                              placeholder="e.g. Park Hyatt or Coastal Airbnb"
                            />
                          </label>
                          <label className="plan-field">
                            <span>Stay map link</span>
                            <input
                              type="url"
                              value={dayDraft.stay_map_url}
                              onChange={(event) => {
                                const nextUrl = event.target.value;
                                const extracted = extractCoordsFromMapsUrl(nextUrl);
                                setDayDraft((current) => ({
                                  ...current,
                                  stay_map_url: nextUrl,
                                  ...(extracted
                                    ? {
                                        stay_latitude: extracted.lat,
                                        stay_longitude: extracted.lng,
                                        stay_coords_text: `${formatCoord(extracted.lat)}, ${formatCoord(extracted.lng)}`,
                                      }
                                    : {}),
                                }));
                                if (extracted) {
                                  setStayPinStatus("Coordinates extracted from link.");
                                } else if (isGoogleMapsShortUrl(nextUrl)) {
                                  void handleResolveStayShortUrl(nextUrl);
                                }
                              }}
                              placeholder="https://maps.google.com/..."
                            />
                          </label>
                          <div className="plan-field plan-coords-field">
                            <span>Stay pin (lat, lng)</span>
                            <div className="plan-coords-input-row">
                              <input
                                value={dayDraft.stay_coords_text}
                                onChange={(event) => {
                                  const raw = event.target.value;
                                  const parsed = parseCoordPair(raw);
                                  setDayDraft((current) => ({
                                    ...current,
                                    stay_coords_text: raw,
                                    stay_latitude: raw.trim() ? (parsed?.lat ?? current.stay_latitude) : null,
                                    stay_longitude: raw.trim() ? (parsed?.lng ?? current.stay_longitude) : null,
                                  }));
                                  if (stayPinStatus) setStayPinStatus("");
                                }}
                                placeholder="-37.81475, 144.97028"
                              />
                              <button
                                type="button"
                                className="plan-find-pin-btn"
                                disabled={findingStayPin}
                                onClick={handleFindStayPin}
                              >
                                {findingStayPin ? "Finding..." : "Find pin"}
                              </button>
                              {(dayDraft.stay_latitude !== null ||
                                dayDraft.stay_longitude !== null ||
                                dayDraft.stay_coords_text.trim() !== "") && (
                                <button
                                  type="button"
                                  className="plan-clear-pin-btn"
                                  disabled={findingStayPin}
                                  onClick={() => {
                                    setDayDraft((current) => ({
                                      ...current,
                                      stay_latitude: null,
                                      stay_longitude: null,
                                      stay_coords_text: "",
                                    }));
                                    setStayPinStatus("Pin cleared. Save to apply.");
                                  }}
                                >
                                  Clear pin
                                </button>
                              )}
                            </div>
                            {stayPinStatus && (
                              <small className="plan-coords-hint">{stayPinStatus}</small>
                            )}
                          </div>
                        </div>
                        <div className="plan-transport-builder">
                          <span className="plan-transport-label">Transport</span>
                          {dayDraft.transports.length > 0 && (
                            <div className="plan-transport-pills">
                              {dayDraft.transports.map((transport) => (
                                <span key={transport}>
                                  {transport}
                                  <button
                                    type="button"
                                    aria-label={`Remove ${transport}`}
                                    onClick={() =>
                                      setDayDraft((current) => ({
                                        ...current,
                                        transports: current.transports.filter(
                                          (item) => item !== transport,
                                        ),
                                      }))
                                    }
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="plan-transport-add">
                            <input
                              value={transportInput}
                              maxLength={80}
                              onChange={(event) =>
                                setTransportInput(event.target.value)
                              }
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
                              disabled={
                                !transportInput.trim() ||
                                dayDraft.transports.length >= 10
                              }
                              onClick={() => addTransport(transportInput)}
                            >
                              Add
                            </button>
                          </div>
                          <div className="plan-transport-suggestions">
                            {TRANSPORT_SUGGESTIONS.map((transport) => (
                              <button
                                type="button"
                                key={transport}
                                disabled={
                                  dayDraft.transports.length >= 10 ||
                                  dayDraft.transports.some(
                                    (item) =>
                                      item.toLocaleLowerCase() ===
                                      transport.toLocaleLowerCase(),
                                  )
                                }
                                onClick={() => addTransport(transport)}
                              >
                                {transport}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {!companionMode && (plan.linked_chapter || !readOnly) && (
                  <div className="plan-day-footer-bar">
                    <div className="plan-day-footer-link">
                      {plan.linked_chapter && (
                        activeDay.linked_subchapter ? (
                          <Link
                            className="plan-linked-pill"
                            href={`/dashboard/chapters/${plan.linked_chapter.id}?section=${activeDay.linked_subchapter.id}`}
                          >
                            {activeDay.linked_subchapter.photo_count > 0
                              ? `Day ${activeDay.day_number} Photos (${activeDay.linked_subchapter.photo_count}) ↗`
                              : "Open Subchapter ↗"}
                          </Link>
                        ) : !readOnly ? (
                          <button
                            type="button"
                            className="plan-linked-pill is-pending"
                            disabled={working || syncing}
                            onClick={() => void syncWithChapter()}
                          >
                            {syncing ? "Syncing..." : "Sync subchapter"}
                          </button>
                        ) : null
                      )}
                    </div>
                    {!readOnly && (
                      !deleteDayConfirm ? (
                        <button
                          className="plan-delete-day"
                          type="button"
                          onClick={() => setDeleteDayConfirm(true)}
                        >
                          Delete Day {activeDay.day_number}
                        </button>
                      ) : (
                        <div className="plan-inline-confirm plan-inline-confirm-danger">
                          <span>
                            Delete Day {activeDay.day_number} and{" "}
                            {activeStops.length === 1
                              ? "its 1 stop"
                              : `its ${activeStops.length} stops`}
                            ? Linked photo subchapters stay untouched.
                          </span>
                          <div className="plan-inline-confirm-actions">
                            <button
                              type="button"
                              className="plan-confirm-delete-btn"
                              disabled={working}
                              onClick={() => void deleteDay(activeDay.id)}
                            >
                              Delete Day {activeDay.day_number}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteDayConfirm(false)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}
              </section>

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
                    await reload(activeDay.id);
                  } catch (stopError) {
                    setError(
                      stopError instanceof Error
                        ? stopError.message
                        : "Unable to delete stop.",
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
              {!readOnly && (
                <button
                  className="plan-primary-button"
                  type="button"
                  onClick={() => void addDay()}
                >
                  + Day
                </button>
              )}
            </section>
          )}
        </>
      )}

      {!readOnly && !companionMode && activeTab === "settings" && (
        <div className="plan-settings-stack">
          <section className="plan-settings-card" aria-labelledby="plan-details-heading">
            <div className="plan-settings-card-head">
              <p className="plan-kicker">PLAN DETAILS</p>
              <h2 id="plan-details-heading">Title, country, and dates</h2>
            </div>
            <label className="plan-field">
              <span>Plan title</span>
              <input
                type="text"
                maxLength={MAX_CHAPTER_TITLE_LENGTH}
                value={metaDraft.title}
                onChange={(event) =>
                  setMetaDraft((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                placeholder="Plan title..."
              />
            </label>
            <div className="plan-settings-meta-grid">
              <CountrySelect
                value={metaDraft.country}
                onChange={(country) =>
                  setMetaDraft((current) => ({ ...current, country }))
                }
                initialFavoriteCountries={favoriteCountries}
              />
              <DateRangeSelect
                startDate={metaDraft.start_date}
                endDate={metaDraft.end_date}
                onChange={(start_date, end_date) =>
                  setMetaDraft((current) => ({
                    ...current,
                    start_date,
                    end_date,
                  }))
                }
              />
            </div>
          </section>

          <section className="plan-settings-card" aria-labelledby="plan-chapter-heading">
            <div className="plan-settings-card-head">
              <p className="plan-kicker">PHOTO CHAPTER &amp; SYNC</p>
              <h2 id="plan-chapter-heading">Connect to hiplah Chapters</h2>
            </div>

            {plan.linked_chapter ? (
              <div className="plan-linked-chapter-panel">
                <div className="plan-linked-chapter-row">
                  <div>
                    <span className="plan-link-label">Linked Chapter</span>
                    <strong>{plan.linked_chapter.title}</strong>
                    {syncDiff && (
                      <p className="plan-sync-diff-copy">{syncDiff.summary}</p>
                    )}
                  </div>
                  <div className="plan-link-actions">
                    <Link href={`/dashboard/chapters/${plan.linked_chapter.id}`}>
                      Open Chapter
                    </Link>
                    <button
                      type="button"
                      disabled={working || syncing}
                      className="plan-sync-button"
                      onClick={() => void syncWithChapter()}
                    >
                      {syncing ? "Syncing..." : "Sync with Chapter"}
                    </button>
                    {!unlinkConfirm && (
                      <button
                        type="button"
                        onClick={() => setUnlinkConfirm(true)}
                      >
                        Unlink
                      </button>
                    )}
                  </div>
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
                    <button
                      type="button"
                      onClick={() => setUnlinkConfirm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="plan-standalone-chapter-panel">
                <p>
                  Standalone plan. Link a photo chapter anytime to organize
                  photos by day under one link.
                </p>
                <div className="plan-link-actions">
                  <button
                    type="button"
                    className="plan-primary-button"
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
                    label="Or link an existing chapter"
                    placeholder="Choose a chapter"
                  />
                </div>
              </div>
            )}

            {!companionMode && (
              <>
              <div className="plan-linked-chapter-panel finance-cross-link-panel">
                <div className="plan-linked-chapter-row">
                  <div>
                    <span className="plan-link-label">hiplah Finance</span>
                    <strong>
                      {detail.linkedFinanceTracker
                        ? detail.linkedFinanceTracker.title
                        : "No expense tracker linked"}
                    </strong>
                  </div>
                  <div className="plan-link-actions">
                    {detail.linkedFinanceTracker ? (
                      <Link
                        href={`/dashboard/finance/${detail.linkedFinanceTracker.id}`}
                      >
                        Open Finance ↗
                      </Link>
                    ) : (
                      <Link href={`/dashboard/finance?linkPlan=${plan.id}`}>
                        + Create Expense Tracker
                      </Link>
                    )}
                  </div>
                </div>
              </div>
              <div className="plan-linked-chapter-panel finance-cross-link-panel">
                <div className="plan-linked-chapter-row">
                  <div>
                    <span className="plan-link-label">hiplah Vault</span>
                    <strong>
                      {detail.linkedVault
                        ? detail.linkedVault.title
                        : "No booking vault linked"}
                    </strong>
                  </div>
                  <div className="plan-link-actions">
                    {detail.linkedVault ? (
                      <Link href={`/dashboard/vault/${detail.linkedVault.id}`}>
                        Open Vault ↗
                      </Link>
                    ) : (
                      <Link href={`/dashboard/vault?linkPlan=${plan.id}`}>
                        + Create Vault
                      </Link>
                    )}
                  </div>
                </div>
              </div>
              </>
            )}

            <label className="plan-field plan-visibility-select">
              <span>Itinerary on chapter</span>
              <select
                value={plan.show_on_chapter ? "show" : "private"}
                disabled={!plan.linked_chapter || working}
                onChange={(event) =>
                  void savePlanSetting({
                    show_on_chapter: event.target.value === "show",
                  })
                }
              >
                <option value="private">Private</option>
                <option value="show">Show on chapter</option>
              </select>
              <small>
                {plan.linked_chapter
                  ? "Private hides the itinerary from chapter visitors. You can still open your plan from the chapter."
                  : "Link a photo chapter first to show this itinerary there."}
              </small>
            </label>
          </section>

          <section className="plan-settings-card" aria-labelledby="plan-companion-heading">
            <CompanionAccessCard
              plan={plan}
              onSaved={() => reload(activeDay?.id).then(() => undefined)}
              disabled={working}
            />
          </section>

          <section className="plan-settings-card plan-settings-tools-card" aria-labelledby="plan-tools-heading">
            <div className="plan-settings-card-head">
              <p className="plan-kicker">TOOLS &amp; CLEANUP</p>
              <h2 id="plan-tools-heading">Import or remove this plan</h2>
            </div>
            <div className="plan-settings-tools-row">
              {builder && (
                <button
                  type="button"
                  className="plan-quiet-button"
                  onClick={() =>
                    guardNavigation("Import from AI", () => setImportOpen(true))
                  }
                >
                  Import / Replace Days from AI
                </button>
              )}
              {!deleteConfirm ? (
                <button
                  type="button"
                  className="plan-danger-button"
                  onClick={() => setDeleteConfirm(true)}
                >
                  Delete Plan
                </button>
              ) : (
                <div className="plan-inline-confirm plan-inline-confirm-danger">
                  <span>
                    The linked Photo Chapter and its subchapters will stay
                    untouched.
                  </span>
                  <div className="plan-inline-confirm-actions">
                    <button
                      type="button"
                      className="plan-confirm-delete-btn"
                      disabled={working}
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
                      Confirm Delete Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {hasUnsavedChanges && !readOnly && (
        <div
          className="plan-sticky-save-bar"
          role="region"
          aria-label="Unsaved changes"
        >
          <span>{unsavedLabel}</span>
          <div className="plan-sticky-save-actions">
            <button
              type="button"
              disabled={savingDrafts || working}
              onClick={discardDirtyDrafts}
            >
              Discard
            </button>
            <button
              type="button"
              className="plan-primary-button"
              disabled={savingDrafts || working}
              onClick={() => void saveDirtyDrafts()}
            >
              {savingDrafts ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      )}

      {pendingNav && (
        <div
          className="plan-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingDrafts) {
              setPendingNav(null);
            }
          }}
        >
          <section
            className="plan-modal plan-unsaved-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="plan-unsaved-title"
          >
            <div className="plan-modal-header">
              <div>
                <p className="plan-kicker">UNSAVED CHANGES</p>
                <h2 id="plan-unsaved-title">Save your changes before leaving?</h2>
              </div>
              <button
                className="plan-icon-button"
                type="button"
                aria-label="Stay on current view"
                disabled={savingDrafts}
                onClick={() => setPendingNav(null)}
              >
                Close
              </button>
            </div>
            <p className="plan-unsaved-copy">
              {unsavedLabel}. Choose whether to save or discard them before
              moving to {pendingNav.label}.
            </p>
            <div className="plan-unsaved-actions">
              <button
                type="button"
                className="plan-primary-button"
                disabled={savingDrafts}
                onClick={async () => {
                  const next = pendingNav;
                  const saved = await saveDirtyDrafts();
                  setPendingNav(null);
                  if (saved) next.run();
                }}
              >
                {savingDrafts ? "Saving..." : "Save & continue"}
              </button>
              <button
                type="button"
                className="plan-danger-outline-button"
                disabled={savingDrafts}
                onClick={() => {
                  const next = pendingNav;
                  discardDirtyDrafts();
                  setPendingNav(null);
                  next.run();
                }}
              >
                Discard
              </button>
              <button
                type="button"
                disabled={savingDrafts}
                onClick={() => setPendingNav(null)}
              >
                Stay
              </button>
            </div>
          </section>
        </div>
      )}

      {stopEditor && !readOnly && (
        <div className="plan-modal-backdrop" role="presentation">
          <form
            className="plan-modal plan-stop-modal"
            aria-label={stopEditor.stop ? "Edit stop" : "Add stop"}
            onSubmit={(event) => void saveStop(event)}
          >
            <div className="plan-modal-header">
              <div>
                <p className="plan-kicker">
                  {activeDay ? `DAY ${activeDay.day_number}` : "STOP"}
                </p>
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
                    setStopDraft((draft) => ({
                      ...draft,
                      start_time: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="plan-field plan-stop-title-field">
                <span>Stop title</span>
                <input
                  required
                  value={stopDraft.title}
                  onChange={(event) =>
                    setStopDraft((draft) => ({
                      ...draft,
                      title: event.target.value,
                    }))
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
                    setStopDraft((draft) => ({
                      ...draft,
                      address: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="plan-field plan-stop-wide">
                <span>Map link</span>
                <input
                  type="url"
                  value={stopDraft.map_url}
                  onChange={(event) => {
                    const nextUrl = event.target.value;
                    const extracted = extractCoordsFromMapsUrl(nextUrl);
                    setStopDraft((draft) => ({
                      ...draft,
                      map_url: nextUrl,
                      ...(extracted
                        ? {
                            latitude: extracted.lat,
                            longitude: extracted.lng,
                            coords_text: `${formatCoord(extracted.lat)}, ${formatCoord(extracted.lng)}`,
                          }
                        : {}),
                    }));
                    if (extracted) {
                      setStopPinStatus("Coordinates extracted from link.");
                    } else if (isGoogleMapsShortUrl(nextUrl)) {
                      void handleResolveStopShortUrl(nextUrl);
                    }
                  }}
                  placeholder="https://maps.google.com/..."
                />
              </label>
              <div className="plan-field plan-stop-wide plan-coords-field">
                <span>Map pin (lat, lng)</span>
                <div className="plan-coords-input-row">
                  <input
                    value={stopDraft.coords_text}
                    onChange={(event) => {
                      const raw = event.target.value;
                      const parsed = parseCoordPair(raw);
                      setStopDraft((draft) => ({
                        ...draft,
                        coords_text: raw,
                        latitude: raw.trim() ? (parsed?.lat ?? draft.latitude) : null,
                        longitude: raw.trim() ? (parsed?.lng ?? draft.longitude) : null,
                      }));
                      if (stopPinStatus) setStopPinStatus("");
                    }}
                    placeholder="-37.81475, 144.97028"
                  />
                  <button
                    type="button"
                    className="plan-find-pin-btn"
                    disabled={findingStopPin}
                    onClick={handleFindStopPin}
                  >
                    {findingStopPin ? "Finding..." : "Find pin"}
                  </button>
                  {(stopDraft.latitude !== null ||
                    stopDraft.longitude !== null ||
                    stopDraft.coords_text.trim() !== "") && (
                    <button
                      type="button"
                      className="plan-clear-pin-btn"
                      disabled={findingStopPin}
                      onClick={() => {
                        setStopDraft((draft) => ({
                          ...draft,
                          latitude: null,
                          longitude: null,
                          coords_text: "",
                        }));
                        setStopPinStatus("Pin cleared.");
                      }}
                    >
                      Clear pin
                    </button>
                  )}
                </div>
                {stopPinStatus && (
                  <small className="plan-coords-hint">{stopPinStatus}</small>
                )}
              </div>
              <label className="plan-field plan-stop-wide">
                <span>Notes</span>
                <textarea
                  value={stopDraft.notes}
                  onChange={(event) =>
                    setStopDraft((draft) => ({
                      ...draft,
                      notes: event.target.value,
                    }))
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
              <button type="button" onClick={() => setStopEditor(null)}>
                Cancel
              </button>
              <button
                className="plan-primary-button"
                disabled={working}
                type="submit"
              >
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
            applyLoadedDetail(nextDetail, nextDetail.days[0]?.id);
            setStayExpanded(false);
            setActiveTab("itinerary");
          }}
        />
      )}
    </main>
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
  onSelect: (day: PlanDay) => void;
  onAdd?: () => void;
}) {
  return (
    <nav className="plan-day-switcher" aria-label="Plan days">
      {days.map((day) => (
        <button
          className={day.id === activeDayId ? "is-active" : ""}
          type="button"
          key={day.id}
          onClick={() => onSelect(day)}
          aria-current={day.id === activeDayId ? "step" : undefined}
        >
          <strong>Day {day.day_number}</strong>
          <span>{formatShortDate(day.plan_date)}</span>
        </button>
      ))}
      {onAdd && (
        <button className="plan-add-day" type="button" onClick={onAdd}>
          + Day
        </button>
      )}
    </nav>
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
  const [confirmingStopId, setConfirmingStopId] = useState<string | null>(null);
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
          <button
            className="plan-primary-button"
            type="button"
            onClick={onAdd}
          >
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
                      rel="noopener noreferrer"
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
                  <button type="button" onClick={() => onEdit(stop)}>
                    Edit
                  </button>
                  {confirmingStopId === stop.id ? (
                    <>
                      <button
                        type="button"
                        className="plan-stop-confirm-delete"
                        onClick={() => {
                          setConfirmingStopId(null);
                          onDelete(stop);
                        }}
                      >
                        Delete Stop
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingStopId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="plan-stop-delete-button"
                      onClick={() => setConfirmingStopId(stop.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className="plan-timeline-empty">
          <p>No stops yet. Leave room for the day, or add the first place.</p>
          {!readOnly && (
            <button
              className="plan-quiet-button"
              type="button"
              onClick={onAdd}
            >
              Add stop
            </button>
          )}
        </div>
      )}
    </section>
  );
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
  const enabled = plan.companion_enabled;
  const hasPin = Boolean(plan.has_pin);
  const [pin, setPin] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resetConfirm, setResetConfirm] = useState(false);

  async function update(
    body: Record<string, unknown>,
    successMessage: string,
  ) {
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
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to save companion access.");
      }
      setPin("");
      setResetConfirm(false);
      setMessage(successMessage);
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
      <div className="plan-companion-head">
        <div>
          <p className="plan-kicker">COMPANION ACCESS</p>
          <h2 id="plan-companion-heading">Plan together without accounts</h2>
        </div>
        <span
          className={`plan-companion-status-badge ${enabled ? "is-active" : ""}`}
        >
          {enabled ? "Active" : "Off"}
        </span>
      </div>

      <p>
        Friends with this private link and PIN can view the itinerary and add or
        edit stops without creating a hiplah account.
      </p>

      {!enabled ? (
        <div className="plan-companion-setup">
          {hasPin && (
            <div className="plan-companion-quick-enable">
              <button
                type="button"
                className="plan-primary-button"
                disabled={disabled || working}
                onClick={() =>
                  void update({ enabled: true }, "Companion access enabled.")
                }
              >
                {working ? "Enabling..." : "Enable with Saved PIN"}
              </button>
              <span>Or enter a new PIN below to enable immediately.</span>
            </div>
          )}
          <div className="plan-companion-pin-row">
            <label className="plan-field">
              <span>{hasPin ? "New PIN (optional)" : "Choose a Plan PIN"}</span>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                minLength={4}
                maxLength={8}
                value={pin}
                onChange={(event) =>
                  setPin(event.target.value.replace(/\D/g, "").slice(0, 8))
                }
                placeholder="4 to 8 digits"
                autoComplete="new-password"
              />
            </label>
            <button
              className="plan-primary-button"
              type="button"
              disabled={disabled || working || pin.length < 4}
              onClick={() =>
                void update(
                  { enabled: true, pin },
                  "Companion access enabled with PIN.",
                )
              }
            >
              {working ? "Saving..." : "Enable with PIN"}
            </button>
          </div>
        </div>
      ) : (
        <div className="plan-companion-active-controls">
          {plan.share_token && (
            <div className="plan-companion-link-row">
              <code>/plan/{plan.share_token}</code>
              <button type="button" onClick={() => void copyLink()}>
                Copy Companion Link
              </button>
            </div>
          )}
          <div className="plan-companion-pin-row">
            <label className="plan-field">
              <span>Change Plan PIN</span>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                minLength={4}
                maxLength={8}
                value={pin}
                onChange={(event) =>
                  setPin(event.target.value.replace(/\D/g, "").slice(0, 8))
                }
                placeholder="Enter 4 to 8 digits"
                autoComplete="new-password"
              />
            </label>
            <button
              className="plan-quiet-button"
              type="button"
              disabled={disabled || working || pin.length < 4}
              onClick={() =>
                void update(
                  { enabled: true, pin },
                  "PIN updated. Previous sessions were signed out.",
                )
              }
            >
              Update PIN
            </button>
          </div>
          <div className="plan-companion-footer-actions">
            {!resetConfirm ? (
              <button
                className="plan-text-button"
                type="button"
                disabled={disabled || working}
                onClick={() => setResetConfirm(true)}
              >
                Reset Link
              </button>
            ) : (
              <div className="plan-inline-confirm">
                <span>The old companion link will stop working.</span>
                <button
                  type="button"
                  disabled={disabled || working}
                  onClick={() =>
                    void update(
                      { enabled: true, regenerateToken: true },
                      "Companion link reset.",
                    )
                  }
                >
                  Reset
                </button>
                <button type="button" onClick={() => setResetConfirm(false)}>
                  Cancel
                </button>
              </div>
            )}
            <button
              className="plan-text-button"
              type="button"
              disabled={disabled || working}
              onClick={() =>
                void update(
                  { enabled: false },
                  "Companion access disabled.",
                )
              }
            >
              Disable Access
            </button>
          </div>
        </div>
      )}

      {message && (
        <p className="plan-inline-success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function emptyMetaDraft(): PlanMetaDraft {
  return { title: "", country: "", start_date: "", end_date: "" };
}

function planToMetaDraft(plan: Plan): PlanMetaDraft {
  return {
    title: plan.title,
    country: plan.country ?? "",
    start_date: plan.start_date ?? "",
    end_date: plan.end_date ?? "",
  };
}

function metaDraftsEqual(left: PlanMetaDraft, right: PlanMetaDraft) {
  return (
    left.title === right.title &&
    left.country === right.country &&
    left.start_date === right.start_date &&
    left.end_date === right.end_date
  );
}

function formatCoordsInput(
  lat: number | null | undefined,
  lng: number | null | undefined,
) {
  if (typeof lat !== "number" || typeof lng !== "number") return "";
  return `${formatCoord(lat)}, ${formatCoord(lng)}`;
}

function emptyDayDraft(): DayDraft {
  return {
    title: "",
    plan_date: "",
    summary: "",
    night_area: "",
    stay_name: "",
    stay_map_url: "",
    stay_coords_text: "",
    stay_latitude: null,
    stay_longitude: null,
    transports: [],
  };
}

function dayToDraft(day: PlanDay): DayDraft {
  return {
    title: day.title,
    plan_date: day.plan_date ?? "",
    summary: day.summary ?? "",
    night_area: day.night_area ?? "",
    stay_name: day.stay_name ?? "",
    stay_map_url: day.stay_map_url ?? "",
    stay_coords_text: formatCoordsInput(day.stay_latitude, day.stay_longitude),
    stay_latitude: day.stay_latitude ?? null,
    stay_longitude: day.stay_longitude ?? null,
    transports: [...(day.transports ?? [])],
  };
}

function dayDraftsEqual(left: DayDraft, right: DayDraft) {
  return (
    left.title === right.title &&
    left.plan_date === right.plan_date &&
    left.summary === right.summary &&
    left.night_area === right.night_area &&
    left.stay_name === right.stay_name &&
    left.stay_map_url === right.stay_map_url &&
    left.stay_latitude === right.stay_latitude &&
    left.stay_longitude === right.stay_longitude &&
    left.transports.join("\n") === right.transports.join("\n")
  );
}

function stopToDraft(stop: PlanStop): StopDraft {
  return {
    start_time: stop.start_time ?? "",
    title: stop.title,
    drive_duration: stop.drive_duration ?? "",
    address: stop.address ?? "",
    map_url: stop.map_url ?? "",
    coords_text: formatCoordsInput(stop.latitude, stop.longitude),
    latitude: stop.latitude ?? null,
    longitude: stop.longitude ?? null,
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
