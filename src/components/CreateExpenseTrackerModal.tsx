"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import ChapterSelect from "@/components/ChapterSelect";
import { SUPPORTED_CURRENCIES } from "@/lib/financeMath";
import type {
  LinkableChapterOption,
  LinkablePlanOption,
} from "@/lib/finance-types";
import type { PlanChapterSummary } from "@/lib/plan-types";

export type CreateExpenseTrackerModalProps = {
  open: boolean;
  onClose: () => void;
  defaultBaseCurrency: string;
  defaultMemberName: string;
  availablePlans: LinkablePlanOption[];
  availableChapters: LinkableChapterOption[];
  initialPlanId?: string;
  initialChapterId?: string;
};

export default function CreateExpenseTrackerModal({
  open,
  onClose,
  defaultBaseCurrency,
  defaultMemberName,
  availablePlans,
  availableChapters,
  initialPlanId,
  initialChapterId,
}: CreateExpenseTrackerModalProps) {
  const router = useRouter();
  const resolvedInitialPlan = initialPlanId
    ? availablePlans.find((p) => p.id === initialPlanId)
    : undefined;
  const resolvedInitialChapter = initialChapterId
    ? availableChapters.find((c) => c.id === initialChapterId)
    : resolvedInitialPlan?.chapter_id
      ? availableChapters.find((c) => c.id === resolvedInitialPlan.chapter_id)
      : undefined;
  const pairedPlanFromChapter =
    !resolvedInitialPlan && resolvedInitialChapter?.linked_plan_id
      ? availablePlans.find(
          (p) => p.id === resolvedInitialChapter.linked_plan_id,
        )
      : undefined;

  const [title, setTitle] = useState(
    () =>
      resolvedInitialPlan?.title ??
      resolvedInitialChapter?.title ??
      "",
  );
  const [baseCurrencyOverride, setBaseCurrencyOverride] = useState<string | null>(null);
  const baseCurrency = baseCurrencyOverride ?? defaultBaseCurrency;
  const [members, setMembers] = useState<string[]>(() =>
    defaultMemberName ? [defaultMemberName] : ["Me"],
  );
  const [newMemberInput, setNewMemberInput] = useState("");
  const [planId, setPlanId] = useState(
    () => resolvedInitialPlan?.id ?? pairedPlanFromChapter?.id ?? "",
  );
  const [chapterId, setChapterId] = useState(
    () => resolvedInitialChapter?.id ?? "",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, open, submitting]);

  if (!open) return null;

  const chapterSelectOptions: PlanChapterSummary[] = availableChapters.map(
    (c) => ({
      id: c.id,
      title: c.title,
      share_token: "",
      country: c.country,
      event_date: c.event_date,
      end_date: c.end_date,
    }),
  );

  function addMemberChip() {
    const trimmed = newMemberInput.trim().slice(0, 50);
    if (!trimmed) return;
    const exists = members.some(
      (m) => m.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
    );
    if (!exists) {
      setMembers((current) => [...current, trimmed]);
    }
    setNewMemberInput("");
  }

  function removeMemberChip(nameToRemove: string) {
    if (members.length <= 1) return;
    setMembers((current) => current.filter((m) => m !== nameToRemove));
  }

  function handlePlanSelect(nextPlanId: string) {
    setPlanId(nextPlanId);
    if (!nextPlanId) return;
    const chosenPlan = availablePlans.find((p) => p.id === nextPlanId);
    if (chosenPlan) {
      if (!title.trim()) setTitle(chosenPlan.title);
      if (
        !chapterId &&
        chosenPlan.chapter_id &&
        availableChapters.some((c) => c.id === chosenPlan.chapter_id)
      ) {
        setChapterId(chosenPlan.chapter_id);
      }
    }
  }

  function handleChapterSelect(nextChapterId: string) {
    setChapterId(nextChapterId);
    if (!nextChapterId) return;
    const chosenChapter = availableChapters.find((c) => c.id === nextChapterId);
    if (chosenChapter) {
      if (!title.trim()) setTitle(chosenChapter.title);
      if (
        !planId &&
        chosenChapter.linked_plan_id &&
        availablePlans.some((p) => p.id === chosenChapter.linked_plan_id)
      ) {
        setPlanId(chosenChapter.linked_plan_id);
      }
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const finalTitle = title.trim();
    if (!finalTitle) {
      setError("Enter a title for this expense tracker.");
      return;
    }
    const finalMembers = [...members];
    if (newMemberInput.trim()) {
      const extra = newMemberInput.trim().slice(0, 50);
      if (
        !finalMembers.some(
          (m) => m.toLocaleLowerCase() === extra.toLocaleLowerCase(),
        )
      ) {
        finalMembers.push(extra);
      }
    }
    if (finalMembers.length === 0) {
      setError("Add at least one member.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: finalTitle,
          base_currency: baseCurrency,
          memberNames: finalMembers,
          planId: planId || undefined,
          chapterId: chapterId || undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        tracker?: { id: string };
      };
      if (!response.ok || !payload.tracker?.id) {
        throw new Error(
          payload.error ?? "Unable to create expense tracker.",
        );
      }
      onClose();
      router.push(`/dashboard/finance/${payload.tracker.id}`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create expense tracker.",
      );
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-finance-tracker-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div className="finance-modal">
        <div className="finance-modal-header">
          <div>
            <p className="plan-kicker">HIPLAH FINANCE</p>
            <h2 id="create-finance-tracker-title">New Expense Tracker</h2>
          </div>
          <button
            type="button"
            className="finance-modal-close"
            aria-label="Close modal"
            disabled={submitting}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <form className="finance-modal-form" onSubmit={handleSubmit}>
          <div className="finance-modal-body">
            <div className="finance-form-field">
              <label className="finance-field-label" htmlFor="tracker-title">
                Tracker title
              </label>
              <input
                id="tracker-title"
                className="finance-input"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Kyoto Autumn Trip, Weekend Dinner"
                maxLength={100}
                autoFocus
                required
              />
            </div>

            <div className="finance-form-field">
              <label
                className="finance-field-label"
                htmlFor="tracker-base-currency"
              >
                Base currency
              </label>
              <select
                id="tracker-base-currency"
                className="finance-select"
                value={baseCurrency}
                onChange={(event) => setBaseCurrencyOverride(event.target.value)}
              >
                {SUPPORTED_CURRENCIES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.code} - {item.name}
                  </option>
                ))}
              </select>
              <small className="finance-field-hint">
                Balances and totals are settled in this currency. Expenses can
                still be added in any currency.
              </small>
            </div>

            <div className="finance-form-field">
              <label className="finance-field-label" htmlFor="tracker-member-add">
                Members ({members.length})
              </label>
              <div className="finance-chip-list">
                {members.map((member) => (
                  <span className="finance-member-chip" key={member}>
                    <span>{member}</span>
                    {members.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${member}`}
                        onClick={() => removeMemberChip(member)}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="finance-inline-add">
                <input
                  id="tracker-member-add"
                  className="finance-input"
                  type="text"
                  value={newMemberInput}
                  onChange={(event) => setNewMemberInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addMemberChip();
                    }
                  }}
                  placeholder="Add friend's name..."
                  maxLength={50}
                />
                <button
                  type="button"
                  className="finance-secondary-btn"
                  onClick={addMemberChip}
                >
                  Add
                </button>
              </div>
            </div>

            {availablePlans.length > 0 && (
              <div className="finance-form-field">
                <label className="finance-field-label" htmlFor="tracker-plan">
                  Link to Plan (optional)
                </label>
                <select
                  id="tracker-plan"
                  className="finance-select"
                  value={planId}
                  onChange={(event) => handlePlanSelect(event.target.value)}
                >
                  <option value="">None (standalone)</option>
                  {availablePlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.title}
                      {plan.country ? ` (${plan.country})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {availableChapters.length > 0 && (
              <div className="finance-form-field">
                <ChapterSelect
                  value={chapterId}
                  onChange={handleChapterSelect}
                  chapters={chapterSelectOptions}
                  label="Link to Chapter (optional)"
                  allowNone
                  noneLabel="None (standalone)"
                />
              </div>
            )}

            {error && (
              <p className="finance-form-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="finance-modal-footer">
            <button
              type="button"
              className="finance-secondary-btn"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="finance-primary-btn"
              disabled={submitting}
            >
              {submitting ? "Creating..." : "Create Expense Tracker"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
