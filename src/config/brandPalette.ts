export const CHAPTER_CALENDAR_PALETTE = [
  { name: "Warm Sand", hex: "#D6C6AD" },
  { name: "Terracotta Clay", hex: "#C4785E" },
  { name: "Slate Blue", hex: "#7693AD" },
  { name: "Sage Moss", hex: "#7F9A7C" },
  { name: "Dusty Plum", hex: "#A38298" },
  { name: "Antique Ochre", hex: "#C9A255" },
] as const;

type CalendarColorChapter = {
  id: string;
  event_date: string | null;
  end_date: string | null;
};

export function assignChapterColors(chapters: CalendarColorChapter[]) {
  const sorted = [...chapters].sort(compareChapterDates);
  const assigned: Array<{ chapter: CalendarColorChapter; color: string }> = [];
  const colors = CHAPTER_CALENDAR_PALETTE.map(({ hex }) => hex);
  const result = new Map<string, string>();

  for (const [index, chapter] of sorted.entries()) {
    const overlappingColors = new Set(
      assigned
        .filter(({ chapter: existing }) =>
          rangesOverlap(chapter, existing),
        )
        .map(({ color }) => color),
    );
    const available = colors.find((color) => !overlappingColors.has(color));
    const color = available ?? colors[index % colors.length];
    result.set(chapter.id, color);
    assigned.push({ chapter, color });
  }

  return result;
}

function compareChapterDates(
  left: CalendarColorChapter,
  right: CalendarColorChapter,
) {
  return (
    (left.event_date ?? "").localeCompare(right.event_date ?? "") ||
    (right.end_date ?? right.event_date ?? "").localeCompare(
      left.end_date ?? left.event_date ?? "",
    ) ||
    left.id.localeCompare(right.id)
  );
}

function rangesOverlap(
  left: CalendarColorChapter,
  right: CalendarColorChapter,
) {
  const leftStart = left.event_date;
  const rightStart = right.event_date;
  if (!leftStart || !rightStart) return false;
  const leftEnd = left.end_date || leftStart;
  const rightEnd = right.end_date || rightStart;
  return leftStart <= rightEnd && rightStart <= leftEnd;
}
