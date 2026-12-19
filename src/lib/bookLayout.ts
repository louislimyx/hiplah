import type { Chapter, Photo } from "@/types/chapter";

export type BookPlate = {
  photo: Photo;
  sectionId: string;
  sectionTitle: string;
  plateNumber: number;
  globalIndex: number;
  ratio: number;
  cssAspectRatio: string;
  width: number;
  height: number;
};

export type BookRowAlignment = "full" | "left" | "right" | "center";
export type DiptychVariant =
  | "stagger-right"
  | "stagger-left"
  | "wide-left"
  | "wide-right";

export type BookRow =
  | {
      kind: "hero";
      key: string;
      plate: BookPlate;
      align: BookRowAlignment;
    }
  | {
      kind: "square";
      key: string;
      plate: BookPlate;
      align: Exclude<BookRowAlignment, "full">;
    }
  | {
      kind: "portrait-solo";
      key: string;
      plate: BookPlate;
      align: Exclude<BookRowAlignment, "full">;
    }
  | {
      kind: "diptych";
      key: string;
      plates: [BookPlate, BookPlate];
      variant: DiptychVariant;
    };

export type BookSection = {
  id: string;
  anchorId: string;
  kind: "main" | "subchapter";
  indexLabel: string;
  title: string;
  subtitle: string | null;
  dateRange: string | null;
  location: string | null;
  photoCount: number;
  rows: BookRow[];
};

export type BookStructure = {
  coverPlate: BookPlate | null;
  sections: BookSection[];
  allPlates: BookPlate[];
  totalPhotographs: number;
};

const DIPTYCH_MAX_CAPTION_LEN = 140;

const HERO_ALIGN_CYCLE: readonly BookRowAlignment[] = [
  "left",
  "full",
  "right",
  "left",
  "center",
  "right",
];

const OFFSET_ALIGN_CYCLE: readonly Exclude<BookRowAlignment, "full">[] = [
  "left",
  "right",
  "center",
  "right",
  "left",
];

const DIPTYCH_VARIANT_CYCLE: readonly DiptychVariant[] = [
  "stagger-right",
  "wide-left",
  "stagger-left",
  "wide-right",
];

export function parsePhotoAspectRatio(
  photo: Pick<Photo, "aspectRatio" | "orientation" | "width" | "height">,
): number {
  if (
    typeof photo.width === "number" &&
    typeof photo.height === "number" &&
    Number.isFinite(photo.width) &&
    Number.isFinite(photo.height) &&
    photo.width > 0 &&
    photo.height > 0
  ) {
    return photo.width / photo.height;
  }

  if (typeof photo.aspectRatio === "string" && photo.aspectRatio.trim()) {
    const parts = photo.aspectRatio
      .split(/[/:]/)
      .map((value) => Number(value.trim()));
    if (
      parts.length === 2 &&
      Number.isFinite(parts[0]) &&
      Number.isFinite(parts[1]) &&
      parts[0] > 0 &&
      parts[1] > 0
    ) {
      return parts[0] / parts[1];
    }
    const single = Number(photo.aspectRatio.trim());
    if (Number.isFinite(single) && single > 0) {
      return single;
    }
  }

  return photo.orientation === "portrait" ? 0.75 : 1.5;
}

export function getPhotoDimensions(
  photo: Pick<Photo, "aspectRatio" | "orientation" | "width" | "height">,
) {
  const ratio = parsePhotoAspectRatio(photo);
  const width =
    typeof photo.width === "number" && photo.width > 0 ? photo.width : 1200;
  const height =
    typeof photo.height === "number" && photo.height > 0
      ? photo.height
      : Math.max(1, Math.round(width / ratio));
  const cssAspectRatio = `${width} / ${height}`;
  return { width, height, ratio, cssAspectRatio };
}

function isPortraitPlate(plate: BookPlate): boolean {
  return plate.ratio < 0.95;
}

function canPairInDiptych(
  plate: BookPlate,
  photoIdsWithNotes?: Set<string>,
): boolean {
  if (!isPortraitPlate(plate)) return false;
  if (plate.photo.caption.trim().length > DIPTYCH_MAX_CAPTION_LEN) return false;
  // Give photos with guest margin notes their own solo spread so notes shine in the open margin
  if (photoIdsWithNotes?.has(plate.photo.id)) return false;
  return true;
}

