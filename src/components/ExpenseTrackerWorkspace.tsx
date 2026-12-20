"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import ChapterSelect from "@/components/ChapterSelect";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import QuickCurrencyConverter from "@/components/QuickCurrencyConverter";
import SaveOfflineControl, {
  type LinkedOfflineTarget,
} from "@/components/SaveOfflineControl";
import type { AccountQuotaUsage } from "@/lib/quotas";
import {
  calculateSettlementSplits,
  deriveCrossRate,
  EXPENSE_CATEGORIES,
  formatMinorAmount,
  SUPPORTED_CURRENCIES,
} from "@/lib/financeMath";
import { useFinanceOffline } from "@/lib/offline/useFinanceOffline";
import {
  savePlanOfflineById,
  saveVaultOfflineById,
} from "@/lib/offline/tripOffline";
import { fetchLiveFxRates } from "@/lib/financeClientRates";
import {
  loadExpenseEntryModal,
  loadFinanceAiImportModal,
} from "@/lib/lazy-modals";
import type {
  ExpenseEntry,
  ExpenseTrackerDetail,
  LinkableChapterOption,
  LinkablePlanOption,
} from "@/lib/finance-types";
import type { ExpenseEntryPrefill } from "@/components/ExpenseEntryModal";
import type { PlanChapterSummary } from "@/lib/plan-types";

const ExpenseEntryModal = dynamic(loadExpenseEntryModal, { ssr: false });
const FinanceAiImportModal = dynamic(loadFinanceAiImportModal, { ssr: false });

type ActiveTab = "expenses" | "balances" | "settings";

export type ExpenseTrackerWorkspaceProps = {
  initialDetail: ExpenseTrackerDetail;
  linkedVault?: { id: string; title: string } | null;
  availablePlans: LinkablePlanOption[];
  availableChapters: LinkableChapterOption[];
  initialQuickConverterCurrency: string | null;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  quota?: AccountQuotaUsage | null;
};

function createSettlementTxId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `settle-${Date.now()}`;
}

