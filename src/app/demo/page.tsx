import Header from "@/components/Header";
import ChapterViewer from "@/components/ChapterViewer";
import { mockChapter } from "@/data/mockChapter";

export default function DemoPage() {
  return (
    <>
      <Header />
      <ChapterViewer
        chapter={mockChapter}
        eyebrow="SAMPLE CHAPTER"
        isDemo
      />
    </>
  );
}
