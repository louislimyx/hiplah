"use client";

import Link from "next/link";
import { useState } from "react";
import ChapterViewer from "@/components/ChapterViewer";
import UnifiedWorkspaceHeader, {
  type WorkspaceLinks,
} from "@/components/UnifiedWorkspaceHeader";
import { loadChapterBookView } from "@/lib/lazy-modals";
import type { AccountQuotaUsage } from "@/lib/quotas";
import type { Chapter } from "@/types/chapter";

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
  creatorProfile?: {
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
  const [viewMode, setViewMode] = useState<"gallery" | "book">(initialViewMode);

  function handleViewModeChange(nextMode: "gallery" | "book") {
    setViewMode(nextMode);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextMode === "book") {
        url.searchParams.set("view", "book");
      } else {
        url.searchParams.delete("view");
      }
      window.history.replaceState(null, "", url.toString());
    }
  }

  return (
    <main className="plan-shell chapter-presentation-shell">
      <UnifiedWorkspaceHeader
        activeModule="chapter"
        title={viewerChapter.title}
        country={country}
        startDate={startDate}
        endDate={endDate}
        category={category}
        links={links}
        backHref="/dashboard"
        backLabel="Home"
        ownerDisplayName={profileDisplayName}
        profileDisplayName={profileDisplayName}
        profileUsername={profileUsername}
        profileAvatarUrl={profileAvatarUrl}
        profileEmail={profileEmail}
        profileQuota={profileQuota}
        purePhotoOverflow
        hideTabs={viewMode === "book"}
        hideTitleRow={viewMode === "book"}
        centerControls={
          totalPhotoCount > 0 ? (
            <div
              className="viewer-mode-toggle unified-ws-mode-toggle"
              role="tablist"
              aria-label="Chapter view mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "gallery"}
                className={viewMode === "gallery" ? "is-active" : undefined}
                onClick={() => handleViewModeChange("gallery")}
              >
                Gallery
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "book"}
                className={viewMode === "book" ? "is-active" : undefined}
                onMouseEnter={() => void loadChapterBookView()}
                onFocus={() => void loadChapterBookView()}
                onClick={() => handleViewModeChange("book")}
              >
                Book
              </button>
            </div>
          ) : undefined
        }
        extraActions={
          <Link
            href={`/dashboard/chapters/${chapterId}?mode=edit`}
            className="unified-ws-edit-btn"
          >
            Edit
          </Link>
        }
      />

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
            creatorProfile={null}
            initialViewMode={initialViewMode}
            embeddedInOwnerShell
            controlledViewMode={viewMode}
            onViewModeChange={handleViewModeChange}
          />
        </div>
      )}
    </main>
  );
}