export default function ExpenseTrackerWorkspace({
  initialDetail,
  linkedVault = null,
  availablePlans,
  availableChapters,
  initialQuickConverterCurrency,
  displayName,
  username,
  avatarUrl,
  email,
  quota,
}: ExpenseTrackerWorkspaceProps) {
  const router = useRouter();
  const [detail, setDetail] = useState<ExpenseTrackerDetail>(initialDetail);
  const [activeTab, setActiveTab] = useState<ActiveTab>("expenses");

  // Filters on Expenses tab
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(
    null,
  );
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  // Bulk delete entries state (owner only)
  const [selectEntriesMode, setSelectEntriesMode] = useState(false);
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(
    () => new Set(),
  );
  const lastClickedEntryIndexRef = useRef<number | null>(null);
  const [bulkDeleteEntriesOpen, setBulkDeleteEntriesOpen] = useState(false);
  const [bulkDeletingEntries, setBulkDeletingEntries] = useState(false);
  const [bulkDeleteEntriesError, setBulkDeleteEntriesError] = useState("");

  // Companion Access state
  const [companionPinInput, setCompanionPinInput] = useState("");
  const [changePinOpen, setChangePinOpen] = useState(false);
  const [confirmResetLink, setConfirmResetLink] = useState(false);
  const [companionWorking, setCompanionWorking] = useState(false);
  const [companionError, setCompanionError] = useState("");
  const [companionStatus, setCompanionStatus] = useState("");
  const [copiedCompanionLink, setCopiedCompanionLink] = useState(false);

  // Modals
  const [fxModalOpen, setFxModalOpen] = useState(false);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [aiImportMounted, setAiImportMounted] = useState(false);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryModalMounted, setEntryModalMounted] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ExpenseEntry | null>(null);
  const [entryPrefill, setEntryPrefill] = useState<ExpenseEntryPrefill | null>(
    null,
  );

  // Settlement recording
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [settlementError, setSettlementError] = useState("");

  // Settings tab state
  const [settingsTitle, setSettingsTitle] = useState(detail.tracker.title);
  const [settingsBaseCurrency, setSettingsBaseCurrency] = useState(
    detail.tracker.base_currency,
  );
  const [settingsMembers, setSettingsMembers] = useState<
    Array<{ id?: string; name: string }>
  >(() => detail.members.map((m) => ({ id: m.id, name: m.name })));
  const [newMemberName, setNewMemberName] = useState("");
  const [settingsFxRates, setSettingsFxRates] = useState<Record<string, string>>(
    () => {
      const map: Record<string, string> = {};
      for (const [code, rate] of Object.entries(detail.tracker.fx_rates)) {
        map[code] = String(rate);
      }
      return map;
    },
  );
  const [addFxCurrency, setAddFxCurrency] = useState("MYR");
  const [settingsPlanId, setSettingsPlanId] = useState(
    detail.tracker.plan_id ?? "",
  );
  const [settingsChapterId, setSettingsChapterId] = useState(
    detail.tracker.chapter_id ?? "",
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [refreshingSettingsRates, setRefreshingSettingsRates] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsError, setSettingsError] = useState("");

  // Delete tracker confirmation modal
  const [deleteTrackerModalOpen, setDeleteTrackerModalOpen] = useState(false);
  const [deletingTracker, setDeletingTracker] = useState(false);
  const [deleteTrackerError, setDeleteTrackerError] = useState("");

  const {
    online,
    savedAt: offlineSavedAt,
    savingOffline,
    outboxItems,
    syncingOutbox,
    mergedView,
    handleSaveOffline,
    handleRemoveOffline,
    queueOfflineExpense,
    discardPendingItem,
    syncNow,
  } = useFinanceOffline<ExpenseTrackerDetail>({
    scopeKey: `owner:${initialDetail.tracker.id}`,
    trackerId: initialDetail.tracker.id,
    mode: "owner",
    routeUrl: `/dashboard/finance/${initialDetail.tracker.id}`,
    refreshUrl: `/api/finance/${initialDetail.tracker.id}`,
    detail,
    onHydratedFromServer: (fresh) => setDetail(fresh),
  });

  const effectiveEntries = mergedView?.entries ?? detail.entries;
  const effectiveBalances = mergedView?.liveCalc?.balances ?? detail.balances;
  const effectiveSettlements =
    mergedView?.liveCalc?.settlements ?? detail.settlements;
  const effectiveTotalSpentMinor =
    mergedView?.liveCalc?.totalSpentMinor ?? detail.total_spent_minor;
  const pendingEntryIds = useMemo(
    () => mergedView?.pendingIds ?? new Set<string>(),
    [mergedView?.pendingIds],
  );

  const linkedOfflineTargets = useMemo<LinkedOfflineTarget[]>(() => {
    const targets: LinkedOfflineTarget[] = [];
    if (detail.linked_plan) {
      const planId = detail.linked_plan.id;
      targets.push({ label: "Plan", onSave: () => savePlanOfflineById(planId) });
    }
    if (linkedVault) {
      const vaultId = linkedVault.id;
      targets.push({
        label: "Vault",
        onSave: () => saveVaultOfflineById(vaultId),
      });
    }
    return targets;
  }, [detail.linked_plan, linkedVault]);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of detail.members) {
      map.set(member.id, member.name);
    }
    return map;
  }, [detail.members]);

  const daySpendMap = useMemo(() => {
    const map = new Map<string, number>();
    let untagged = 0;
    for (const entry of effectiveEntries) {
      if (entry.entry_type !== "expense") continue;
      if (entry.plan_day_id) {
        map.set(
          entry.plan_day_id,
          (map.get(entry.plan_day_id) ?? 0) + entry.base_amount_minor,
        );
      } else {
        untagged += entry.base_amount_minor;
      }
    }
    return { byDay: map, untagged };
  }, [effectiveEntries]);

  const filteredEntries = useMemo(() => {
    return effectiveEntries.filter((entry) => {
      if (selectedDayFilter === "untagged" && entry.plan_day_id !== null) {
        return false;
      }
      if (
        selectedDayFilter !== "all" &&
        selectedDayFilter !== "untagged" &&
        entry.plan_day_id !== selectedDayFilter
      ) {
        return false;
      }
      if (categoryFilter !== "all" && entry.category !== categoryFilter) {
        return false;
      }
      if (memberFilter !== "all") {
        const involved =
          entry.paid_by_member_id === memberFilter ||
          entry.splits.some((s) => s.member_id === memberFilter);
        if (!involved) return false;
      }
      return true;
    });
  }, [categoryFilter, effectiveEntries, memberFilter, selectedDayFilter]);

  const filteredSpendMinor = useMemo(
    () =>
      filteredEntries.reduce(
        (sum, entry) =>
          entry.entry_type === "expense" ? sum + entry.base_amount_minor : sum,
        0,
      ),
    [filteredEntries],
  );

  const chapterSelectOptions: PlanChapterSummary[] = useMemo(() => {
    const map = new Map<string, PlanChapterSummary>();
    if (detail.linked_chapter) {
      map.set(detail.linked_chapter.id, {
        id: detail.linked_chapter.id,
        title: detail.linked_chapter.title,
        share_token: detail.linked_chapter.share_token,
        country: detail.linked_chapter.country,
        event_date: detail.linked_chapter.event_date,
        end_date: detail.linked_chapter.end_date,
      });
    }
    for (const ch of availableChapters) {
      if (!map.has(ch.id)) {
        map.set(ch.id, {
          id: ch.id,
          title: ch.title,
          share_token: "",
          country: ch.country,
          event_date: ch.event_date,
          end_date: ch.end_date,
        });
      }
    }
    return Array.from(map.values());
  }, [availableChapters, detail.linked_chapter]);

  const planSelectOptions = useMemo(() => {
    const map = new Map<string, LinkablePlanOption>();
    if (detail.linked_plan) {
      map.set(detail.linked_plan.id, detail.linked_plan);
    }
    for (const p of availablePlans) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [availablePlans, detail.linked_plan]);

  function openNewExpenseModal(prefillData?: ExpenseEntryPrefill) {
    setEditingEntry(null);
    setEntryPrefill({
      ...prefillData,
      planDayId:
        prefillData?.planDayId !== undefined
          ? prefillData.planDayId
          : selectedDayFilter !== "all" && selectedDayFilter !== "untagged"
            ? selectedDayFilter
            : null,
    });
    setEntryModalMounted(true);
    setEntryModalOpen(true);
  }

  function openEditExpenseModal(entry: ExpenseEntry) {
    setEditingEntry(entry);
    setEntryPrefill(null);
    setEntryModalMounted(true);
    setEntryModalOpen(true);
  }

  async function handleDeleteEntry(entryId: string) {
    if (deletingEntryId) return;
    setDeletingEntryId(entryId);
    try {
      const response = await fetch(
        `/api/finance/${detail.tracker.id}/entries/${entryId}`,
        { method: "DELETE" },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        balances?: ExpenseTrackerDetail["balances"];
        settlements?: ExpenseTrackerDetail["settlements"];
        total_spent_minor?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete entry.");
      }
      setDetail((current) => ({
        ...current,
        entries: current.entries.filter((e) => e.id !== entryId),
        balances: payload.balances ?? current.balances,
        settlements: payload.settlements ?? current.settlements,
        total_spent_minor:
          payload.total_spent_minor ?? current.total_spent_minor,
      }));
      setConfirmDeleteEntryId(null);
    } catch {
      // keep row visible if delete failed
    } finally {
      setDeletingEntryId(null);
    }
  }

  async function handleRecordSettlement(
    fromMemberId: string,
    toMemberId: string,
    amountMinor: number,
  ) {
    const key = `${fromMemberId}:${toMemberId}:${amountMinor}`;
    if (settlingKey) return;
    setSettlingKey(key);
    setSettlementError("");
    const fromName = memberNameById.get(fromMemberId) ?? "Member";
    const toName = memberNameById.get(toMemberId) ?? "Member";

    const settlementDate = new Date().toISOString().slice(0, 10);
    const settlementTxId = createSettlementTxId();
    const settlementBody = {
      client_tx_id: settlementTxId,
      entry_type: "settlement",
      title: `${fromName} settled with ${toName}`,
      category: "Settlement",
      amount_minor: amountMinor,
      currency: detail.tracker.base_currency,
      fx_rate: 1,
      paid_by_member_id: fromMemberId,
      split_type: "settlement",
      receiver_member_id: toMemberId,
      expense_date: settlementDate,
    };

    if (!online) {
      const nowIso = new Date().toISOString();
      const res = calculateSettlementSplits(
        amountMinor,
        amountMinor,
        fromMemberId,
        toMemberId,
      );
      if ("error" in res) {
        setSettlementError(res.error);
        setSettlingKey(null);
        return;
      }
      const split = res.splits[0];
      await queueOfflineExpense({
        clientTxId: settlementTxId,
        endpointUrl: `/api/finance/${detail.tracker.id}/entries`,
        body: settlementBody,
        optimisticEntry: {
          id: `offline:${settlementTxId}`,
          tracker_id: detail.tracker.id,
          client_tx_id: settlementTxId,
          entry_type: "settlement",
          title: settlementBody.title,
          category: "Settlement",
          amount_minor: amountMinor,
          currency: detail.tracker.base_currency,
          fx_rate: 1,
          base_amount_minor: amountMinor,
          paid_by_member_id: fromMemberId,
          split_type: "settlement",
          plan_day_id: null,
          expense_date: settlementDate,
          notes: null,
          added_by: null,
          created_at: nowIso,
          updated_at: nowIso,
          splits: [
            {
              id: `offline-split:${settlementTxId}:0`,
              entry_id: `offline:${settlementTxId}`,
              member_id: split.memberId,
              share_value: null,
              amount_minor: split.amountMinor,
              base_amount_minor: split.baseAmountMinor,
            },
          ],
        },
      });
      setSettlingKey(null);
      return;
    }

    try {
      const response = await fetch(
        `/api/finance/${detail.tracker.id}/entries`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(settlementBody),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        entry?: ExpenseEntry | null;
        balances?: ExpenseTrackerDetail["balances"];
        settlements?: ExpenseTrackerDetail["settlements"];
        total_spent_minor?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to record settlement.");
      }
      setDetail((current) => ({
        ...current,
        entries: payload.entry
          ? [payload.entry, ...current.entries]
          : current.entries,
        balances: payload.balances ?? current.balances,
        settlements: payload.settlements ?? current.settlements,
        total_spent_minor:
          payload.total_spent_minor ?? current.total_spent_minor,
      }));
    } catch (err) {
      setSettlementError(
        err instanceof Error ? err.message : "Unable to record settlement.",
      );
    } finally {
      setSettlingKey(null);
    }
  }

  async function handleRefreshSettingsFxRates() {
    setRefreshingSettingsRates(true);
    const { data } = await fetchLiveFxRates(true);
    if (data?.rates) {
      setSettingsFxRates((current) => {
        const next: Record<string, string> = {};
        for (const code of Object.keys(current)) {
          const live = deriveCrossRate(data.rates, code, settingsBaseCurrency);
          next[code] = live !== null ? live.toFixed(6) : current[code];
        }
        return next;
      });
    }
    setRefreshingSettingsRates(false);
  }

  async function handleAddCustomFxCurrency() {
    if (addFxCurrency === settingsBaseCurrency) return;
    if (settingsFxRates[addFxCurrency] !== undefined) return;
    const { data } = await fetchLiveFxRates(false);
    const live = data?.rates
      ? deriveCrossRate(data.rates, addFxCurrency, settingsBaseCurrency)
      : null;
    setSettingsFxRates((current) => ({
      ...current,
      [addFxCurrency]: live !== null ? live.toFixed(6) : "1",
    }));
  }

  function handleAddSettingsMember() {
    const trimmed = newMemberName.trim().slice(0, 50);
    if (!trimmed) return;
    const exists = settingsMembers.some(
      (m) => m.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
    );
    if (!exists) {
      setSettingsMembers((current) => [...current, { name: trimmed }]);
    }
    setNewMemberName("");
  }

  async function handleSaveSettings() {
    if (savingSettings) return;
    setSavingSettings(true);
    setSettingsError("");
    setSettingsMessage("");

    const fxPayload: Record<string, number> = {};
    for (const [code, rawVal] of Object.entries(settingsFxRates)) {
      const num = Number(rawVal);
      if (Number.isFinite(num) && num > 0) {
        fxPayload[code] = num;
      }
    }

    try {
      const response = await fetch(`/api/finance/${detail.tracker.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: settingsTitle.trim(),
          base_currency: settingsBaseCurrency,
          members: settingsMembers,
          fx_rates: fxPayload,
          plan_id: settingsPlanId || null,
          chapter_id: settingsChapterId || null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as
        | ExpenseTrackerDetail
        | { error?: string };
      if (!response.ok || !("tracker" in payload)) {
        throw new Error(
          "error" in payload && payload.error
            ? payload.error
            : "Unable to save settings.",
        );
      }
      setDetail(payload);
      setSettingsTitle(payload.tracker.title);
      setSettingsBaseCurrency(payload.tracker.base_currency);
      setSettingsMembers(
        payload.members.map((m) => ({ id: m.id, name: m.name })),
      );
      setSettingsPlanId(payload.tracker.plan_id ?? "");
      setSettingsChapterId(payload.tracker.chapter_id ?? "");
      setSettingsMessage("Settings saved.");
      router.refresh();
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : "Unable to save settings.",
      );
    } finally {
      setSavingSettings(false);
    }
  }

  function exitSelectEntriesMode() {
    setSelectEntriesMode(false);
    setSelectedEntryIds(new Set());
    lastClickedEntryIndexRef.current = null;
    setBulkDeleteEntriesOpen(false);
    setBulkDeleteEntriesError("");
  }

  function handleEntryRowSelect(
    entryId: string,
    index: number,
    shiftKey: boolean,
  ) {
    setSelectedEntryIds((current) => {
      const next = new Set(current);
      if (
        shiftKey &&
        lastClickedEntryIndexRef.current !== null &&
        lastClickedEntryIndexRef.current !== index
      ) {
        const start = Math.min(lastClickedEntryIndexRef.current, index);
        const end = Math.max(lastClickedEntryIndexRef.current, index);
        const shouldSelect = !current.has(entryId);
        for (let i = start; i <= end; i += 1) {
          const id = filteredEntries[i]?.id;
          if (!id) continue;
          if (shouldSelect) next.add(id);
          else next.delete(id);
        }
      } else if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        next.add(entryId);
      }
      return next;
    });
    lastClickedEntryIndexRef.current = index;
  }

  async function confirmBulkDeleteEntries() {
    if (bulkDeletingEntries || selectedEntryIds.size === 0) return;
    setBulkDeletingEntries(true);
    setBulkDeleteEntriesError("");
    try {
      const response = await fetch(
        `/api/finance/${detail.tracker.id}/entries/bulk-delete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entryIds: [...selectedEntryIds] }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        deletedIds?: string[];
        balances?: ExpenseTrackerDetail["balances"];
        settlements?: ExpenseTrackerDetail["settlements"];
        total_spent_minor?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete selected expenses.");
      }
      const removed = new Set(payload.deletedIds ?? [...selectedEntryIds]);
      setDetail((current) => ({
        ...current,
        entries: current.entries.filter((e) => !removed.has(e.id)),
        balances: payload.balances ?? current.balances,
        settlements: payload.settlements ?? current.settlements,
        total_spent_minor:
          payload.total_spent_minor ?? current.total_spent_minor,
      }));
      exitSelectEntriesMode();
    } catch (err) {
      setBulkDeleteEntriesError(
        err instanceof Error
          ? err.message
          : "Unable to delete selected expenses.",
      );
    } finally {
      setBulkDeletingEntries(false);
    }
  }

  async function runCompanionAction(
    action: "enableWithPin" | "changePin" | "disable" | "resetLink",
    pin?: string,
  ) {
    if (companionWorking) return;
    setCompanionWorking(true);
    setCompanionError("");
    setCompanionStatus("");
    try {
      const response = await fetch(
        `/api/finance/${detail.tracker.id}/companion`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, pin }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        companion_enabled?: boolean;
        share_token?: string;
      };
      if (!response.ok || typeof payload.companion_enabled !== "boolean") {
        throw new Error(
          payload.error ?? "Unable to update companion access.",
        );
      }
      setDetail((current) => ({
        ...current,
        tracker: {
          ...current.tracker,
          companion_enabled: payload.companion_enabled ?? current.tracker.companion_enabled,
          share_token: payload.share_token ?? current.tracker.share_token,
        },
      }));
      setCompanionPinInput("");
      setChangePinOpen(false);
      setConfirmResetLink(false);
      setCompanionStatus(
        action === "enableWithPin"
          ? "Companion access enabled. Copy the link below to share."
          : action === "changePin"
            ? "PIN updated. Previous companion sessions were signed out."
            : action === "resetLink"
              ? "Link reset. Old links no longer work."
              : "Companion access disabled.",
      );
    } catch (err) {
      setCompanionError(
        err instanceof Error
          ? err.message
          : "Unable to update companion access.",
      );
    } finally {
      setCompanionWorking(false);
    }
  }

  async function handleCopyCompanionLink() {
    const url = `${window.location.origin}/finance/${detail.tracker.share_token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCompanionLink(true);
      window.setTimeout(() => setCopiedCompanionLink(false), 1800);
    } catch {
      setCompanionError("Unable to copy link. Copy it from the address bar.");
    }
  }

  async function handleDeleteTracker() {
    if (deletingTracker) return;
    setDeletingTracker(true);
    setDeleteTrackerError("");
    try {
      const response = await fetch(`/api/finance/${detail.tracker.id}`, {
        method: "DELETE",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete expense tracker.");
      }
      router.push("/dashboard/finance");
      router.refresh();
    } catch (err) {
      setDeleteTrackerError(
        err instanceof Error ? err.message : "Unable to delete expense tracker.",
      );
      setDeletingTracker(false);
    }
  }

  return (
    <main
      className={`plan-shell finance-shell ${
        selectEntriesMode ? "plan-shell-has-savebar" : ""
      }`}
    >
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
        quota={quota}
      />

      {fxModalOpen && (
        <section
          className="finance-converter-section finance-converter-top"
          aria-label="Quick currency converter"
        >
          <div className="finance-converter-top-head">
            <div className="finance-converter-top-title">
              <span className="plan-kicker">QUICK FX</span>
              <strong>Currency Converter</strong>
            </div>
            <button
              type="button"
              className="finance-text-btn"
              onClick={() => setFxModalOpen(false)}
            >
              Hide
            </button>
          </div>
          <QuickCurrencyConverter
            baseCurrency={detail.tracker.base_currency}
            initialForeignCurrency={initialQuickConverterCurrency}
            customRates={detail.tracker.fx_rates}
            compact
            onUseInExpense={(data) => {
              setFxModalOpen(false);
              openNewExpenseModal({
                amount: data.amount,
                currency: data.currency,
                fxRate: data.fxRate,
              });
            }}
          />
        </section>
      )}

      <div className="plan-option-c finance-workspace">
        <section className="plan-option-c-hero finance-hero">
          <div className="finance-hero-copy">
            <Link className="finance-back-link" href="/dashboard/finance">
              ← Finance
            </Link>
            <p className="plan-kicker">EXPENSE TRACKER</p>
            <h1>{detail.tracker.title}</h1>
            <div className="finance-hero-pills">
              <span className="finance-meta-pill">
                Base: {detail.tracker.base_currency}
              </span>
              <span className="finance-meta-pill">
                {detail.members.length}{" "}
                {detail.members.length === 1 ? "member" : "members"}
              </span>
              {detail.linked_plan && (
                <Link
                  className="finance-link-pill"
                  href={`/dashboard/plans/${detail.linked_plan.id}`}
                >
                  Plan ↗
                </Link>
              )}
              {detail.linked_chapter && (
                <Link
                  className="finance-link-pill"
                  href={`/dashboard/chapters/${detail.linked_chapter.id}`}
                >
                  Chapter ↗
                </Link>
              )}
              {linkedVault && (
                <Link
                  className="finance-link-pill"
                  href={`/dashboard/vault/${linkedVault.id}`}
                >
                  Vault ↗
                </Link>
              )}
            </div>
          </div>

          <div className="finance-hero-actions">
            <SaveOfflineControl
              savedAt={offlineSavedAt}
              online={online}
              saving={savingOffline}
              onSave={handleSaveOffline}
              onRemove={handleRemoveOffline}
              linkedTargets={linkedOfflineTargets}
            />
            <button
              type="button"
              className={`finance-secondary-btn ${fxModalOpen ? "is-active" : ""}`}
              aria-expanded={fxModalOpen}
              onClick={() => setFxModalOpen((v) => !v)}
            >
              FX
            </button>
            <button
              type="button"
              className="finance-secondary-btn"
              disabled={!online}
              title={!online ? "Reconnect to import with AI" : undefined}
              onMouseEnter={() => void loadFinanceAiImportModal()}
              onFocus={() => void loadFinanceAiImportModal()}
              onClick={() => {
                setAiImportMounted(true);
                setAiImportOpen(true);
              }}
            >
              Import AI
            </button>
            <button
              type="button"
              className="finance-primary-btn"
              onMouseEnter={() => void loadExpenseEntryModal()}
              onFocus={() => void loadExpenseEntryModal()}
              onClick={() => openNewExpenseModal()}
            >
              + Add Expense
            </button>
          </div>
        </section>

        {(!online || outboxItems.length > 0) && (
          <div className="offline-status-banner" role="status">
            <div className="offline-status-banner-copy">
              {!online ? (
                <span>
                  Offline mode
                  {offlineSavedAt
                    ? ` · Saved ${new Date(offlineSavedAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : ""}
                  {" · "}New expenses will sync when online
                </span>
              ) : (
                <span>
                  {outboxItems.length}{" "}
                  {outboxItems.length === 1
                    ? "expense waiting to sync"
                    : "expenses waiting to sync"}
                </span>
              )}
              {outboxItems.some((i) => i.status === "failed") && (
                <span className="vault-dup-flag">
                  {" "}
                  · Some items failed to sync
                </span>
              )}
            </div>
            {online && outboxItems.length > 0 && (
              <button
                type="button"
                className="plan-secondary-button vault-small-btn"
                disabled={syncingOutbox}
                onClick={() => void syncNow()}
              >
                {syncingOutbox ? "Syncing..." : "Sync now"}
              </button>
            )}
          </div>
        )}

        <nav
          className="finance-tab-bar"
          role="tablist"
          aria-label="Expense tracker views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "expenses"}
            className={activeTab === "expenses" ? "is-active" : ""}
            onClick={() => setActiveTab("expenses")}
          >
            Expenses
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "balances"}
            className={activeTab === "balances" ? "is-active" : ""}
            onClick={() => setActiveTab("balances")}
          >
            Balances
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "settings"}
            className={activeTab === "settings" ? "is-active" : ""}
            onClick={() => setActiveTab("settings")}
          >
            Settings &amp; Sharing
          </button>
        </nav>

        {activeTab === "expenses" && (
          <section className="finance-tab-panel" aria-label="Expenses">
            {detail.plan_days.length > 0 && (
              <nav
                className="plan-option-c-switcher finance-day-switcher"
                aria-label="Filter by plan day"
              >
                <button
                  type="button"
                  className={selectedDayFilter === "all" ? "is-active" : ""}
                  onClick={() => setSelectedDayFilter("all")}
                >
                  <span>All Days</span>
                  <small>
                    {formatMinorAmount(
                      effectiveTotalSpentMinor,
                      detail.tracker.base_currency,
                    )}
                  </small>
                </button>
                {detail.plan_days.map((day) => {
                  const spent = daySpendMap.byDay.get(day.id) ?? 0;
                  return (
                    <button
                      type="button"
                      key={day.id}
                      className={
                        selectedDayFilter === day.id ? "is-active" : ""
                      }
                      onClick={() => setSelectedDayFilter(day.id)}
                    >
                      <span>Day {day.day_number}</span>
                      <small>
                        {formatMinorAmount(spent, detail.tracker.base_currency)}
                      </small>
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={
                    selectedDayFilter === "untagged" ? "is-active" : ""
                  }
                  onClick={() => setSelectedDayFilter("untagged")}
                >
                  <span>Untagged</span>
                  <small>
                    {formatMinorAmount(
                      daySpendMap.untagged,
                      detail.tracker.base_currency,
                    )}
                  </small>
                </button>
              </nav>
            )}

            <div className="finance-summary-bar">
              <div className="finance-summary-left">
                <div className="finance-summary-stat">
                  <strong>
                    Total{" "}
                    {formatMinorAmount(
                      filteredSpendMinor,
                      detail.tracker.base_currency,
                    )}
                  </strong>
                  <span>
                    · {filteredEntries.length}{" "}
                    {filteredEntries.length === 1 ? "expense" : "expenses"}
                  </span>
                </div>
                {detail.entries.length > 0 && (
                  <button
                    type="button"
                    className={`bulk-select-utility-btn ${
                      selectEntriesMode ? "is-active" : ""
                    }`}
                    aria-pressed={selectEntriesMode}
                    onClick={() =>
                      selectEntriesMode
                        ? exitSelectEntriesMode()
                        : setSelectEntriesMode(true)
                    }
                  >
                    {selectEntriesMode ? "Done" : "Select"}
                  </button>
                )}
              </div>

              <div className="finance-filter-controls">
                <select
                  className="finance-select finance-filter-select"
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                >
                  <option value="all">All categories</option>
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  className="finance-select finance-filter-select"
                  aria-label="Filter by member"
                  value={memberFilter}
                  onChange={(event) => setMemberFilter(event.target.value)}
                >
                  <option value="all">All members</option>
                  {detail.members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredEntries.length > 0 ? (
              <div className="finance-entry-list">
                {filteredEntries.map((entry, index) => {
                  const payerName =
                    memberNameById.get(entry.paid_by_member_id) ?? "Member";
                  const splitSummary = formatSplitSummary(
                    entry,
                    memberNameById,
                  );
                  const isConfirming = confirmDeleteEntryId === entry.id;
                  const showForeign =
                    entry.currency !== detail.tracker.base_currency;
                  const isEntrySelected = selectedEntryIds.has(entry.id);

                  return (
                    <article
                      key={entry.id}
                      className={`finance-entry-row ${
                        entry.entry_type === "settlement" ? "is-settlement" : ""
                      } ${selectEntriesMode ? "is-selectable" : ""} ${
                        isEntrySelected ? "is-selected" : ""
                      }`}
                      role={selectEntriesMode ? "checkbox" : undefined}
                      aria-checked={
                        selectEntriesMode ? isEntrySelected : undefined
                      }
                      tabIndex={selectEntriesMode ? 0 : undefined}
                      onClick={
                        selectEntriesMode
                          ? (event) =>
                              handleEntryRowSelect(
                                entry.id,
                                index,
                                event.shiftKey,
                              )
                          : undefined
                      }
                      onKeyDown={
                        selectEntriesMode
                          ? (event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                handleEntryRowSelect(
                                  entry.id,
                                  index,
                                  event.shiftKey,
                                );
                              }
                            }
                          : undefined
                      }
                    >
                      {selectEntriesMode && (
                        <span
                          className={`finance-entry-checkbox ${
                            isEntrySelected ? "is-checked" : ""
                          }`}
                          aria-hidden="true"
                        >
                          {isEntrySelected && (
                            <svg viewBox="0 0 16 16" width="12" height="12">
                              <path
                                d="M3.5 8.5 6.5 11.5 12.5 4.5"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          )}
                        </span>
                      )}
                      <div className="finance-entry-main">
                        <div className="finance-entry-top">
                          <span className="finance-category-pill">
                            {entry.category}
                          </span>
                          {entry.expense_date && (
                            <span className="finance-entry-date">
                              {entry.expense_date}
                            </span>
                          )}
                          {entry.added_by && (
                            <span className="finance-entry-date">
                              Added by {entry.added_by}
                            </span>
                          )}
                          {pendingEntryIds.has(entry.id) && (
                            <span className="offline-pending-pill">
                              Pending sync
                            </span>
                          )}
                        </div>
                        <h3>{entry.title}</h3>
                        <p className="finance-entry-meta">
                          Paid by <strong>{payerName}</strong> · {splitSummary}
                        </p>
                        {entry.notes && (
                          <p className="finance-entry-notes">{entry.notes}</p>
                        )}
                      </div>

                      <div className="finance-entry-right">
                        <div className="finance-entry-amounts">
                          <strong>
                            {formatMinorAmount(
                              entry.base_amount_minor,
                              detail.tracker.base_currency,
                            )}
                          </strong>
                          {showForeign && (
                            <small>
                              {formatMinorAmount(
                                entry.amount_minor,
                                entry.currency,
                              )}
                            </small>
                          )}
                        </div>

                        {!selectEntriesMode && (
                          <div className="finance-entry-actions">
                            {pendingEntryIds.has(entry.id) ? (
                              <button
                                type="button"
                                className="finance-text-btn is-danger"
                                onClick={() =>
                                  entry.client_tx_id &&
                                  void discardPendingItem(entry.client_tx_id)
                                }
                              >
                                Cancel
                              </button>
                            ) : !isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  className="finance-text-btn"
                                  disabled={!online}
                                  onClick={() => openEditExpenseModal(entry)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="finance-text-btn is-danger"
                                  onClick={() =>
                                    setConfirmDeleteEntryId(entry.id)
                                  }
                                >
                                  Delete
                                </button>
                              </>
                            ) : (
                              <div className="finance-inline-confirm">
                                <button
                                  type="button"
                                  className="finance-danger-btn-sm"
                                  disabled={deletingEntryId === entry.id}
                                  onClick={() => handleDeleteEntry(entry.id)}
                                >
                                  {deletingEntryId === entry.id
                                    ? "Deleting..."
                                    : "Confirm"}
                                </button>
                                <button
                                  type="button"
                                  className="finance-text-btn"
                                  disabled={deletingEntryId === entry.id}
                                  onClick={() => setConfirmDeleteEntryId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="finance-empty-box">
                <p>No expenses recorded for this view yet.</p>
                <div className="finance-empty-actions">
                  <button
                    type="button"
                    className="finance-primary-btn"
                    onClick={() => openNewExpenseModal()}
                  >
                    + Add Expense
                  </button>
                  <button
                    type="button"
                    className="finance-secondary-btn"
                    onMouseEnter={() => void loadFinanceAiImportModal()}
                    onFocus={() => void loadFinanceAiImportModal()}
                    onClick={() => {
                      setAiImportMounted(true);
                      setAiImportOpen(true);
                    }}
                  >
                    Import from AI
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {activeTab === "balances" && (
          <section className="finance-tab-panel" aria-label="Balances">
            <div className="finance-balances-grid">
              <div className="finance-panel-card">
                <p className="plan-kicker">NET BALANCES</p>
                <h2>Member Standings</h2>
                <div className="finance-balance-list">
                  {effectiveBalances.map((item) => {
                    const name = memberNameById.get(item.memberId) ?? "Member";
                    const statusClass =
                      item.netMinor > 0
                        ? "is-owed"
                        : item.netMinor < 0
                          ? "is-owes"
                          : "is-settled";
                    const statusLabel =
                      item.netMinor > 0
                        ? "is owed"
                        : item.netMinor < 0
                          ? "owes"
                          : "settled";
                    return (
                      <div key={item.memberId} className="finance-balance-row">
                        <div>
                          <strong>{name}</strong>
                          <small>
                            Paid{" "}
                            {formatMinorAmount(
                              item.paidMinor,
                              detail.tracker.base_currency,
                            )}{" "}
                            · Share{" "}
                            {formatMinorAmount(
                              item.owedMinor,
                              detail.tracker.base_currency,
                            )}
                          </small>
                        </div>
                        <div className={`finance-balance-net ${statusClass}`}>
                          <span>{statusLabel}</span>
                          <strong>
                            {formatMinorAmount(
                              Math.abs(item.netMinor),
                              detail.tracker.base_currency,
                            )}
                          </strong>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="finance-panel-card">
                <p className="plan-kicker">SETTLE UP</p>
                <h2>Suggested Settlements</h2>
                {settlementError && (
                  <p className="finance-form-error" role="alert">
                    {settlementError}
                  </p>
                )}
                {effectiveSettlements.length > 0 ? (
                  <div className="finance-settlement-list">
                    {effectiveSettlements.map((s) => {
                      const fromName =
                        memberNameById.get(s.fromMemberId) ?? "Member";
                      const toName =
                        memberNameById.get(s.toMemberId) ?? "Member";
                      const key = `${s.fromMemberId}:${s.toMemberId}:${s.amountMinor}`;
                      return (
                        <div key={key} className="finance-settlement-row">
                          <div className="finance-settlement-copy">
                            <span>
                              <strong>{fromName}</strong> pays{" "}
                              <strong>{toName}</strong>
                            </span>
                            <strong className="finance-settlement-amount">
                              {formatMinorAmount(
                                s.amountMinor,
                                detail.tracker.base_currency,
                              )}
                            </strong>
                          </div>
                          <button
                            type="button"
                            className="finance-accent-btn-sm"
                            disabled={settlingKey !== null}
                            onClick={() =>
                              handleRecordSettlement(
                                s.fromMemberId,
                                s.toMemberId,
                                s.amountMinor,
                              )
                            }
                          >
                            {settlingKey === key
                              ? "Recording..."
                              : "Record settlement"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="finance-settled-note">
                    Everyone is settled up. No transfers needed.
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {activeTab === "settings" && (
          <section
            className="finance-tab-panel finance-settings-stack"
            aria-label="Settings and sharing"
          >
            <div className="finance-panel-card">
              <p className="plan-kicker">TRACKER DETAILS</p>
              <h2>General &amp; Members</h2>

              <div className="finance-form-row-2">
                <div className="finance-form-field">
                  <label
                    className="finance-field-label"
                    htmlFor="settings-title"
                  >
                    Tracker title
                  </label>
                  <input
                    id="settings-title"
                    className="finance-input"
                    type="text"
                    value={settingsTitle}
                    onChange={(event) => setSettingsTitle(event.target.value)}
                    maxLength={100}
                  />
                </div>

                <div className="finance-form-field">
                  <label
                    className="finance-field-label"
                    htmlFor="settings-base-currency"
                  >
                    Base currency
                  </label>
                  <select
                    id="settings-base-currency"
                    className="finance-select"
                    value={settingsBaseCurrency}
                    onChange={(event) =>
                      setSettingsBaseCurrency(event.target.value)
                    }
                  >
                    {SUPPORTED_CURRENCIES.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code} - {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="finance-form-field">
                <span className="finance-field-label">Members</span>
                <div className="finance-settings-members">
                  {settingsMembers.map((member, index) => (
                    <div
                      key={member.id ?? `new-${index}`}
                      className="finance-settings-member-row"
                    >
                      <input
                        className="finance-input"
                        type="text"
                        aria-label={`Member ${index + 1} name`}
                        value={member.name}
                        onChange={(event) => {
                          const nextVal = event.target.value;
                          setSettingsMembers((current) =>
                            current.map((item, idx) =>
                              idx === index ? { ...item, name: nextVal } : item,
                            ),
                          );
                        }}
                        maxLength={50}
                      />
                      {settingsMembers.length > 1 && (
                        <button
                          type="button"
                          className="finance-text-btn is-danger"
                          onClick={() =>
                            setSettingsMembers((current) =>
                              current.filter((_, idx) => idx !== index),
                            )
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="finance-inline-add">
                  <input
                    className="finance-input"
                    type="text"
                    value={newMemberName}
                    onChange={(event) => setNewMemberName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        handleAddSettingsMember();
                      }
                    }}
                    placeholder="Add another member..."
                    maxLength={50}
                  />
                  <button
                    type="button"
                    className="finance-secondary-btn"
                    onClick={handleAddSettingsMember}
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>

            <div className="finance-panel-card">
              <div className="finance-card-heading-row">
                <div>
                  <p className="plan-kicker">CUSTOM FX RATES</p>
                  <h2>Trip Currency Overrides</h2>
                </div>
                <button
                  type="button"
                  className="finance-secondary-btn"
                  disabled={refreshingSettingsRates}
                  onClick={handleRefreshSettingsFxRates}
                >
                  {refreshingSettingsRates
                    ? "Refreshing..."
                    : "Refresh live rates"}
                </button>
              </div>
              <p className="finance-field-hint">
                Lock custom exchange rates for this tracker (1 foreign currency
                in {settingsBaseCurrency}). Expenses without a custom override
                use live rates.
              </p>

              <div className="finance-fx-overrides-list">
                {Object.entries(settingsFxRates).map(([code, val]) => (
                  <div key={code} className="finance-fx-override-row">
                    <span>
                      1 <strong>{code}</strong> =
                    </span>
                    <input
                      className="finance-input"
                      type="text"
                      inputMode="decimal"
                      aria-label={`Rate for ${code}`}
                      value={val}
                      onChange={(event) =>
                        setSettingsFxRates((current) => ({
                          ...current,
                          [code]: event.target.value,
                        }))
                      }
                    />
                    <span>{settingsBaseCurrency}</span>
                    <button
                      type="button"
                      className="finance-text-btn is-danger"
                      onClick={() =>
                        setSettingsFxRates((current) => {
                          const next = { ...current };
                          delete next[code];
                          return next;
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div className="finance-inline-add">
                <select
                  className="finance-select"
                  aria-label="Add currency rate override"
                  value={addFxCurrency}
                  onChange={(event) => setAddFxCurrency(event.target.value)}
                >
                  {SUPPORTED_CURRENCIES.filter(
                    (c) => c.code !== settingsBaseCurrency,
                  ).map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code} - {item.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="finance-secondary-btn"
                  onClick={handleAddCustomFxCurrency}
                >
                  Add currency
                </button>
              </div>
            </div>

            <div className="finance-panel-card">
              <p className="plan-kicker">CONNECTIONS</p>
              <h2>Link Plan &amp; Chapter</h2>
              <div className="finance-form-row-2">
                <div className="finance-form-field">
                  <label
                    className="finance-field-label"
                    htmlFor="settings-plan"
                  >
                    Linked Plan
                  </label>
                  <select
                    id="settings-plan"
                    className="finance-select"
                    value={settingsPlanId}
                    onChange={(event) => setSettingsPlanId(event.target.value)}
                  >
                    <option value="">None (standalone)</option>
                    {planSelectOptions.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.title}
                        {plan.country ? ` (${plan.country})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="finance-form-field">
                  <ChapterSelect
                    value={settingsChapterId}
                    onChange={setSettingsChapterId}
                    chapters={chapterSelectOptions}
                    label="Linked Chapter"
                    allowNone
                    noneLabel="None (standalone)"
                  />
                </div>
              </div>
              <div
                className="plan-linked-chapter-panel finance-cross-link-panel"
                style={{ marginTop: 14 }}
              >
                <div className="plan-linked-chapter-row">
                  <div>
                    <span className="plan-link-label">hiplah Vault</span>
                    <strong>
                      {linkedVault
                        ? linkedVault.title
                        : "No booking vault linked"}
                    </strong>
                  </div>
                  <div className="plan-link-actions">
                    {linkedVault ? (
                      <Link href={`/dashboard/vault/${linkedVault.id}`}>
                        Open Vault ↗
                      </Link>
                    ) : (
                      <Link
                        href={`/dashboard/vault?linkTracker=${detail.tracker.id}`}
                      >
                        + Create Vault
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="finance-panel-card finance-companion-card">
              <div className="finance-card-heading-row">
                <div>
                  <p className="plan-kicker">SHARING</p>
                  <h2>Companion Access</h2>
                </div>
                <span
                  className={
                    detail.tracker.companion_enabled
                      ? "plan-status-linked"
                      : "plan-status"
                  }
                >
                  {detail.tracker.companion_enabled ? "Enabled" : "Off"}
                </span>
              </div>
              <p className="finance-field-hint">
                Share a private PIN-protected link so trip members can log
                expenses and view balances without an account. Expense trackers
                are never shown on public Chapters.
              </p>

              {!detail.tracker.companion_enabled ? (
                <div className="finance-companion-enable-row">
                  <input
                    className="finance-input finance-pin-input"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={8}
                    aria-label="Companion PIN (4 to 8 digits)"
                    placeholder="4-8 digit PIN"
                    value={companionPinInput}
                    onChange={(event) =>
                      setCompanionPinInput(
                        event.target.value.replace(/\D/g, "").slice(0, 8),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="finance-primary-btn"
                    disabled={companionWorking || companionPinInput.length < 4}
                    onClick={() =>
                      void runCompanionAction(
                        "enableWithPin",
                        companionPinInput,
                      )
                    }
                  >
                    {companionWorking ? "Enabling..." : "Enable with PIN"}
                  </button>
                </div>
              ) : (
                <div className="finance-companion-active">
                  <div className="finance-companion-actions-row">
                    <button
                      type="button"
                      className="finance-primary-btn"
                      onClick={() => void handleCopyCompanionLink()}
                    >
                      {copiedCompanionLink ? "Link Copied" : "Copy Link"}
                    </button>
                    <button
                      type="button"
                      className="finance-secondary-btn"
                      disabled={companionWorking}
                      onClick={() => {
                        setChangePinOpen((v) => !v);
                        setConfirmResetLink(false);
                      }}
                    >
                      {changePinOpen ? "Cancel PIN" : "Change PIN"}
                    </button>
                    <button
                      type="button"
                      className="finance-secondary-btn"
                      disabled={companionWorking}
                      onClick={() => {
                        setConfirmResetLink((v) => !v);
                        setChangePinOpen(false);
                      }}
                    >
                      Reset Link
                    </button>
                    <button
                      type="button"
                      className="finance-danger-btn"
                      disabled={companionWorking}
                      onClick={() => void runCompanionAction("disable")}
                    >
                      Disable
                    </button>
                  </div>

                  {changePinOpen && (
                    <div className="finance-companion-enable-row">
                      <input
                        className="finance-input finance-pin-input"
                        type="password"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={8}
                        aria-label="New companion PIN"
                        placeholder="New 4-8 digit PIN"
                        value={companionPinInput}
                        onChange={(event) =>
                          setCompanionPinInput(
                            event.target.value.replace(/\D/g, "").slice(0, 8),
                          )
                        }
                      />
                      <button
                        type="button"
                        className="finance-primary-btn"
                        disabled={
                          companionWorking || companionPinInput.length < 4
                        }
                        onClick={() =>
                          void runCompanionAction(
                            "changePin",
                            companionPinInput,
                          )
                        }
                      >
                        {companionWorking ? "Updating..." : "Save PIN"}
                      </button>
                    </div>
                  )}

                  {confirmResetLink && (
                    <div className="finance-companion-reset-confirm">
                      <span>
                        Resetting generates a new link. Old links stop working
                        immediately.
                      </span>
                      <div className="finance-inline-confirm">
                        <button
                          type="button"
                          className="finance-danger-btn-sm"
                          disabled={companionWorking}
                          onClick={() => void runCompanionAction("resetLink")}
                        >
                          {companionWorking ? "Resetting..." : "Confirm Reset"}
                        </button>
                        <button
                          type="button"
                          className="finance-text-btn"
                          disabled={companionWorking}
                          onClick={() => setConfirmResetLink(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {companionError && (
                <p className="finance-form-error" role="alert">
                  {companionError}
                </p>
              )}
              {companionStatus && (
                <p className="finance-form-success" role="status">
                  {companionStatus}
                </p>
              )}
            </div>

            {settingsError && (
              <p className="finance-form-error" role="alert">
                {settingsError}
              </p>
            )}
            {settingsMessage && (
              <p className="finance-form-success" role="status">
                {settingsMessage}
              </p>
            )}

            <div className="finance-settings-footer">
              <button
                type="button"
                className="finance-danger-btn"
                onClick={() => setDeleteTrackerModalOpen(true)}
              >
                Delete Expense Tracker
              </button>
              <button
                type="button"
                className="finance-primary-btn"
                disabled={savingSettings}
                onClick={handleSaveSettings}
              >
                {savingSettings ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </section>
        )}
      </div>

      {selectEntriesMode && activeTab === "expenses" && (
        <BulkActionBar
          selectedCount={selectedEntryIds.size}
          totalCount={filteredEntries.length}
          entityLabel="expenses"
          busy={bulkDeletingEntries}
          onSelectAll={() =>
            setSelectedEntryIds(new Set(filteredEntries.map((e) => e.id)))
          }
          onClear={() => setSelectedEntryIds(new Set())}
          onCancel={exitSelectEntriesMode}
          onDelete={() => {
            setBulkDeleteEntriesError("");
            setBulkDeleteEntriesOpen(true);
          }}
        />
      )}

      <BulkDeleteConfirmModal
        isOpen={bulkDeleteEntriesOpen}
        title={`Delete ${selectedEntryIds.size} ${
          selectedEntryIds.size === 1 ? "expense" : "expenses"
        }?`}
        impactSummary={`Delete ${selectedEntryIds.size} ${
          selectedEntryIds.size === 1 ? "expense" : "expenses"
        }? Balances will recalculate automatically.`}
        confirmLabel={`Delete ${selectedEntryIds.size} ${
          selectedEntryIds.size === 1 ? "expense" : "expenses"
        }`}
        deleting={bulkDeletingEntries}
        error={bulkDeleteEntriesError}
        onCancel={() => {
          if (!bulkDeletingEntries) setBulkDeleteEntriesOpen(false);
        }}
        onConfirm={() => void confirmBulkDeleteEntries()}
      />

      {aiImportMounted && aiImportOpen && (
        <FinanceAiImportModal
          open={aiImportOpen}
          onClose={() => setAiImportOpen(false)}
          trackerId={detail.tracker.id}
          baseCurrency={detail.tracker.base_currency}
          customRates={detail.tracker.fx_rates}
          members={detail.members}
          planDays={detail.plan_days}
          existingEntries={detail.entries}
          onImported={({
            entries,
            balances,
            settlements,
            total_spent_minor,
          }) => {
            setDetail((current) => ({
              ...current,
              entries,
              balances,
              settlements,
              total_spent_minor,
            }));
          }}
        />
      )}

      {entryModalMounted && entryModalOpen && (
        <ExpenseEntryModal
          key={editingEntry?.id ?? `new-${entryPrefill?.currency ?? "base"}`}
          open={entryModalOpen}
          onClose={() => setEntryModalOpen(false)}
          trackerId={detail.tracker.id}
          baseCurrency={detail.tracker.base_currency}
          customRates={detail.tracker.fx_rates}
          members={detail.members}
          planDays={detail.plan_days}
          initialForeignCurrency={initialQuickConverterCurrency}
          editingEntry={editingEntry}
          prefill={entryPrefill}
          onSaved={({ entry, balances, settlements, total_spent_minor, isEdit }) => {
            setDetail((current) => {
              let nextEntries = current.entries;
              if (entry) {
                nextEntries = isEdit
                  ? current.entries.map((e) => (e.id === entry.id ? entry : e))
                  : [entry, ...current.entries];
              }
              return {
                ...current,
                entries: nextEntries,
                balances,
                settlements,
                total_spent_minor,
              };
            });
          }}
          onQueueOffline={queueOfflineExpense}
        />
      )}

      {deleteTrackerModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-tracker-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !deletingTracker) {
              setDeleteTrackerModalOpen(false);
            }
          }}
        >
          <div className="finance-modal finance-confirm-modal">
            <div className="finance-modal-header">
              <div>
                <p className="plan-kicker">CONFIRM DELETE</p>
                <h2 id="delete-tracker-title">Delete Expense Tracker?</h2>
              </div>
              <button
                type="button"
                className="finance-modal-close"
                aria-label="Close"
                disabled={deletingTracker}
                onClick={() => setDeleteTrackerModalOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="finance-modal-body">
              <p>
                This permanently deletes <strong>{detail.tracker.title}</strong>{" "}
                and all {detail.entries.length} recorded{" "}
                {detail.entries.length === 1 ? "entry" : "entries"}.
              </p>
              <p className="finance-field-hint">
                Any linked Plan and Chapter will remain completely untouched.
              </p>
              {deleteTrackerError && (
                <p className="finance-form-error" role="alert">
                  {deleteTrackerError}
                </p>
              )}
            </div>
            <div className="finance-modal-footer">
              <button
                type="button"
                className="finance-secondary-btn"
                disabled={deletingTracker}
                onClick={() => setDeleteTrackerModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="finance-danger-btn"
                disabled={deletingTracker}
                onClick={handleDeleteTracker}
              >
                {deletingTracker ? "Deleting..." : "Delete Tracker"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function formatSplitSummary(
  entry: ExpenseEntry,
  memberNameById: Map<string, string>,
): string {
  if (entry.entry_type === "settlement") {
    const receiverId = entry.splits[0]?.member_id;
    const receiverName = receiverId
      ? (memberNameById.get(receiverId) ?? "Member")
      : "Member";
    return `Settlement to ${receiverName}`;
  }
  if (entry.split_type === "equal") {
    const count = entry.splits.length;
    return count === 1
      ? `For ${memberNameById.get(entry.splits[0].member_id) ?? "1 member"}`
      : `Split ${count} ways`;
  }
  if (entry.split_type === "exact") {
    return `Exact split (${entry.splits.length})`;
  }
  return `Share split (${entry.splits.length})`;
}
