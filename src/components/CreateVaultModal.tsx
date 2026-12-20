"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import type {
  VaultLinkableChapterOption,
  VaultLinkableFinanceOption,
  VaultLinkablePlanOption,
} from "@/lib/vault-types";

export type CreateVaultModalProps = {
  open: boolean;
  onClose: () => void;
  availablePlans: VaultLinkablePlanOption[];
  availableFinances: VaultLinkableFinanceOption[];
  availableChapters: VaultLinkableChapterOption[];
  favoriteCountries: string[];
  initialLinkPlanId?: string;
  initialLinkFinanceId?: string;
  initialLinkChapterId?: string;
};

export default function CreateVaultModal({
  open,
  onClose,
  availablePlans,
  availableFinances,
  availableChapters,
  favoriteCountries,
  initialLinkPlanId,
  initialLinkFinanceId,
  initialLinkChapterId,
}: CreateVaultModalProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [country, setCountry] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [planId, setPlanId] = useState(initialLinkPlanId ?? "");
  const [financeId, setFinanceId] = useState(initialLinkFinanceId ?? "");
  const [chapterId, setChapterId] = useState(initialLinkChapterId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, open, saving]);

  // Auto-fill title/country/dates & linked peers when selecting a Plan
  function handlePlanChange(nextPlanId: string) {
    setPlanId(nextPlanId);
    const plan = availablePlans.find((p) => p.id === nextPlanId);
    if (!plan) return;
    if (!title.trim()) setTitle(plan.title);
    if (!country && plan.country) setCountry(plan.country);
    if (!startDate && plan.start_date) setStartDate(plan.start_date);
    if (!endDate && plan.end_date) setEndDate(plan.end_date);
    if (!chapterId && plan.chapter_id) {
      const ch = availableChapters.find(
        (c) => c.id === plan.chapter_id && !c.linked_vault_id,
      );
      if (ch) setChapterId(ch.id);
    }
    if (!financeId) {
      const fin = availableFinances.find(
        (f) => f.plan_id === plan.id && !f.linked_vault_id,
      );
      if (fin) setFinanceId(fin.id);
    }
  }

  function handleFinanceChange(nextFinanceId: string) {
    setFinanceId(nextFinanceId);
    const fin = availableFinances.find((f) => f.id === nextFinanceId);
    if (!fin) return;
    if (!title.trim()) setTitle(fin.title);
    if (!planId && fin.plan_id) {
      const p = availablePlans.find(
        (item) => item.id === fin.plan_id && !item.linked_vault_id,
      );
      if (p) setPlanId(p.id);
    }
    if (!chapterId && fin.chapter_id) {
      const ch = availableChapters.find(
        (item) => item.id === fin.chapter_id && !item.linked_vault_id,
      );
      if (ch) setChapterId(ch.id);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      setError("Enter a title for this Vault.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          country: country || null,
          start_date: startDate || null,
          end_date: endDate || null,
          plan_id: planId || null,
          finance_tracker_id: financeId || null,
          chapter_id: chapterId || null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        vaultId?: string;
        error?: string;
      };
      if (!response.ok || !payload.vaultId) {
        throw new Error(payload.error ?? "Unable to create Vault.");
      }
      onClose();
      router.push(`/dashboard/vault/${payload.vaultId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create Vault.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  const linkablePlans = availablePlans.filter((p) => !p.linked_vault_id);
  const linkableFinances = availableFinances.filter((f) => !f.linked_vault_id);
  const linkableChapters = availableChapters.filter((c) => !c.linked_vault_id);

  return (
    <div
      className="plan-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="plan-modal vault-create-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-vault-title"
      >
        <div className="plan-modal-header">
          <div>
            <p className="plan-kicker">NEW VAULT</p>
            <h2 id="create-vault-title">Create booking vault</h2>
          </div>
          <button
            type="button"
            className="plan-icon-button"
            disabled={saving}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <form className="vault-form" onSubmit={handleSubmit}>
          <div className="vault-form-body">
            <label className="vault-field">
              <span>Vault title *</span>
              <input
                type="text"
                required
                maxLength={120}
                placeholder="e.g. Hokkaido Winter 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </label>

            <div className="vault-field-grid">
              <div className="vault-field">
                <span>Country (optional)</span>
                <CountrySelect
                  value={country}
                  onChange={setCountry}
                  initialFavoriteCountries={favoriteCountries}
                  label="Country"
                />
              </div>

              <div className="vault-field">
                <span>Dates (optional)</span>
                <DateRangeSelect
                  startDate={startDate}
                  endDate={endDate}
                  onChange={(nextStart, nextEnd) => {
                    setStartDate(nextStart);
                    setEndDate(nextEnd);
                  }}
                />
              </div>
            </div>

            <div className="vault-link-section">
              <p className="vault-section-kicker">LINK WITHIN HIPLAH (OPTIONAL)</p>
              <p className="vault-hint">
                Private links stay owner-only. Vault bookings are never shown on
                public Chapters or Plan/Finance companion links.
              </p>

              <div className="vault-field-grid">
                <label className="vault-field">
                  <span>Link to Plan</span>
                  <select
                    className="vault-select"
                    value={planId}
                    onChange={(e) => handlePlanChange(e.target.value)}
                  >
                    <option value="">None (Standalone)</option>
                    {linkablePlans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="vault-field">
                  <span>Link to Expense Tracker</span>
                  <select
                    className="vault-select"
                    value={financeId}
                    onChange={(e) => handleFinanceChange(e.target.value)}
                  >
                    <option value="">None (Standalone)</option>
                    {linkableFinances.map((fin) => (
                      <option key={fin.id} value={fin.id}>
                        {fin.title} ({fin.base_currency})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="vault-field">
                <span>Link to Photo Chapter (for private cover art)</span>
                <select
                  className="vault-select"
                  value={chapterId}
                  onChange={(e) => setChapterId(e.target.value)}
                >
                  <option value="">None</option>
                  {linkableChapters.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {error && (
              <p className="plan-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="vault-modal-actions">
            <button
              type="button"
              className="plan-secondary-button"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="plan-primary-button"
              disabled={saving}
            >
              {saving ? "Creating..." : "Create Vault"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