function pickSideAlign(
  seed: number,
  lastAlign: BookRowAlignment | null,
): "left" | "right" {
  const preferred = seed % 2 === 0 ? "left" : "right";
  if (preferred === lastAlign) {
    return preferred === "left" ? "right" : "left";
  }
  return preferred;
}

function pickNextHeroAlign(
  step: number,
  lastAlign: BookRowAlignment | null,
  hasNotes: boolean,
): BookRowAlignment {
  // Photos with guest notes always get an asymmetric left/right spread so notes sit in the margin
  if (hasNotes) {
    return pickSideAlign(step, lastAlign);
  }
  let candidate = HERO_ALIGN_CYCLE[step % HERO_ALIGN_CYCLE.length];
  if (candidate === lastAlign) {
    candidate = HERO_ALIGN_CYCLE[(step + 1) % HERO_ALIGN_CYCLE.length];
  }
  return candidate;
}

function pickNextOffsetAlign(
  step: number,
  lastAlign: BookRowAlignment | null,
  hasNotes: boolean,
): Exclude<BookRowAlignment, "full"> {
  if (hasNotes) {
    return pickSideAlign(step, lastAlign);
  }
  let candidate = OFFSET_ALIGN_CYCLE[step % OFFSET_ALIGN_CYCLE.length];
  if (candidate === lastAlign) {
    candidate = OFFSET_ALIGN_CYCLE[(step + 1) % OFFSET_ALIGN_CYCLE.length];
  }
  return candidate;
}

export function groupPlatesIntoRows(
  plates: BookPlate[],
  options?: {
    photoIdsWithNotes?: Set<string>;
    sectionSeed?: number;
  },
): BookRow[] {
  const rows: BookRow[] = [];
  const photoIdsWithNotes = options?.photoIdsWithNotes;
  let i = 0;
  let rowIndex = options?.sectionSeed ?? 0;
  let diptychIndex = options?.sectionSeed ?? 0;
  let lastAlign: BookRowAlignment | null = null;

  while (i < plates.length) {
    const current = plates[i];
    const hasNotes = Boolean(photoIdsWithNotes?.has(current.photo.id));

    if (current.ratio >= 1.15) {
      const align = pickNextHeroAlign(rowIndex, lastAlign, hasNotes);
      rows.push({
        kind: "hero",
        key: `hero-${current.photo.id}`,
        plate: current,
        align,
      });
      lastAlign = align;
      rowIndex += 1;
      i += 1;
      continue;
    }

    if (current.ratio >= 0.95) {
      const align = pickNextOffsetAlign(rowIndex, lastAlign, hasNotes);
      rows.push({
        kind: "square",
        key: `square-${current.photo.id}`,
        plate: current,
        align,
      });
      lastAlign = align;
      rowIndex += 1;
      i += 1;
      continue;
    }

    // Portrait (< 0.95): pair consecutive portraits when neither has long captions or margin notes
    const next = plates[i + 1];
    if (
      next &&
      canPairInDiptych(current, photoIdsWithNotes) &&
      canPairInDiptych(next, photoIdsWithNotes)
    ) {
      const variant =
        DIPTYCH_VARIANT_CYCLE[diptychIndex % DIPTYCH_VARIANT_CYCLE.length];
      rows.push({
        kind: "diptych",
        key: `diptych-${current.photo.id}-${next.photo.id}`,
        plates: [current, next],
        variant,
      });
      lastAlign = null;
      diptychIndex += 1;
      rowIndex += 1;
      i += 2;
      continue;
    }

    const align = pickNextOffsetAlign(rowIndex, lastAlign, hasNotes);
    rows.push({
      kind: "portrait-solo",
      key: `portrait-${current.photo.id}`,
      plate: current,
      align,
    });
    lastAlign = align;
    rowIndex += 1;
    i += 1;
  }

  return rows;
}

function cleanSubtitle(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed === "A quiet collection of moments.") return null;
  return trimmed;
}

function cleanDateRange(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed.toUpperCase() === "UNDATED CHAPTER") return null;
  return trimmed;
}

