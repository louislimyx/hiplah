import { formatCountriesDisplay, getChapterCountries } from "@/lib/countries";
import type { Chapter, Photo } from "@/types/chapter";

export type PlateShape = "portrait" | "square" | "landscape";

export type BookSlot =
  | "right-edge"
  | "left-indented"
  | "center-right"
  | "left-edge"
  | "centered";

export type BookPlate = {
  photo: Photo;
  sectionId: string;
  sectionTitle: string;
  plateNumber: number;
  globalIndex: number;
  ratio: number;
  shape: PlateShape;
  cssAspectRatio: string;
  width: number;
  height: number;
  /** Mobile fallback staggered slot when a desktop 2-up spread collapses on < 900px */
  mobileSlot: BookSlot;
};

export type DiptychStagger = "step-right" | "step-left";

export type BookRow =
  | {
      kind: "solo";
      key: string;
      plate: BookPlate;
      slot: BookSlot;
    }
  | {
      kind: "spread";
      key: string;
      plates: [BookPlate, BookPlate];
      stagger: DiptychStagger;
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
  tag: string | null;
  photoCount: number;
  rows: BookRow[];
};

export type BookStructure = {
  coverPlate: BookPlate | null;
  sections: BookSection[];
  allPlates: BookPlate[];
  totalPhotographs: number;
};

const DIPTYCH_MAX_CAPTION_LEN = 120;

// Pic-Time inspired airy staggered horizontal cycle
const PORTRAIT_SLOT_CYCLE: readonly BookSlot[] = [
  "right-edge",
  "left-indented",
  "center-right",
  "left-edge",
  "right-edge",
  "left-indented",
];

const LANDSCAPE_SLOT_CYCLE: readonly BookSlot[] = [
  "left-edge",
  "right-edge",
  "centered",
  "left-indented",
  "right-edge",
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

export function classifyPlateShape(ratio: number): PlateShape {
  if (ratio < 0.95) return "portrait";
  if (ratio <= 1.15) return "square";
  return "landscape";
}

export function getPhotoDimensions(
  photo: Pick<Photo, "aspectRatio" | "orientation" | "width" | "height">,
) {
  const ratio = parsePhotoAspectRatio(photo);
  const shape = classifyPlateShape(ratio);
  const width =
    typeof photo.width === "number" && photo.width > 0 ? photo.width : 1200;
  const height =
    typeof photo.height === "number" && photo.height > 0
      ? photo.height
      : Math.max(1, Math.round(width / ratio));
  const cssAspectRatio = `${width} / ${height}`;
  return { width, height, ratio, shape, cssAspectRatio };
}

function canPairInSpread(
  plate: BookPlate,
  photoIdsWithNotes?: Set<string>,
): boolean {
  if (plate.shape !== "portrait") return false;
  if (plate.photo.caption.trim().length > DIPTYCH_MAX_CAPTION_LEN) return false;
  if (photoIdsWithNotes?.has(plate.photo.id)) return false;
  return true;
}

function pickNextSlot(
  shape: PlateShape,
  step: number,
  lastSlot: BookSlot | null,
  hasNotes: boolean,
): BookSlot {
  // Annotated photos stay on left-edge or right-edge so margin notes sit cleanly beside them
  if (hasNotes) {
    if (lastSlot === "left-edge") return "right-edge";
    if (lastSlot === "right-edge") return "left-edge";
    return step % 2 === 0 ? "left-edge" : "right-edge";
  }

  const cycle =
    shape === "landscape" ? LANDSCAPE_SLOT_CYCLE : PORTRAIT_SLOT_CYCLE;
  let candidate = cycle[step % cycle.length];
  if (candidate === lastSlot) {
    candidate = cycle[(step + 1) % cycle.length];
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
  let step = options?.sectionSeed ?? 0;
  let spreadCount = options?.sectionSeed ?? 0;
  let solosSinceSpread = 1; // start with a solo staggered beat before pairing
  let lastSlot: BookSlot | null = null;

  while (i < plates.length) {
    const current = plates[i];
    const next = plates[i + 1];
    const hasNotes = Boolean(photoIdsWithNotes?.has(current.photo.id));

    // Occasionally pair 2 consecutive portraits on desktop after at least 1 solo plate
    if (
      solosSinceSpread >= 1 &&
      next &&
      canPairInSpread(current, photoIdsWithNotes) &&
      canPairInSpread(next, photoIdsWithNotes)
    ) {
      const firstSlot = pickNextSlot("portrait", step, lastSlot, false);
      const secondSlot = pickNextSlot("portrait", step + 1, firstSlot, false);
      current.mobileSlot = firstSlot;
      next.mobileSlot = secondSlot;

      const stagger: DiptychStagger =
        spreadCount % 2 === 0 ? "step-right" : "step-left";
      rows.push({
        kind: "spread",
        key: `spread-${current.photo.id}-${next.photo.id}`,
        plates: [current, next],
        stagger,
      });

      lastSlot = secondSlot;
      spreadCount += 1;
      solosSinceSpread = 0;
      step += 2;
      i += 2;
      continue;
    }

    const slot = pickNextSlot(current.shape, step, lastSlot, hasNotes);
    current.mobileSlot = slot;
    rows.push({
      kind: "solo",
      key: `solo-${current.photo.id}`,
      plate: current,
      slot,
    });

    lastSlot = slot;
    solosSinceSpread += 1;
    step += 1;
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
      shape: dims.shape,
      cssAspectRatio: dims.cssAspectRatio,
      width: dims.width,
      height: dims.height,
      mobileSlot: "right-edge",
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
        shape: dims.shape,
        cssAspectRatio: dims.cssAspectRatio,
        width: dims.width,
        height: dims.height,
        mobileSlot: "right-edge",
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
        [
          chapter.city,
          formatCountriesDisplay(getChapterCountries(chapter), {
            maxVisible: 3,
            separator: ", ",
          }),
        ]
          .filter(Boolean)
          .join(", ") || null,
      tag: null,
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
        [
          subchapter.city,
          formatCountriesDisplay(getChapterCountries(subchapter), {
            maxVisible: 3,
            separator: ", ",
          }),
        ]
          .filter(Boolean)
          .join(", ") || null,
      tag: subchapter.tag ?? null,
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
