import type { Metadata } from "next";
import Header from "@/components/Header";
import ChapterViewer from "@/components/ChapterViewer";
import DemoPreviewBar from "@/components/DemoPreviewBar";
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

  return (
    <>
      <DemoPreviewBar
        active={initialViewMode === "book" ? "book" : "chapter"}
      />
      <Header />
      <ChapterViewer
        chapter={mockChapter}
        eyebrow="SAMPLE CHAPTER"
        initialViewMode={initialViewMode}
        isDemo
      />
    </>
  );
}
