import type { Metadata } from "next";
import ChapterPresentationWorkspace from "@/app/dashboard/chapters/[id]/ChapterPresentationWorkspace";
import { mockChapter } from "@/data/mockChapter";

export const metadata: Metadata = {
  title: "Sample Chapter · hiplah",
  description:
    "Explore a live widescreen photo chapter and Book Mode monograph on hiplah with no sign-in required.",
};

export default async function DemoChapterPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  const initialViewMode = view === "book" ? "book" : "gallery";
  const totalPhotoCount =
    mockChapter.photos.length +
    (mockChapter.subchapters ?? []).reduce(
      (sum, sub) => sum + sub.photos.length,
      0,
    );

  return (
    <ChapterPresentationWorkspace
      mode="sample"
      viewerChapter={mockChapter}
      totalPhotoCount={totalPhotoCount}
      canShareLink
      country={mockChapter.country ?? "Australia"}
      startDate={mockChapter.eventDate ?? "2026-11-12"}
      endDate={mockChapter.endDate ?? "2026-11-14"}
      category={mockChapter.category ?? "Trip"}
      initialViewMode={initialViewMode}
      eyebrow="SAMPLE CHAPTER"
    />
  );
}
