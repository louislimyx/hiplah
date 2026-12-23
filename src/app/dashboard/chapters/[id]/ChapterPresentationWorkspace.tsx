"use client";

import Link from "next/link";
import ChapterViewer from "@/components/ChapterViewer";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import UnifiedWorkspaceHeader, {
  type WorkspaceLinks,
} from "@/components/UnifiedWorkspaceHeader";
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
  return (
    <main className="plan-shell chapter-presentation-shell">
      <PlanDashboardHeader
        displayName={profileDisplayName}
        username={profileUsername}
        avatarUrl={profileAvatarUrl}
        email={profileEmail}
        quota={profileQuota}
      />

      <UnifiedWorkspaceHeader
        activeModule="chapter"
        title={viewerChapter.title}
        country={country}
        startDate={startDate}
        endDate={endDate}
        category={category}
        links={links}
        ownerDisplayName={profileDisplayName}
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
            creatorProfile={creatorProfile}
            initialViewMode={initialViewMode}
          />
        </div>
      )}
    </main>
  );
}
