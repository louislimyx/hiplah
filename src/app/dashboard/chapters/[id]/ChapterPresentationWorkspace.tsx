"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import ChapterViewer from "@/components/ChapterViewer";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import type { WorkspaceLinks } from "@/components/UnifiedWorkspaceHeader";
import { formatDateRange } from "@/lib/dates";
import { loadUnifiedShareModal } from "@/lib/lazy-modals";
import type { AccountQuotaUsage } from "@/lib/quotas";
import type { Chapter } from "@/types/chapter";

const UnifiedShareModal = dynamic(loadUnifiedShareModal, { ssr: false });

export default function ChapterPresentationWorkspace({
  chapterId,
  viewerChapter,
  totalPhotoCount,
  shareToken,
  canShareLink,
  links,
  country,
  startDate,
  endDate,
  category,
  initialViewMode,
  creatorProfile,
  profileDisplayName,
  profileUsername,
  profileAvatarUrl,
  profileEmail,
  profileQuota,
}: {
  chapterId: string;
  viewerChapter: Chapter;
  totalPhotoCount: number;
  shareToken: string;
  canShareLink: boolean;
  links: WorkspaceLinks;
  country: string | null;
  startDate: string | null;
  endDate: string | null;
  category: string | null;
  initialViewMode: "gallery" | "book";
  creatorProfile: {
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
  } | null;
  profileDisplayName: string | null;
  profileUsername: string | null;
  profileAvatarUrl: string | null;
  profileEmail: string | null;
  profileQuota: AccountQuotaUsage | null;
}) {
  const router = useRouter();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMounted, setShareMounted] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);

  const hasLinkedTools = Boolean(links.planId || links.vaultId || links.trackerId);

  useEffect(() => {
    if (!toolsOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(event.target as Node)) {
        setToolsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setToolsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [toolsOpen]);

  const dateRangeLabel =
    startDate || endDate
      ? formatDateRange(startDate ?? null, endDate ?? null, "")
      : "";
  const metaText = [country || null, dateRangeLabel || null, category || null]
    .filter(Boolean)
    .join(" · ");

  return (
    <main className="plan-shell chapter-presentation-shell">
      <PlanDashboardHeader
        displayName={profileDisplayName}
        username={profileUsername}
        avatarUrl={profileAvatarUrl}
        email={profileEmail}
        quota={profileQuota}
      />

      <header
        className="chapter-pres-header"
        aria-label="Chapter header"
      >
        {/* Row 1: <- Home left, compact Edit (+ Tools dropdown if linked) right */}
        <div className="chapter-pres-utility-row">
          <Link href="/dashboard" className="unified-ws-back-link">
            ← Home
          </Link>
          <div className="chapter-pres-utility-right">
            {hasLinkedTools && (
              <div className="chapter-pres-tools-wrap" ref={toolsRef}>
                <button
                  type="button"
                  className={`chapter-pres-tools-btn ${toolsOpen ? "is-open" : ""}`}
                  aria-expanded={toolsOpen}
                  aria-haspopup="menu"
                  onClick={() => setToolsOpen((open) => !open)}
                >
                  <span>Tools</span>
                  <svg
                    viewBox="0 0 12 12"
                    width="10"
                    height="10"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2.5 4.5 6 8l3.5-3.5" />
                  </svg>
                </button>
                {toolsOpen && (
                  <div
                    className="unified-ws-add-menu"
                    role="menu"
                    aria-label="Jump to linked trip tools"
                  >
                    {links.planId && (
                      <button
                        type="button"
                        role="menuitem"
                        className="unified-ws-add-item"
                        onClick={() => {
                          setToolsOpen(false);
                          router.push(`/dashboard/plans/${links.planId}`);
                        }}
                      >
                        Plan
                      </button>
                    )}
                    {links.vaultId && (
                      <button
                        type="button"
                        role="menuitem"
                        className="unified-ws-add-item"
                        onClick={() => {
                          setToolsOpen(false);
                          router.push(`/dashboard/vault/${links.vaultId}`);
                        }}
                      >
                        Vault
                      </button>
                    )}
                    {links.trackerId && (
                      <button
                        type="button"
                        role="menuitem"
                        className="unified-ws-add-item"
                        onClick={() => {
                          setToolsOpen(false);
                          router.push(`/dashboard/finance/${links.trackerId}`);
                        }}
                      >
                        Finance
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            <Link
              href={`/dashboard/chapters/${chapterId}?mode=edit`}
              className="chapter-pres-edit-btn"
            >
              Edit
            </Link>
          </div>
        </div>

        {/* Row 2: Crisp serif title */}
        <h1 className="chapter-pres-title">{viewerChapter.title}</h1>

        {/* Row 3: Country · Date range + compact inline Share */}
        <div className="chapter-pres-meta-row">
          {metaText && <p className="chapter-pres-meta">{metaText}</p>}
          <button
            type="button"
            className="chapter-pres-share-pill"
            onMouseEnter={() => void loadUnifiedShareModal()}
            onFocus={() => void loadUnifiedShareModal()}
            onClick={() => {
              setShareMounted(true);
              setShareOpen(true);
            }}
          >
            <svg
              viewBox="0 0 16 16"
              width="11"
              height="11"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.5 3.5h2v2M6.5 9.5l6-6M11.5 8.5v4h-8v-8h4" />
            </svg>
            <span>Share</span>
          </button>
        </div>
      </header>

      {totalPhotoCount === 0 ? (
        <section className="chapter-presentation-empty">
          <p className="chapter-kicker">CHAPTER</p>
          <h2>No photos in this chapter yet</h2>
          <p>
            Add photos or subchapters to build your gallery and Book Mode view.
          </p>
          <Link
            href={`/dashboard/chapters/${chapterId}?mode=edit`}
            className="plan-primary-button"
          >
            Add Photos
          </Link>
        </section>
      ) : (
        <div className="chapter-presentation-stage">
          <ChapterViewer
            chapter={viewerChapter}
            interactionsEnabled
            isOwner
            canDownload
            canShareLink={canShareLink}
            shareToken={shareToken}
            creatorProfile={creatorProfile}
            initialViewMode={initialViewMode}
          />
        </div>
      )}

      {shareMounted && shareOpen && (
        <UnifiedShareModal
          title={viewerChapter.title}
          links={links}
          onClose={() => setShareOpen(false)}
        />
      )}
    </main>
  );
}
