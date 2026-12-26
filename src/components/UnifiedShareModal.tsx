"use client";

import { useEffect, useState } from "react";
import type { WorkspaceLinks } from "@/components/UnifiedWorkspaceHeader";
import type { ChapterVisibility } from "@/types/database";

type ShareState = {
  journal: {
    id: string;
    title: string;
    share_token: string;
    visibility: ChapterVisibility;
    allow_downloads: boolean;
  } | null;
  companion: {
    id: string;
    token: string;
    is_enabled: boolean;
    share_plan: boolean;
    share_finance: boolean;
    share_vault: boolean;
    has_pin: boolean;
  } | null;
  companionNeedsSync?: boolean;
  singleModuleLinks: {
    plan: { id: string; share_token: string; companion_enabled: boolean } | null;
    finance: { id: string; share_token: string; companion_enabled: boolean } | null;
    vault: { id: string; share_token: string; companion_enabled: boolean } | null;
  };
};

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    el.remove();
    return ok;
  }
}

export default function UnifiedShareModal({
  title,
  links,
  defaultChapterView = "gallery",
  onClose,
}: {
  title: string;
  links: WorkspaceLinks;
  defaultChapterView?: "gallery" | "book";
  onClose: () => void;
}) {
  const [state, setState] = useState<ShareState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [chapterView, setChapterView] = useState<"gallery" | "book">(
    defaultChapterView,
  );
  const [pinEditorOpen, setPinEditorOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState("");
  const [singleLinksOpen, setSingleLinksOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (links.chapterId) params.set("chapterId", links.chapterId);
    if (links.planId) params.set("planId", links.planId);
    if (links.vaultId) params.set("vaultId", links.vaultId);
    if (links.trackerId) params.set("trackerId", links.trackerId);

    void fetch(`/api/dashboard/share?${params.toString()}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as ShareState & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Unable to load sharing settings.");
        }
        if (active) setState(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load sharing settings.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [links.chapterId, links.planId, links.trackerId, links.vaultId]);

  async function flashCopy(key: string, url: string) {
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 2000);
    }
  }

  async function patchJournal(updates: {
    visibility?: ChapterVisibility;
    allowDownloads?: boolean;
  }) {
    if (!state?.journal || saving) return;
    setSaving(true);
    setError("");
    const previous = state.journal;
    setState((curr) =>
      curr?.journal
        ? {
            ...curr,
            journal: {
              ...curr.journal,
              visibility: updates.visibility ?? curr.journal.visibility,
              allow_downloads:
                updates.allowDownloads ?? curr.journal.allow_downloads,
            },
          }
        : curr,
    );
    try {
      const res = await fetch("/api/dashboard/share", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterId: previous.id,
          ...updates,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Unable to update chapter settings.");
      }
    } catch (err) {
      setState((curr) => (curr ? { ...curr, journal: previous } : curr));
      setError(
        err instanceof Error ? err.message : "Unable to update chapter.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function createOrSyncCompanionLink() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterId: links.chapterId ?? null,
          planId: links.planId ?? null,
          vaultId: links.vaultId ?? null,
          trackerId: links.trackerId ?? null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        companion?: ShareState["companion"];
        companionNeedsSync?: boolean;
      };
      if (!res.ok || !data.companion) {
        throw new Error(data.error ?? "Unable to create companion link.");
      }
      setState((curr) =>
        curr
          ? {
              ...curr,
              companion: data.companion!,
              companionNeedsSync: Boolean(data.companionNeedsSync),
            }
          : curr,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create companion link.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function patchCompanion(updates: {
    isEnabled?: boolean;
    sharePlan?: boolean;
    shareFinance?: boolean;
    shareVault?: boolean;
    pin?: string;
    clearPin?: boolean;
    resetToken?: boolean;
  }) {
    if (!state?.companion || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/share", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          linkId: state.companion.id,
          ...updates,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        companion?: ShareState["companion"];
      };
      if (!res.ok || !data.companion) {
        throw new Error(data.error ?? "Unable to update companion link.");
      }
      setState((curr) =>
        curr ? { ...curr, companion: data.companion! } : curr,
      );
      if (updates.pin || updates.clearPin) {
        setPinDraft("");
        setPinEditorOpen(false);
      }
      if (updates.resetToken) {
        setConfirmResetOpen(false);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update companion link.",
      );
    } finally {
      setSaving(false);
    }
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const galleryUrl = state?.journal
    ? `${origin}/c/${state.journal.share_token}`
    : "";
  const bookUrl = state?.journal
    ? `${origin}/c/${state.journal.share_token}?view=book`
    : "";
  const activeJournalUrl = chapterView === "book" ? bookUrl : galleryUrl;
  const companionUrl = state?.companion
    ? `${origin}/trip/${state.companion.token}`
    : "";

  const hasSingleLinks = Boolean(
    state?.singleModuleLinks.plan ||
      state?.singleModuleLinks.finance ||
      state?.singleModuleLinks.vault,
  );
  const hasCompanionTools = Boolean(
    links.planId || links.vaultId || links.trackerId,
  );

  return (
    <div
      className="plan-modal-backdrop plan-create-unified-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="plan-modal plan-create-unified-modal unified-share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unified-share-title"
      >
        <div className="plan-create-modal-sticky-head">
          <div className="plan-modal-header">
            <div>
              <p className="plan-kicker">SHARE</p>
              <h2 id="unified-share-title">{title.trim() || "Share trip"}</h2>
            </div>
            <button
              className="plan-icon-button"
              type="button"
              aria-label="Close share dialog"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>

        <div className="plan-create-modal-body unified-share-body">
          {loading ? (
            <p className="unified-share-loading">Loading sharing controls...</p>
          ) : (
            <>
              {error && (
                <p className="plan-error" role="alert">
                  {error}
                </p>
              )}

              {/* Card 1: Chapter Link (Media Archive Only) */}
              {state?.journal && (
                <section
                  className="unified-share-card"
                  aria-labelledby="share-card-chapter"
                >
                  <div className="unified-share-card-head">
                    <div>
                      <span className="plan-kicker">MEDIA ARCHIVE ONLY</span>
                      <h3 id="share-card-chapter">Chapter Link</h3>
                    </div>
                  </div>
                  <p className="unified-share-privacy-note">
                    Shares only your Chapter (photos, videos, subchapters, Book
                    Mode). Never includes Plan, Vault, or Finance.
                  </p>

                  <div className="unified-share-controls-grid">
                    <label className="plan-field plan-visibility-select">
                      <span>Visibility</span>
                      <select
                        value={state.journal.visibility}
                        disabled={saving}
                        onChange={(event) =>
                          void patchJournal({
                            visibility: event.target.value as ChapterVisibility,
                          })
                        }
                      >
                        <option value="private">Private</option>
                        <option value="shareable">Link-only</option>
                        <option value="profile">On Profile</option>
                      </select>
                    </label>

                    <label className="plan-field plan-visibility-select">
                      <span>Downloads</span>
                      <select
                        value={String(state.journal.allow_downloads)}
                        disabled={saving}
                        onChange={(event) =>
                          void patchJournal({
                            allowDownloads: event.target.value === "true",
                          })
                        }
                      >
                        <option value="true">Everyone</option>
                        <option value="false">Only me</option>
                      </select>
                    </label>
                  </div>

                  <div className="unified-share-view-block">
                    <div className="unified-share-view-row">
                      <span className="unified-share-view-label">
                        Opening view
                      </span>
                      <div
                        className="viewer-mode-toggle unified-share-mode-toggle"
                        role="tablist"
                        aria-label="Chapter share link view"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={chapterView === "gallery"}
                          className={
                            chapterView === "gallery" ? "is-active" : undefined
                          }
                          onClick={() => setChapterView("gallery")}
                        >
                          Gallery
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={chapterView === "book"}
                          className={
                            chapterView === "book" ? "is-active" : undefined
                          }
                          onClick={() => setChapterView("book")}
                        >
                          Book
                        </button>
                      </div>
                    </div>
                    <code className="unified-share-url-preview">
                      {activeJournalUrl}
                    </code>
                  </div>

                  <div className="unified-share-action-row">
                    <button
                      type="button"
                      className={
                        chapterView === "gallery"
                          ? "plan-primary-button"
                          : "plan-secondary-button"
                      }
                      disabled={state.journal.visibility === "private"}
                      title={
                        state.journal.visibility === "private"
                          ? "Switch visibility to Link-only or On Profile to share"
                          : undefined
                      }
                      onClick={() => {
                        setChapterView("gallery");
                        void flashCopy("journal-gallery", galleryUrl);
                      }}
                    >
                      {copiedKey === "journal-gallery"
                        ? "Copied Gallery Link"
                        : "Copy Gallery Link"}
                    </button>
                    <button
                      type="button"
                      className={
                        chapterView === "book"
                          ? "plan-primary-button"
                          : "plan-secondary-button"
                      }
                      disabled={state.journal.visibility === "private"}
                      title={
                        state.journal.visibility === "private"
                          ? "Switch visibility to Link-only or On Profile to share"
                          : undefined
                      }
                      onClick={() => {
                        setChapterView("book");
                        void flashCopy("journal-book", bookUrl);
                      }}
                    >
                      {copiedKey === "journal-book"
                        ? "Copied Book Link"
                        : "Copy Book Link"}
                    </button>
                    {state.journal.visibility === "private" && (
                      <span className="unified-share-hint">
                        Set visibility to Link-only or On Profile to share.
                      </span>
                    )}
                  </div>
                </section>
              )}

              {/* Card 2: Companion Trip Link (Travel Buddies) */}
              {hasCompanionTools && (
                <section
                  className="unified-share-card"
                  aria-labelledby="share-card-companion"
                >
                  <div className="unified-share-card-head">
                    <div>
                      <span className="plan-kicker">TRAVEL BUDDIES</span>
                      <h3 id="share-card-companion">Companion Trip Link</h3>
                    </div>
                    {state?.companion && (
                      <label className="unified-share-switch">
                        <input
                          type="checkbox"
                          checked={state.companion.is_enabled}
                          disabled={saving}
                          onChange={(event) =>
                            void patchCompanion({
                              isEnabled: event.target.checked,
                            })
                          }
                        />
                        <span>
                          {state.companion.is_enabled ? "Active" : "Paused"}
                        </span>
                      </label>
                    )}
                  </div>

                  {!state?.companion ? (
                    <>
                      <p className="unified-share-privacy-note">
                        Create one link to share your Plan, Vault (shared
                        bookings only), or Finance tracker with travel buddies.
                      </p>
                      <div className="unified-share-action-row">
                        <button
                          type="button"
                          className="plan-primary-button"
                          disabled={saving}
                          onClick={() => void createOrSyncCompanionLink()}
                        >
                          {saving ? "Creating..." : "Create Companion Link"}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {state.companionNeedsSync && (
                        <div className="unified-share-action-row">
                          <span className="unified-share-hint">
                            New trip modules are ready to add to this link.
                          </span>
                          <button
                            type="button"
                            className="unified-share-pill-btn"
                            disabled={saving}
                            onClick={() => void createOrSyncCompanionLink()}
                          >
                            {saving ? "Syncing..." : "Sync modules"}
                          </button>
                        </div>
                      )}

                      <div className="unified-trip-checkboxes">
                    {links.planId && (
                      <label className="unified-trip-check">
                        <input
                          type="checkbox"
                          checked={state.companion.share_plan}
                          disabled={saving}
                          onChange={(event) =>
                            void patchCompanion({
                              sharePlan: event.target.checked,
                            })
                          }
                        />
                        <span>
                          <strong>Plan</strong>
                          <small>Day-by-day itinerary</small>
                        </span>
                      </label>
                    )}

                    {links.vaultId && (
                      <label className="unified-trip-check">
                        <input
                          type="checkbox"
                          checked={state.companion.share_vault}
                          disabled={saving}
                          onChange={(event) =>
                            void patchCompanion({
                              shareVault: event.target.checked,
                            })
                          }
                        />
                        <span>
                          <strong>Vault</strong>
                          <small>
                            Shared bookings only (Personal bookings &amp; Drop
                            Box stay private)
                          </small>
                        </span>
                      </label>
                    )}

                    {links.trackerId && (
                      <label className="unified-trip-check">
                        <input
                          type="checkbox"
                          checked={state.companion.share_finance}
                          disabled={saving}
                          onChange={(event) =>
                            void patchCompanion({
                              shareFinance: event.target.checked,
                            })
                          }
                        />
                        <span>
                          <strong>Finance</strong>
                          <small>Shared expense tracker</small>
                        </span>
                      </label>
                    )}
                  </div>

                  <div className="unified-share-pin-row">
                    <div className="unified-share-pin-status">
                      <span>PIN protection</span>
                      <strong>
                        {state.companion.has_pin ? "PIN enabled" : "No PIN"}
                      </strong>
                    </div>
                    <div className="unified-share-pin-actions">
                      <button
                        type="button"
                        className="unified-share-pill-btn"
                        disabled={saving}
                        onClick={() => setPinEditorOpen((open) => !open)}
                      >
                        {state.companion.has_pin ? "Change PIN" : "Add PIN"}
                      </button>
                      {state.companion.has_pin && (
                        <button
                          type="button"
                          className="unified-share-pill-btn"
                          disabled={saving}
                          onClick={() => void patchCompanion({ clearPin: true })}
                        >
                          Remove PIN
                        </button>
                      )}
                    </div>
                  </div>

                  {pinEditorOpen && (
                    <div className="unified-share-pin-editor">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        value={pinDraft}
                        onChange={(event) =>
                          setPinDraft(event.target.value.replace(/\D/g, ""))
                        }
                        placeholder="4 to 8 digit PIN"
                      />
                      <button
                        type="button"
                        className="plan-primary-button"
                        disabled={saving || pinDraft.length < 4}
                        onClick={() => void patchCompanion({ pin: pinDraft })}
                      >
                        Save PIN
                      </button>
                    </div>
                  )}

                  <div className="unified-share-action-row">
                    <button
                      type="button"
                      className="plan-primary-button"
                      disabled={!state.companion.is_enabled}
                      onClick={() => void flashCopy("companion", companionUrl)}
                    >
                      {copiedKey === "companion"
                        ? "Copied Companion Link"
                        : "Copy Companion Link"}
                    </button>
                    {!confirmResetOpen ? (
                      <button
                        type="button"
                        className="unified-share-danger-btn"
                        disabled={saving}
                        onClick={() => setConfirmResetOpen(true)}
                      >
                        Reset link
                      </button>
                    ) : (
                      <div className="unified-share-reset-confirm" role="group" aria-label="Confirm link reset">
                        <button
                          type="button"
                          className="unified-share-danger-btn is-confirm"
                          disabled={saving}
                          onClick={() => void patchCompanion({ resetToken: true })}
                        >
                          Confirm reset
                        </button>
                        <button
                          type="button"
                          className="unified-share-pill-btn"
                          disabled={saving}
                          onClick={() => setConfirmResetOpen(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                    </>
                  )}

                  {hasSingleLinks && (
                    <div className="unified-share-single-drawer">
                      <button
                        type="button"
                        className="unified-share-single-toggle"
                        aria-expanded={singleLinksOpen}
                        onClick={() => setSingleLinksOpen((v) => !v)}
                      >
                        <span>Copy single-module link</span>
                        <span>{singleLinksOpen ? "−" : "+"}</span>
                      </button>
                      {singleLinksOpen && state && (
                        <div className="unified-share-single-list">
                          {state.singleModuleLinks.plan && (
                            <button
                              type="button"
                              onClick={() =>
                                void flashCopy(
                                  "single-plan",
                                  `${origin}/plan/${state.singleModuleLinks.plan!.share_token}`,
                                )
                              }
                            >
                              <span>Plan only (/plan/...)</span>
                              <small>
                                {copiedKey === "single-plan"
                                  ? "Copied"
                                  : "Copy"}
                              </small>
                            </button>
                          )}
                          {state.singleModuleLinks.vault && (
                            <button
                              type="button"
                              onClick={() =>
                                void flashCopy(
                                  "single-vault",
                                  `${origin}/vault/${state.singleModuleLinks.vault!.share_token}`,
                                )
                              }
                            >
                              <span>Vault only (/vault/...)</span>
                              <small>
                                {copiedKey === "single-vault"
                                  ? "Copied"
                                  : "Copy"}
                              </small>
                            </button>
                          )}
                          {state.singleModuleLinks.finance && (
                            <button
                              type="button"
                              onClick={() =>
                                void flashCopy(
                                  "single-finance",
                                  `${origin}/finance/${state.singleModuleLinks.finance!.share_token}`,
                                )
                              }
                            >
                              <span>Finance only (/finance/...)</span>
                              <small>
                                {copiedKey === "single-finance"
                                  ? "Copied"
                                  : "Copy"}
                              </small>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>

        <div className="unified-share-mobile-footer">
          <button
            type="button"
            className="plan-secondary-button unified-share-done-btn"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