export function buildBookStructure(
  chapter: Chapter,
  visibleSubchapters: Chapter[],
  photoIdsWithNotes?: Set<string>,
): BookStructure {
  const nonEmptySubchapters = visibleSubchapters.filter(
    (sub) => sub.photos.length > 0,
  );

  const coverInMain =
    chapter.photos.find((p) => p.id === chapter.coverPhotoId) ??
    chapter.photos.find((p) => p.isCover) ??
    null;

  const fallbackCoverFromSubchapter =
    !coverInMain && chapter.photos.length === 0
      ? nonEmptySubchapters
          .flatMap((sub) => sub.photos)
          .find((p) => p.isCover) ??
        nonEmptySubchapters[0]?.photos[0] ??
        null
      : null;

  const coverPhoto =
    coverInMain ?? chapter.photos[0] ?? fallbackCoverFromSubchapter;

  const allPlates: BookPlate[] = [];
  let plateCounter = 0;

  function makePlate(
    photo: Photo,
    sectionId: string,
    sectionTitle: string,
  ): BookPlate {
    const dims = getPhotoDimensions(photo);
    plateCounter += 1;
    const plate: BookPlate = {
      photo,
      sectionId,
      sectionTitle,
      plateNumber: plateCounter,
      globalIndex: allPlates.length,
      ratio: dims.ratio,
      cssAspectRatio: dims.cssAspectRatio,
      width: dims.width,
      height: dims.height,
    };
    allPlates.push(plate);
    return plate;
  }

  let coverPlate: BookPlate | null = null;
  let coverConsumedFromMain = false;

  if (coverPhoto) {
    const isFromMain = chapter.photos.some((p) => p.id === coverPhoto.id);
    if (isFromMain) {
      coverPlate = makePlate(coverPhoto, chapter.id, chapter.title);
      coverConsumedFromMain = true;
    } else {
      const dims = getPhotoDimensions(coverPhoto);
      coverPlate = {
        photo: coverPhoto,
        sectionId: chapter.id,
        sectionTitle: chapter.title,
        plateNumber: 0,
        globalIndex: -1,
        ratio: dims.ratio,
        cssAspectRatio: dims.cssAspectRatio,
        width: dims.width,
        height: dims.height,
      };
    }
  }

  const sections: BookSection[] = [];

  const mainBodyPhotos =
    coverConsumedFromMain && coverPhoto
      ? chapter.photos.filter((p) => p.id !== coverPhoto.id)
      : chapter.photos;

  if (mainBodyPhotos.length > 0) {
    const mainPlates = mainBodyPhotos.map((photo) =>
      makePlate(photo, chapter.id, chapter.title),
    );
    sections.push({
      id: chapter.id,
      anchorId: `book-section-${chapter.id}`,
      kind: "main",
      indexLabel: nonEmptySubchapters.length > 0 ? "OPENING" : "",
      title: nonEmptySubchapters.length > 0 ? "Overview" : chapter.title,
      subtitle: null,
      dateRange: cleanDateRange(chapter.dateRange),
      location:
        [chapter.city, chapter.country].filter(Boolean).join(", ") || null,
      photoCount: mainPlates.length,
      rows: groupPlatesIntoRows(mainPlates, {
        photoIdsWithNotes,
        sectionSeed: 0,
      }),
    });
  }

  for (const [idx, subchapter] of nonEmptySubchapters.entries()) {
    const subPlates = subchapter.photos.map((photo) =>
      makePlate(photo, subchapter.id, subchapter.title),
    );
    const num = String(idx + 1).padStart(2, "0");
    const subDate = cleanDateRange(subchapter.dateRange);
    const indexLabel = subDate ? `${num} · ${subDate}` : `PART ${num}`;

    sections.push({
      id: subchapter.id,
      anchorId: `book-section-${subchapter.id}`,
      kind: "subchapter",
      indexLabel,
      title: subchapter.title,
      subtitle: cleanSubtitle(subchapter.subtitle),
      dateRange: subDate,
      location:
        [subchapter.city, subchapter.country].filter(Boolean).join(", ") ||
        null,
      photoCount: subPlates.length,
      rows: groupPlatesIntoRows(subPlates, {
        photoIdsWithNotes,
        sectionSeed: idx + 1,
      }),
    });
  }

  if (coverPlate && coverPlate.globalIndex === -1) {
    const matching = allPlates.find((p) => p.photo.id === coverPlate!.photo.id);
    if (matching) {
      coverPlate = {
        ...coverPlate,
        plateNumber: matching.plateNumber,
        globalIndex: matching.globalIndex,
      };
    }
  }

  return {
    coverPlate,
    sections,
    allPlates,
    totalPhotographs: allPlates.length,
  };
}
