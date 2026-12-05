import ChapterViewer from "@/components/ChapterViewer";
import Header from "@/components/Header";
import { mockChapter } from "@/data/mockChapter";

export default function Home() {
  return (
    <>
      <Header />
      <ChapterViewer chapter={mockChapter} />
    </>
  );
}
