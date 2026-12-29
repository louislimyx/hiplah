"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import dynamic from "next/dynamic";
import {
  loadChapterBookView,
  loadChapterItineraryModal,
  loadShareQrModal,
} from "@/lib/lazy-modals";
import { formatCountriesDisplay, getChapterCountries } from "@/lib/countries";
import { HEART_REACTION } from "@/lib/reactions";
import { formatVideoDuration } from "@/lib/videoUploadRules";
import type { PublicItinerary } from "@/lib/plan-types";
import type { Chapter, GuestNote, Photo, Reaction } from "@/types/chapter";

const ShareQrModal = dynamic(loadShareQrModal, { ssr: false });
const ChapterItineraryModal = dynamic(loadChapterItineraryModal, { ssr: false });
const ChapterBookView = dynamic(loadChapterBookView, { ssr: false });

interface ChapterViewerProps {
  chapter: Chapter;
  eyebrow?: string;
  interactionsEnabled?: boolean;
  isDemo?: boolean;
  isOwner?: boolean;
  canDownload?: boolean;
  canShareLink?: boolean;
  shareToken?: string;
  creatorProfile?: {
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
  } | null;
  publicItinerary?: PublicItinerary | null;
  ownerPlanHref?: string;
  initialViewMode?: "gallery" | "book";
  embeddedInOwnerShell?: boolean;
  controlledViewMode?: "gallery" | "book";
  onViewModeChange?: (mode: "gallery" | "book") => void;
}

type LiveReaction = {
  emoji: string;
  count: number;
  reacted: boolean;
};

type ApiNote = {
  id: string;
  photo_id: string;
  author_name: string;
  body: string;
  created_at: string;
  updated_at: string | null;
  canEdit?: boolean;
  canDelete?: boolean;
};

interface PhotoStageProps {
  photo: Photo;
  cinema?: boolean;
  index: number;
  onPrevious: () => void;
  onNext: () => void;
  onToggleCinema: () => void;
  onTouchStart: (x: number, y: number) => void;
  onTouchEnd: (x: number, y: number) => void;
}

function PhotoStage({
  photo,
  cinema = false,
  index,
  onPrevious,
  onNext,
  onToggleCinema,
  onTouchStart,
  onTouchEnd,
}: PhotoStageProps) {
  const imageDimensions = photoImageDimensions(photo.aspectRatio);
  const isVideo = photo.mediaType === "video" && Boolean(photo.videoSrc);

  return (
    <div
      className={`photo-stage ${photo.orientation === "portrait" ? "photo-stage-portrait" : ""} ${cinema ? "photo-stage-cinema" : ""} ${isVideo ? "photo-stage-is-video" : ""}`}
      style={{
        "--photo-aspect-ratio": photo.aspectRatio,
      } as CSSProperties}
      onClick={cinema && isVideo ? undefined : onToggleCinema}
      onTouchStart={(event) => onTouchStart(event.touches[0].clientX, event.touches[0].clientY)}
      onTouchEnd={(event) => onTouchEnd(event.changedTouches[0].clientX, event.changedTouches[0].clientY)}
      role={cinema && isVideo ? undefined : "button"}
      tabIndex={cinema && isVideo ? undefined : 0}
      aria-label={
        cinema
          ? `Exit cinema view. ${photo.alt}`
          : isVideo
            ? `Play video. ${photo.alt}`
            : `Open cinema view. ${photo.alt}`
      }
    >
      {cinema && isVideo ? (
        <video
          key={`video-${photo.id}`}
          className="photo-main photo-stage-video"
          controls
          playsInline
          preload="metadata"
          poster={photo.src}
          onClick={(event) => event.stopPropagation()}
        >
          <source
            src={photo.videoSrc}
            type={photo.videoMimeType ?? undefined}
          />
        </video>
      ) : (
        <>
          <Image
            key={`photo-${photo.id}`}
            className="photo-main"
            src={photo.src}
            alt={photo.alt}
            width={imageDimensions.width}
            height={imageDimensions.height}
            sizes={cinema ? "100vw" : "(min-width: 1024px) 72vw, 100vw"}
            priority={index === 0}
            loading={index === 0 ? "eager" : "lazy"}
            decoding="async"
            unoptimized
          />
          {isVideo && (
            <span className="media-video-play-overlay" aria-hidden="true">
              <span className="media-video-play-circle">
                <svg viewBox="0 0 24 24">
                  <path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor" />
                </svg>
              </span>
              {photo.videoDurationSeconds != null && (
                <span className="media-video-duration-pill">
                  {formatVideoDuration(photo.videoDurationSeconds)}
                </span>
              )}
            </span>
          )}
        </>
      )}

      {!cinema && (
        <>
          <button className="stage-nav stage-nav-left" type="button" onClick={(event) => { event.stopPropagation(); onPrevious(); }} aria-label="Previous photo">
            <span aria-hidden="true">←</span>
          </button>
          <button className="stage-nav stage-nav-right" type="button" onClick={(event) => { event.stopPropagation(); onNext(); }} aria-label="Next photo">
            <span aria-hidden="true">→</span>
          </button>
        </>
      )}

    </div>
  );
}

function HdDownloadActions({ photo }: { photo: Photo }) {
  const isVideo = photo.mediaType === "video";
  const href = photo.downloadUrl ?? (isVideo ? photo.videoSrc ?? photo.src : photo.src);
  const desktopDownload = !photo.downloadUrl;
  const label = isVideo ? "Download Video" : "Download HD";

  return (
    <>
      <a
        className="hd-download-desktop"
        href={href}
        download={desktopDownload}
        aria-label={label}
        title={label}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ffffff"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ display: "block", flexShrink: 0 }}
          aria-hidden="true"
        >
          <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 15v5h14v-5" />
        </svg>
        <span>{label}</span>
      </a>
      <a
        className="hd-download-mobile"
        href={href}
        download={desktopDownload}
        aria-label="Download HD"
        title="Download HD"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ffffff"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ display: "block", flexShrink: 0 }}
          aria-hidden="true"
        >
          <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 15v5h14v-5" />
        </svg>
      </a>
    </>
  );
}

export default function ChapterViewer({
  chapter,
  eyebrow = "A visual chapter",
  interactionsEnabled = false,
  isDemo = false,
  isOwner = false,
  canDownload = true,
  canShareLink = true,
  shareToken = "",
  creatorProfile = null,
  publicItinerary = null,
  ownerPlanHref,
  initialViewMode = "gallery",
  embeddedInOwnerShell = false,
  controlledViewMode,
  onViewModeChange,
}: ChapterViewerProps) {
  const [internalViewMode, setInternalViewMode] = useState<"gallery" | "book">(initialViewMode);
  const viewMode = controlledViewMode ?? internalViewMode;
  const [bookScrollTarget, setBookScrollTarget] = useState<string | null>(null);
  const [bookLinkCopied, setBookLinkCopied] = useState(false);
  const downloadsAvailable = isOwner || canDownload;
  const availableSubchapters = chapter.subchapters?.filter(
    (subchapter) => isOwner || subchapter.photos.length > 0,
  ) ?? [];
  const initialChapterId =
    chapter.photos.length === 0
      ? availableSubchapters.find((subchapter) => subchapter.photos.length > 0)?.id ??
        chapter.id
      : chapter.id;
  const [activeChapterId, setActiveChapterId] = useState(initialChapterId);
  const [activeIndex, setActiveIndex] = useState(0);
  const [metadataVisible, setMetadataVisible] = useState(true);
  const [cinema, setCinema] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [reactionsByPhoto, setReactionsByPhoto] = useState<Record<string, LiveReaction[]>>(
    () => groupInitialReactions([
      ...chapter.reactions,
      ...(chapter.subchapters ?? []).flatMap((subchapter) => subchapter.reactions),
    ]),
  );
  const [notes, setNotes] = useState([
    ...chapter.guestNotes,
    ...(chapter.subchapters ?? []).flatMap((subchapter) => subchapter.guestNotes),
  ]);
  const [guestName, setGuestName] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [interactionMessage, setInteractionMessage] = useState("");
  const [interactionPending, setInteractionPending] = useState(false);
  const [confirmingNoteId, setConfirmingNoteId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [noteActionErrors, setNoteActionErrors] = useState<Record<string, string>>({});
  const [openMenuNoteId, setOpenMenuNoteId] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareQrUrl, setShareQrUrl] = useState("");
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [itineraryOpen, setItineraryOpen] = useState(false);
  const metadataId = useId();
  const filmstripRef = useRef<HTMLDivElement>(null);
  const subchapterNavRef = useRef<HTMLElement>(null);
  const [subchapterScroll, setSubchapterScroll] = useState({
    canLeft: false,
    canRight: false,
  });
  const initialFilmstripScroll = useRef(true);
  const visitorIdRef = useRef("");
  const touchStart = useRef({ x: 0, y: 0 });
  const touchMoved = useRef(false);

  const updateSubchapterScroll = useCallback(() => {
    const el = subchapterNavRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setSubchapterScroll({
      canLeft: el.scrollLeft > 4,
      canRight: maxScroll > 4 && el.scrollLeft < maxScroll - 4,
    });
  }, []);

  useEffect(() => {
    updateSubchapterScroll();
    const el = subchapterNavRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => updateSubchapterScroll());
    ro.observe(el);
    window.addEventListener("resize", updateSubchapterScroll);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateSubchapterScroll);
    };
  }, [availableSubchapters.length, viewMode, updateSubchapterScroll]);

  function scrollSubchaptersBy(direction: -1 | 1) {
    const el = subchapterNavRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(220, Math.round(el.clientWidth * 0.6)),
      behavior: "smooth",
    });
  }

  const activeChapter =
    availableSubchapters.find((subchapter) => subchapter.id === activeChapterId) ??
    chapter;
  const activePhoto = activeChapter.photos[activeIndex] ?? activeChapter.photos[0]!;
  const visibleNotes = interactionsEnabled || isDemo
    ? notes.filter((note) => note.photoId === activePhoto.id)
    : notes;
  const activeReactions = reactionsByPhoto[activePhoto.id] ?? [];
  const heartReaction = activeReactions.find(
    (reaction) => reaction.emoji === HEART_REACTION,
  ) ?? {
    emoji: HEART_REACTION,
    count: 0,
    reacted: false,
  };

  useEffect(() => {
    if (isDemo || !interactionsEnabled || !shareToken) return;

    let cancelled = false;
    const storedVisitorId = window.localStorage.getItem("hiplah_visitor_id");
    const nextVisitorId = storedVisitorId || window.crypto.randomUUID();
    if (!storedVisitorId) {
      window.localStorage.setItem("hiplah_visitor_id", nextVisitorId);
    }
    visitorIdRef.current = nextVisitorId;
    const storedGuestName = window.localStorage.getItem("hiplah_guest_name") ?? "";
    queueMicrotask(() => {
      if (!cancelled) setGuestName(storedGuestName);
    });

    void fetch(
      `/api/chapters/${encodeURIComponent(shareToken)}/interactions?visitorId=${encodeURIComponent(nextVisitorId)}`,
    )
      .then(async (response) => {
        const payload = await readJson(response);
        if (!response.ok) throw new Error(payload.error ?? "Unable to load interactions.");
        if (cancelled) return;
        setReactionsByPhoto(
          isReactionMap(payload.reactions)
            ? normalizeReactionMap(payload.reactions)
            : {},
        );
        setNotes(
          Object.values(payload.notes ?? {}).flatMap((photoNotes) =>
            photoNotes.map(toGuestNote),
          ),
        );
      })
      .catch((error) => {
        if (!cancelled) {
          setInteractionMessage(
            error instanceof Error ? error.message : "Unable to load interactions.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [interactionsEnabled, isDemo, shareToken]);

  useEffect(() => {
    if (isDemo || !shareToken || isOwner) return;
    const storageKey = `hiplah_viewed_${shareToken}`;
    if (window.sessionStorage.getItem(storageKey)) return;
    window.sessionStorage.setItem(storageKey, "true");
    void fetch(`/api/chapters/${encodeURIComponent(shareToken)}/view`, {
      method: "POST",
    }).then((response) => {
      if (!response.ok) window.sessionStorage.removeItem(storageKey);
    }).catch(() => window.sessionStorage.removeItem(storageKey));
  }, [isDemo, isOwner, shareToken]);

  useEffect(() => {
    if (!shareCopied) return;
    const timer = window.setTimeout(() => setShareCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [shareCopied]);

  useEffect(() => {
    if (!bookLinkCopied) return;
    const timer = window.setTimeout(() => setBookLinkCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [bookLinkCopied]);

  const switchViewMode = useCallback((nextMode: "gallery" | "book") => {
    setInternalViewMode(nextMode);
    onViewModeChange?.(nextMode);
    if (nextMode === "book") {
      setCinema(false);
    }
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextMode === "book") {
        url.searchParams.set("view", "book");
      } else {
        url.searchParams.delete("view");
      }
      window.history.replaceState(null, "", url.toString());
    }
  }, [onViewModeChange]);

  useEffect(() => {
    if (!openMenuNoteId) return;

    const closeMenu = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        !target.closest("[data-note-action-menu]")
      ) {
        setOpenMenuNoteId(null);
      }
    };

    window.addEventListener("pointerdown", closeMenu);
    return () => window.removeEventListener("pointerdown", closeMenu);
  }, [openMenuNoteId]);

  const changePhoto = useCallback((index: number) => {
    setConfirmingNoteId(null);
    setEditingNoteId(null);
    setOpenMenuNoteId(null);
    setActiveIndex(index);
  }, []);

  const showPrevious = useCallback(() => {
    setConfirmingNoteId(null);
    setEditingNoteId(null);
    setOpenMenuNoteId(null);
    setActiveIndex((current) =>
      activeChapter.photos.length === 0
        ? 0
        : (current - 1 + activeChapter.photos.length) % activeChapter.photos.length,
    );
  }, [activeChapter.photos.length]);

  const showNext = useCallback(() => {
    setConfirmingNoteId(null);
    setEditingNoteId(null);
    setOpenMenuNoteId(null);
    setActiveIndex((current) =>
      activeChapter.photos.length === 0
        ? 0
        : (current + 1) % activeChapter.photos.length,
    );
  }, [activeChapter.photos.length]);

  function selectChapter(sectionId: string) {
    setActiveChapterId(sectionId);
    setActiveIndex(0);
    setConfirmingNoteId(null);
    setEditingNoteId(null);
    setOpenMenuNoteId(null);
  }

  const handleTouchStart = useCallback((x: number, y: number) => {
    touchStart.current = { x, y };
    touchMoved.current = false;
  }, []);

  const handleTouchEnd = useCallback((x: number, y: number) => {
    const xDistance = touchStart.current.x - x;
    const yDistance = Math.abs(touchStart.current.y - y);
    if (Math.abs(xDistance) > 55 && yDistance < 90) {
      touchMoved.current = true;
      if (xDistance > 0) showNext();
      else showPrevious();
    }
  }, [showNext, showPrevious]);

  const toggleCinema = useCallback(() => {
    if (touchMoved.current) {
      touchMoved.current = false;
      return;
    }
    setCinema((current) => !current);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (typeof event.key !== "string") return;
      if (itineraryOpen || viewMode === "book") return;

      if (event.key === "Escape" && cinema) setCinema(false);
      if (event.key === "Escape") {
        setConfirmingNoteId(null);
        setEditingNoteId(null);
        setOpenMenuNoteId(null);
        return;
      }

      const target = event.target;
      const isTyping =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          Boolean(target.closest("input, textarea, select")));
      if (isTyping) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        showPrevious();
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        showNext();
      }
      if (
        event.key.toLowerCase() === "f" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        setCinema((current) => !current);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cinema, itineraryOpen, showNext, showPrevious, viewMode]);

  useEffect(() => {
    const strip = filmstripRef.current;
    const activeThumbnail = strip?.querySelector<HTMLElement>(
      `[data-photo-id="${activePhoto.id}"]`,
    );
    if (!strip || !activeThumbnail) return;

    const stripRect = strip.getBoundingClientRect();
    const thumbRect = activeThumbnail.getBoundingClientRect();
    const targetLeft =
      strip.scrollLeft +
      (thumbRect.left - stripRect.left) -
      (stripRect.width / 2 - thumbRect.width / 2);

    strip.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: initialFilmstripScroll.current ? "auto" : "smooth",
    });
    initialFilmstripScroll.current = false;
  }, [activePhoto.id]);

  useEffect(() => {
    const landscapeQuery = window.matchMedia(
      "(max-height: 500px) and (orientation: landscape) and (pointer: coarse)",
    );
    const enterCinemaWhenLandscape = () => {
      if (viewMode === "gallery" && landscapeQuery.matches) setCinema(true);
    };
    landscapeQuery.addEventListener("change", enterCinemaWhenLandscape);
    enterCinemaWhenLandscape();
    return () => landscapeQuery.removeEventListener("change", enterCinemaWhenLandscape);
  }, [viewMode]);

  async function toggleReaction(targetPhotoId?: string) {
    const photoId = targetPhotoId ?? activePhoto.id;
    const targetReactions = reactionsByPhoto[photoId] ?? [];
    const currentHeart = targetReactions.find(
      (reaction) => reaction.emoji === HEART_REACTION,
    ) ?? {
      emoji: HEART_REACTION,
      count: 0,
      reacted: false,
    };
    const previous = [currentHeart];
    const optimistic = [{
      ...currentHeart,
      reacted: !currentHeart.reacted,
      count: Math.max(
        0,
        currentHeart.count + (currentHeart.reacted ? -1 : 1),
      ),
    }];
    setReactionsByPhoto((state) => ({
      ...state,
      [photoId]: optimistic,
    }));
    setInteractionMessage("");

    if (isDemo) return;
    if (!interactionsEnabled || !shareToken) return;
    if (!visitorIdRef.current) {
      setReactionsByPhoto((state) => ({ ...state, [photoId]: previous }));
      setInteractionMessage("Interactions are still loading. Try again in a moment.");
      return;
    }

    try {
      const response = await fetch(
        `/api/chapters/${encodeURIComponent(shareToken)}/reactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photoId,
            emoji: HEART_REACTION,
            visitorId: visitorIdRef.current,
          }),
        },
      );
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Unable to update reaction.");
      setReactionsByPhoto((state) => ({
        ...state,
        [photoId]: Array.isArray(payload.reactions)
          ? normalizeReactions(payload.reactions)
          : previous,
      }));
    } catch (error) {
      setReactionsByPhoto((state) => ({ ...state, [photoId]: previous }));
      setInteractionMessage(
        error instanceof Error ? error.message : "Unable to update reaction.",
      );
    }
  }

  async function submitNoteForPhoto(
    photoId: string,
    authorName: string,
    body: string,
    website = "",
  ) {
    if (!interactionsEnabled && !isDemo) return;
    if (isDemo) {
      if (!body || !authorName) {
        setInteractionMessage("Add your name and a note first.");
        return;
      }
      const initials = authorName
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("");
      setNotes((current) => [
        ...current,
        {
          id: `demo-note-${window.crypto.randomUUID()}`,
          photoId,
          author: authorName,
          initials,
          body,
          date: new Date().toLocaleString("en", {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
          }),
        },
      ]);
      setNoteBody("");
      setInteractionMessage("Note added to this demo.");
      return;
    }
    if (!shareToken) return;
    setInteractionPending(true);
    setInteractionMessage("");

    try {
      const response = await fetch(
        `/api/chapters/${encodeURIComponent(shareToken)}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photoId,
            authorName,
            body,
            website,
          }),
        },
      );
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Unable to add note.");
      const createdNote = payload.note;
      if (createdNote) {
        setNotes((current) => [...current, toGuestNote(createdNote)]);
      }
      setNoteBody("");
      setGuestName(authorName);
      window.localStorage.setItem("hiplah_guest_name", authorName);
    } catch (error) {
      setInteractionMessage(
        error instanceof Error ? error.message : "Unable to add note.",
      );
    } finally {
      setInteractionPending(false);
    }
  }

  async function submitNote(formData: FormData) {
    const body = String(formData.get("body") ?? "").trim();
    const authorName = String(formData.get("guestName") ?? "").trim();
    const website = String(formData.get("website") ?? "");
    await submitNoteForPhoto(activePhoto.id, authorName, body, website);
  }

  async function handleBookNoteSubmit(photoId: string, event: FormEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const formData = new FormData(form);
    const website = String(formData.get("website") ?? "");
    await submitNoteForPhoto(
      photoId,
      guestName.trim(),
      noteBody.trim(),
      website,
    );
  }

  async function deleteNote(noteId: string) {
    if (isDemo || !shareToken || deletingNoteId) return;
    setDeletingNoteId(noteId);
    setNoteActionErrors((current) => ({ ...current, [noteId]: "" }));

    try {
      const response = await fetch(
        `/api/chapters/${encodeURIComponent(shareToken)}/notes/${encodeURIComponent(noteId)}`,
        { method: "DELETE" },
      );
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Unable to delete note.");
      setNotes((current) => current.filter((note) => note.id !== noteId));
      setConfirmingNoteId(null);
    } catch (error) {
      setNoteActionErrors((current) => ({
        ...current,
        [noteId]:
          error instanceof Error ? error.message : "Unable to delete note.",
      }));
    } finally {
      setDeletingNoteId(null);
    }
  }

  function startEditingNote(note: GuestNote) {
    setOpenMenuNoteId(null);
    setConfirmingNoteId(null);
    setEditingNoteId(note.id);
    setEditDraft(note.body);
    setNoteActionErrors((current) => ({ ...current, [note.id]: "" }));
  }

  async function saveEditedNote(noteId: string) {
    if (isDemo || !shareToken || savingNoteId) return;
    const body = editDraft.trim();
    if (!body || body.length > 400) {
      setNoteActionErrors((current) => ({
        ...current,
        [noteId]: "Write a note (1-400 characters).",
      }));
      return;
    }

    setSavingNoteId(noteId);
    setNoteActionErrors((current) => ({ ...current, [noteId]: "" }));
    try {
      const response = await fetch(
        `/api/chapters/${encodeURIComponent(shareToken)}/notes/${encodeURIComponent(noteId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        },
      );
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Unable to edit note.");
      if (payload.note) {
        const updatedNote = toGuestNote(payload.note);
        setNotes((current) =>
          current.map((note) => note.id === noteId ? updatedNote : note),
        );
      }
      setEditingNoteId(null);
    } catch (error) {
      setNoteActionErrors((current) => ({
        ...current,
        [noteId]:
          error instanceof Error ? error.message : "Unable to edit note.",
      }));
    } finally {
      setSavingNoteId(null);
    }
  }

  async function copyMagicLink() {
    const baseUrl = isDemo
      ? `${window.location.origin}/demo/chapter`
      : shareToken
        ? `${window.location.origin}/c/${shareToken}`
        : window.location.href;
    const url = new URL(baseUrl);
    if (viewMode === "book") {
      url.searchParams.set("view", "book");
    } else {
      url.searchParams.delete("view");
    }
    const shareUrl = url.toString();
    setShareLinkCopied(false);
    setShareQrUrl(shareUrl);
    const copied = await copyText(shareUrl);
    setShareLinkCopied(copied);
    if (copied) setShareCopied(true);
  }

  const stageProps = {
    photo: activePhoto,
    index: activeIndex,
    onPrevious: showPrevious,
    onNext: showNext,
    onToggleCinema: toggleCinema,
    onTouchStart: handleTouchStart,
    onTouchEnd: handleTouchEnd,
  };

  async function copyBookLink() {
    const baseUrl = isDemo
      ? `${window.location.origin}/demo/chapter`
      : shareToken
        ? `${window.location.origin}/c/${shareToken}`
        : window.location.href;
    const url = new URL(baseUrl);
    url.searchParams.set("view", "book");
    const copied = await copyText(url.toString());
    if (copied) setBookLinkCopied(true);
  }

  const showInlineShare =
    (!embeddedInOwnerShell || isDemo) && canShareLink && Boolean(shareToken || isDemo);
  const ShellTag = embeddedInOwnerShell ? "div" : "main";

  return (
    <ShellTag
      id="chapter"
      className={`chapter-shell ${embeddedInOwnerShell ? "chapter-shell-embedded" : ""} ${
        viewMode === "book"
          ? "chapter-shell-book"
          : activePhoto.orientation === "portrait"
            ? "chapter-shell-portrait"
            : ""
      }`}
    >
      {viewMode === "gallery" && !embeddedInOwnerShell && (
        <div className="viewer-mode-bar">
          <div className="viewer-mode-bar-left">
            {creatorProfile && (
              <Link
                className="viewer-creator-attribution"
                href={`/u/${creatorProfile.username}`}
                title={`View more chapters by ${creatorProfile.displayName || `@${creatorProfile.username}`}`}
                aria-label={`View more chapters by ${creatorProfile.displayName || `@${creatorProfile.username}`}`}
              >
                <span className="viewer-creator-avatar">
                  {creatorProfile.avatarUrl ? (
                    <Image
                      src={creatorProfile.avatarUrl}
                      alt=""
                      width={24}
                      height={24}
                      unoptimized
                    />
                  ) : (
                    <span aria-hidden="true">
                      {(creatorProfile.displayName || creatorProfile.username)
                        .replace(/^@/, "")
                        .charAt(0)
                        .toUpperCase()}
                    </span>
                  )}
                </span>
                <span>By {creatorProfile.displayName || `@${creatorProfile.username}`}</span>
              </Link>
            )}
          </div>

          <div className="viewer-mode-bar-right">
            <div
              className="viewer-mode-toggle"
              role="tablist"
              aria-label="Chapter view mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={true}
                className="is-active"
                onClick={() => switchViewMode("gallery")}
              >
                Gallery
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onMouseEnter={() => void loadChapterBookView()}
                onFocus={() => void loadChapterBookView()}
                onClick={() => switchViewMode("book")}
              >
                Book
              </button>
            </div>
          </div>
        </div>
      )}

      {viewMode === "book" ? (
        <ChapterBookView
          chapter={chapter}
          visibleSubchapters={availableSubchapters}
          eyebrow={eyebrow}
          creatorProfile={creatorProfile}
          downloadsAvailable={downloadsAvailable}
          interactionsEnabled={interactionsEnabled}
          isDemo={isDemo}
          notes={notes}
          reactionsByPhoto={reactionsByPhoto}
          guestName={guestName}
          noteBody={noteBody}
          interactionMessage={interactionMessage}
          interactionPending={interactionPending}
          confirmingNoteId={confirmingNoteId}
          deletingNoteId={deletingNoteId}
          editingNoteId={editingNoteId}
          editDraft={editDraft}
          savingNoteId={savingNoteId}
          noteActionErrors={noteActionErrors}
          openMenuNoteId={openMenuNoteId}
          onGuestNameChange={setGuestName}
          onNoteBodyChange={setNoteBody}
          onSubmitNoteForPhoto={(photoId, event) =>
            void handleBookNoteSubmit(photoId, event)
          }
          onToggleReactionForPhoto={(photoId) => void toggleReaction(photoId)}
          onToggleNoteMenu={(noteId) =>
            setOpenMenuNoteId((current) => (current === noteId ? null : noteId))
          }
          onRequestEditNote={startEditingNote}
          onEditDraftChange={setEditDraft}
          onSaveEditNote={(noteId) => void saveEditedNote(noteId)}
          onCancelEditNote={() => setEditingNoteId(null)}
          onRequestDeleteNote={setConfirmingNoteId}
          onCancelDeleteNote={() => setConfirmingNoteId(null)}
          onConfirmDeleteNote={(noteId) => void deleteNote(noteId)}
          onCopyBookLink={() => void copyBookLink()}
          bookLinkCopied={bookLinkCopied}
          canShareLink={!embeddedInOwnerShell && canShareLink && Boolean(shareToken || isDemo)}
          embeddedInOwnerShell={embeddedInOwnerShell}
          floatingRightControls={
            embeddedInOwnerShell ? (
              <div
                className="viewer-mode-toggle book-floating-toggle book-floating-toggle-mobile-only"
                role="tablist"
                aria-label="Chapter view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={false}
                  onClick={() => switchViewMode("gallery")}
                >
                  Gallery
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={true}
                  className="is-active"
                  onClick={() => switchViewMode("book")}
                >
                  Book
                </button>
              </div>
            ) : (
            <>
              {ownerPlanHref ? (
                <Link className="viewer-itinerary-button book-floating-itinerary" href={ownerPlanHref}>
                  Itinerary
                </Link>
              ) : publicItinerary?.days.length ? (
                <button
                  className="viewer-itinerary-button book-floating-itinerary"
                  type="button"
                  onClick={() => setItineraryOpen(true)}
                >
                  Itinerary
                </button>
              ) : null}

              <div
                className="viewer-mode-toggle book-floating-toggle"
                role="tablist"
                aria-label="Chapter view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={false}
                  onClick={() => switchViewMode("gallery")}
                >
                  Gallery
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={true}
                  className="is-active"
                  onClick={() => switchViewMode("book")}
                >
                  Book
                </button>
              </div>
            </>
            )
          }
          renderDownloadAllButton={
            downloadsAvailable && (shareToken || !interactionsEnabled)
              ? () => (
                  <DownloadAllButton shareToken={shareToken} chapter={chapter} />
                )
              : undefined
          }
          scrollToSectionId={bookScrollTarget}
          onScrolledToSection={() => setBookScrollTarget(null)}
        />
      ) : (
        <>
      {availableSubchapters.length > 0 && (
        <div
          className={`subchapter-switcher-wrap ${subchapterScroll.canLeft ? "is-fade-left" : ""} ${subchapterScroll.canRight ? "is-fade-right" : ""}`}
        >
          {subchapterScroll.canLeft && (
            <button
              type="button"
              className="subchapter-scroll-btn subchapter-scroll-btn-left"
              aria-label="Scroll sections left"
              onClick={() => scrollSubchaptersBy(-1)}
            >
              ‹
            </button>
          )}
          <nav
            ref={subchapterNavRef}
            className="subchapter-switcher"
            aria-label="Chapter sections"
            onScroll={updateSubchapterScroll}
          >
            {activeChapterId === chapter.id && chapter.photos.length === 0 ? null : chapter.photos.length > 0 ? (
              <button
                type="button"
                className={activeChapterId === chapter.id ? "subchapter-tab-active" : ""}
                onClick={() => selectChapter(chapter.id)}
                aria-current={activeChapterId === chapter.id ? "page" : undefined}
              >
                Overview
              </button>
            ) : null}
            {availableSubchapters.map((subchapter) => (
              <button
                type="button"
                className={activeChapterId === subchapter.id ? "subchapter-tab-active" : ""}
                key={subchapter.id}
                onClick={() => selectChapter(subchapter.id)}
                disabled={subchapter.photos.length === 0}
                aria-current={activeChapterId === subchapter.id ? "page" : undefined}
              >
                <span>{subchapter.title}</span>
                {subchapter.city && <small>{subchapter.city}</small>}
              </button>
            ))}
          </nav>
          {subchapterScroll.canRight && (
            <button
              type="button"
              className="subchapter-scroll-btn subchapter-scroll-btn-right"
              aria-label="Scroll sections right"
              onClick={() => scrollSubchaptersBy(1)}
            >
              ›
            </button>
          )}
        </div>
      )}
      <section
        className={`viewer-main ${activePhoto.orientation === "portrait" ? "viewer-main-portrait" : ""}`}
        style={{
          "--active-photo-width-factor": aspectRatioWidthFactor(activePhoto.aspectRatio),
        } as CSSProperties}
        aria-label="Chapter photos"
      >
        <PhotoStage {...stageProps} />
        {activePhoto.orientation === "portrait" && (
          <aside className="portrait-editorial-panel" aria-label="Photo and chapter details">
            <div className="portrait-photo-details">
              <div className="portrait-detail-topline">
                <span aria-label={`Photo ${activeIndex + 1} of ${activeChapter.photos.length}`}>
                  {String(activeIndex + 1).padStart(2, "0")} / {String(activeChapter.photos.length).padStart(2, "0")}
                </span>
                <button
                  className="exif-toggle"
                  type="button"
                  onClick={() => setMetadataVisible((current) => !current)}
                  aria-pressed={metadataVisible}
                  aria-controls={`${metadataId}-portrait`}
                >
                  EXIF
                </button>
              </div>
              <p className="portrait-caption">{activePhoto.caption}</p>
              <span className="portrait-camera">{activePhoto.exif.camera}</span>
              {metadataVisible && (
                <div className="portrait-exif" id={`${metadataId}-portrait`}>
                  <ExifDetails photo={activePhoto} />
                </div>
              )}
              <div className="portrait-actions">
                {ownerPlanHref ? (
                  <Link className="viewer-itinerary-button" href={ownerPlanHref}>
                    Itinerary
                  </Link>
                ) : publicItinerary?.days.length ? (
                  <button
                    className="viewer-itinerary-button"
                    type="button"
                    onClick={() => setItineraryOpen(true)}
                  >
                    Itinerary
                  </button>
                ) : null}
                {downloadsAvailable && (
                  <HdDownloadActions photo={activePhoto} />
                )}
                {showInlineShare && (
                  <button
                    className="share-inline-button"
                    type="button"
                    aria-label={shareCopied ? "Link copied" : "Copy link"}
                    title={shareCopied ? "Link copied" : "Copy link"}
                    onClick={copyMagicLink}
                  >
                    <svg width="14" height="14" viewBox="0 0 18 18" stroke="currentColor" fill="none" aria-hidden="true">
                      <path d="m7.2 10.8 3.6-3.6M6.4 6.1l1.1-1.1a3 3 0 0 1 4.2 4.2l-1.1 1.1M7.4 7.7l-1.1 1.1a3 3 0 1 0 4.2 4.2l1.1-1.1" />
                    </svg>
                    <span className="viewer-share-label">
                      {shareCopied ? "Copied" : "Share Magic Link"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="portrait-divider" />

            <div className="portrait-chapter-copy">
              <div className="chapter-kicker-row">
                <p className="chapter-kicker">{eyebrow}</p>
                {activeChapter.tag && (
                  <span className="subchapter-tag-pill">{activeChapter.tag}</span>
                )}
              </div>
              <h2>{activeChapter.title}</h2>
              {activeChapter.id !== chapter.id && (
                <p className="portrait-parent-context">{chapter.title}</p>
              )}
              {chapter.parent && (
                <a className="parent-chapter-link" href={`/c/${chapter.parent.shareToken}`}>
                  Back to {chapter.parent.title}
                </a>
              )}
              <p>{activeChapter.subtitle}</p>
              <div className="chapter-meta">
                <span>{activeChapter.dateRange}</span>
                {formatCountriesDisplay(getChapterCountries(activeChapter), {
                  maxVisible: 3,
                  separator: " · ",
                }) && (
                  <span>
                    {formatCountriesDisplay(getChapterCountries(activeChapter), {
                      maxVisible: 3,
                      separator: " · ",
                    })}
                  </span>
                )}
                {activeChapter.city && <span>{activeChapter.city}</span>}
                {activeChapter.category && <span>{activeChapter.category}</span>}
              </div>
            </div>

            <div className="portrait-interactions">
              <div className="reactions-block">
                <p className="sidebar-label">Reaction</p>
                <HeartReactionButton
                  reaction={heartReaction}
                  onClick={() => void toggleReaction()}
                />
              </div>
            </div>
          </aside>
        )}
        {activePhoto.orientation === "portrait" && (
          <aside className="portrait-notes-panel" aria-label="Guest margin notes">
            <div className="notes-heading">
              <p className="sidebar-label">Margin notes</p>
              <span>{visibleNotes.length}</span>
            </div>
            <div className="guest-notes">
              {visibleNotes.map((note) => (
                <GuestNoteCard
                  key={note.id}
                  note={note}
                  current={note.photoId === activePhoto.id}
                  confirming={confirmingNoteId === note.id}
                  deleting={deletingNoteId === note.id}
                  editing={editingNoteId === note.id}
                  editDraft={editDraft}
                  saving={savingNoteId === note.id}
                  actionError={noteActionErrors[note.id]}
                  menuOpen={openMenuNoteId === note.id}
                  onToggleMenu={() =>
                    setOpenMenuNoteId((current) =>
                      current === note.id ? null : note.id,
                    )
                  }
                  onRequestEdit={() => startEditingNote(note)}
                  onEditDraftChange={setEditDraft}
                  onSaveEdit={() => void saveEditedNote(note.id)}
                  onCancelEdit={() => setEditingNoteId(null)}
                  onRequestDelete={setConfirmingNoteId}
                  onCancelDelete={() => setConfirmingNoteId(null)}
                  onConfirmDelete={deleteNote}
                />
              ))}
            </div>
            {(interactionsEnabled || isDemo) && (
              <InteractionForm
                guestName={guestName}
                noteBody={noteBody}
                message={interactionMessage}
                pending={interactionPending}
                isDemo={isDemo}
                onGuestNameChange={setGuestName}
                onNoteBodyChange={setNoteBody}
                onSubmit={submitNote}
              />
            )}
          </aside>
        )}
        <div className="photo-caption-row">
          <div className="photo-caption-copy">
            <p>{activePhoto.caption}</p>
          </div>
          <div className="photo-controls">
            <span className="photo-counter" aria-label={`Photo ${activeIndex + 1} of ${activeChapter.photos.length}`}>
              {String(activeIndex + 1).padStart(2, "0")} / {String(activeChapter.photos.length).padStart(2, "0")}
            </span>
            <div className="photo-tools">
              <button
                className="exif-toggle"
                type="button"
                onClick={() => setMetadataVisible((current) => !current)}
                aria-pressed={metadataVisible}
                aria-controls={metadataId}
              >
                EXIF
              </button>
              {ownerPlanHref ? (
                <Link className="viewer-itinerary-button" href={ownerPlanHref}>
                  Itinerary
                </Link>
              ) : publicItinerary?.days.length ? (
                <button
                  className="viewer-itinerary-button"
                  type="button"
                  onClick={() => setItineraryOpen(true)}
                >
                  Itinerary
                </button>
              ) : null}
              {downloadsAvailable && <HdDownloadActions photo={activePhoto} />}
              {showInlineShare && (
                <button
                  className="share-inline-button"
                  type="button"
                  aria-label={shareCopied ? "Link copied" : "Copy link"}
                  title={shareCopied ? "Link copied" : "Copy link"}
                  onClick={copyMagicLink}
                >
                  <svg width="14" height="14" viewBox="0 0 18 18" stroke="currentColor" fill="none" aria-hidden="true">
                    <path d="m7.2 10.8 3.6-3.6M6.4 6.1l1.1-1.1a3 3 0 0 1 4.2 4.2l-1.1 1.1M7.4 7.7l-1.1 1.1a3 3 0 1 0 4.2 4.2l1.1-1.1" />
                  </svg>
                  <span className="viewer-share-label">
                    {shareCopied ? "Copied" : "Share Magic Link"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
        {metadataVisible && (
          <div className="photo-exif-details" id={metadataId}>
            <ExifDetails photo={activePhoto} />
          </div>
        )}

        <div className="filmstrip-region">
          {downloadsAvailable && (shareToken || !interactionsEnabled) && (
            <div className="filmstrip-download-header">
              <DownloadAllButton shareToken={shareToken} chapter={chapter} />
            </div>
          )}
          <div ref={filmstripRef} className="filmstrip" aria-label="Photo filmstrip">
            {activeChapter.photos.map((photo, index) => (
              <button
                className={`thumbnail ${index === activeIndex ? "thumbnail-active" : ""}`}
                data-photo-id={photo.id}
                type="button"
                key={photo.id}
                onClick={() => changePhoto(index)}
                aria-label={`View photo ${index + 1}: ${photo.caption}`}
                aria-current={index === activeIndex ? "true" : undefined}
              >
                <Image
                  src={photo.thumbSrc ?? photo.src}
                  alt=""
                  fill
                  sizes="120px"
                  loading="lazy"
                  decoding="async"
                  unoptimized
                />
                {photo.mediaType === "video" && (
                  <b className="thumbnail-video-indicator" aria-hidden="true">
                    <svg viewBox="0 0 16 16">
                      <path d="M5 3.5l8 4.5-8 4.5V3.5z" fill="currentColor" />
                    </svg>
                    {photo.videoDurationSeconds != null
                      ? formatVideoDuration(photo.videoDurationSeconds)
                      : ""}
                  </b>
                )}
                <span>{String(index + 1).padStart(2, "0")}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
      <div className={`toast ${shareCopied ? "toast-visible" : ""}`} role="status" aria-live="polite">
        Magic link copied
      </div>

      <section
        className="chapter-intro"
        aria-labelledby="chapter-title"
      >
        <div>
          <div className="chapter-kicker-row">
            <p className="chapter-kicker">{eyebrow}</p>
            {activeChapter.id === chapter.id && activeChapter.tag && (
              <span className="subchapter-tag-pill">{activeChapter.tag}</span>
            )}
          </div>
          <h1 id="chapter-title">{chapter.title}</h1>
        </div>
        <div className="chapter-summary">
          {activeChapter.id !== chapter.id && (
            <div className="active-subchapter-heading">
              <h2 className="active-subchapter-title">{activeChapter.title}</h2>
              {activeChapter.tag && (
                <span className="subchapter-tag-pill">{activeChapter.tag}</span>
              )}
            </div>
          )}
          <p>{activeChapter.subtitle}</p>
          <div className="chapter-meta">
            <span>{activeChapter.dateRange}</span>
            {formatCountriesDisplay(getChapterCountries(activeChapter), {
              maxVisible: 3,
              separator: " · ",
            }) && (
              <span>
                {formatCountriesDisplay(getChapterCountries(activeChapter), {
                  maxVisible: 3,
                  separator: " · ",
                })}
              </span>
            )}
            {activeChapter.city && <span>{activeChapter.city}</span>}
            {activeChapter.category && <span>{activeChapter.category}</span>}
          </div>
          {chapter.parent && (
            <a className="parent-chapter-link" href={`/c/${chapter.parent.shareToken}`}>
              Part of {chapter.parent.title} ↗
            </a>
          )}
        </div>
      </section>

      <aside className="notes-sidebar" aria-label="Guest notes and heart reaction">
          <div className="reactions-block">
            <p className="sidebar-label">Reaction</p>
            <HeartReactionButton
              reaction={heartReaction}
              onClick={() => void toggleReaction()}
            />
          </div>

          <div className="notes-heading">
            <p className="sidebar-label">Margin notes</p>
            <span>{visibleNotes.length}</span>
          </div>
          <div className="guest-notes">
            {visibleNotes.map((note) => (
              <GuestNoteCard
                key={note.id}
                note={note}
                current={note.photoId === activePhoto.id}
                confirming={confirmingNoteId === note.id}
                deleting={deletingNoteId === note.id}
                editing={editingNoteId === note.id}
                editDraft={editDraft}
                saving={savingNoteId === note.id}
                actionError={noteActionErrors[note.id]}
                menuOpen={openMenuNoteId === note.id}
                onToggleMenu={() =>
                  setOpenMenuNoteId((current) =>
                    current === note.id ? null : note.id,
                  )
                }
                onRequestEdit={() => startEditingNote(note)}
                onEditDraftChange={setEditDraft}
                onSaveEdit={() => void saveEditedNote(note.id)}
                onCancelEdit={() => setEditingNoteId(null)}
                onRequestDelete={setConfirmingNoteId}
                onCancelDelete={() => setConfirmingNoteId(null)}
                onConfirmDelete={deleteNote}
              />
            ))}
          </div>
        {(interactionsEnabled || isDemo) && (
          <InteractionForm
            guestName={guestName}
            noteBody={noteBody}
            message={interactionMessage}
            pending={interactionPending}
            isDemo={isDemo}
            onGuestNameChange={setGuestName}
            onNoteBodyChange={setNoteBody}
            onSubmit={submitNote}
          />
        )}
      </aside>

      <section className={`mobile-notes ${notesOpen ? "mobile-notes-open" : ""}`}>
        <button className="mobile-notes-toggle" type="button" onClick={() => setNotesOpen((current) => !current)} aria-expanded={notesOpen}>
          <span>Guest margin notes</span>
          <span aria-hidden="true">{notesOpen ? "−" : "+"}</span>
        </button>
        {notesOpen && (
          <div className="mobile-notes-content">
            <HeartReactionButton
              reaction={heartReaction}
              onClick={() => void toggleReaction()}
            />
            {visibleNotes.map((note) => (
              <GuestNoteCard
                key={note.id}
                note={note}
                confirming={confirmingNoteId === note.id}
                deleting={deletingNoteId === note.id}
                editing={editingNoteId === note.id}
                editDraft={editDraft}
                saving={savingNoteId === note.id}
                actionError={noteActionErrors[note.id]}
                menuOpen={openMenuNoteId === note.id}
                onToggleMenu={() =>
                  setOpenMenuNoteId((current) =>
                    current === note.id ? null : note.id,
                  )
                }
                onRequestEdit={() => startEditingNote(note)}
                onEditDraftChange={setEditDraft}
                onSaveEdit={() => void saveEditedNote(note.id)}
                onCancelEdit={() => setEditingNoteId(null)}
                onRequestDelete={setConfirmingNoteId}
                onCancelDelete={() => setConfirmingNoteId(null)}
                onConfirmDelete={deleteNote}
              />
            ))}
            {(interactionsEnabled || isDemo) && (
              <InteractionForm
                guestName={guestName}
                noteBody={noteBody}
                message={interactionMessage}
                pending={interactionPending}
                isDemo={isDemo}
                onGuestNameChange={setGuestName}
                onNoteBodyChange={setNoteBody}
                onSubmit={submitNote}
              />
            )}
          </div>
        )}
      </section>

      {cinema && (
        <section className="cinema-shell" aria-label="Fullscreen photo viewer">
          <button className="cinema-exit" type="button" onClick={() => setCinema(false)} aria-label="Exit cinema mode">Esc <span aria-hidden="true">×</span></button>
          <PhotoStage {...stageProps} cinema />
          <div className="cinema-reaction">
            <HeartReactionButton
              reaction={heartReaction}
              onClick={() => void toggleReaction()}
            />
          </div>
          <div className="cinema-hint" aria-hidden="true">Swipe or use arrow keys · tap photo to exit</div>
        </section>
      )}
        </>
      )}
      <ShareQrModal
        isOpen={Boolean(shareQrUrl)}
        onClose={() => setShareQrUrl("")}
        url={shareQrUrl}
        title={chapter.title}
        linkCopied={shareLinkCopied}
      />
      {!ownerPlanHref && publicItinerary && (
        <ChapterItineraryModal
          isOpen={itineraryOpen}
          itinerary={publicItinerary}
          onClose={() => setItineraryOpen(false)}
          onViewDayPhotos={(subchapterId) => {
            setItineraryOpen(false);
            if (viewMode === "book") {
              setBookScrollTarget(subchapterId);
            } else {
              selectChapter(subchapterId);
            }
          }}
        />
      )}
    </ShellTag>
  );
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

function HeartReactionButton({
  reaction,
  onClick,
}: {
  reaction: LiveReaction;
  onClick: () => void;
}) {
  return (
    <button
      className={`reaction-pill heart-reaction ${reaction.reacted ? "reaction-selected" : ""}`}
      type="button"
      onClick={onClick}
      aria-pressed={reaction.reacted}
      aria-label={`${reaction.reacted ? "Unlike" : "Like"} photo, ${reaction.count} ${reaction.count === 1 ? "heart" : "hearts"}`}
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill={reaction.reacted ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
      </svg>
      <span>{reaction.count}</span>
    </button>
  );
}

function DownloadAllButton({
  shareToken,
  chapter,
}: {
  shareToken: string;
  chapter: Chapter;
}) {
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState("Download All");
  const [error, setError] = useState("");

  async function downloadAll() {
    if (busy) return;
    setBusy(true);
    setError("");
    setLabel("Preparing...");

    try {
      let manifest: {
        error?: string;
        title?: string;
        photos?: { filename: string; url: string }[];
      };
      if (shareToken) {
        const manifestResponse = await fetch(
          `/api/chapters/${encodeURIComponent(shareToken)}/download-manifest`,
        );
        manifest = await manifestResponse.json();
        if (!manifestResponse.ok) {
          throw new Error(manifest.error ?? "Unable to prepare this download.");
        }
      } else {
        manifest = {
          title: chapter.title,
          photos: flattenDemoPhotos(chapter),
        };
      }
      if (!manifest.photos || !manifest.title) {
        throw new Error(manifest.error ?? "Unable to prepare this download.");
      }
      if (manifest.photos.length === 0) {
        throw new Error("This chapter has no downloadable photos yet.");
      }

      const files: File[] = new Array(manifest.photos.length);
      let completed = 0;
      let nextIndex = 0;

      async function worker() {
        while (nextIndex < manifest.photos!.length) {
          const index = nextIndex;
          nextIndex += 1;
          const photo = manifest.photos![index];
          const response = await fetch(photo.url);
          if (!response.ok) {
            throw new Error(`Could not download ${photo.filename}.`);
          }
          const blob = await response.blob();
          files[index] = new File([blob], photo.filename, {
            type: blob.type || "application/octet-stream",
          });
          completed += 1;
          setLabel(`Zipping ${completed}/${manifest.photos!.length}...`);
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(3, manifest.photos.length) }, () => worker()),
      );
      const { downloadZip } = await import("client-zip");
      const zipResponse = downloadZip(files);
      const zipBlob = await zipResponse.blob();
      const objectUrl = URL.createObjectURL(zipBlob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${sanitizeFilename(manifest.title)}.zip`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      setLabel("Download All");
    } catch (downloadError) {
      setError(
        downloadError instanceof Error
          ? downloadError.message
          : "Unable to download this chapter.",
      );
      setLabel("Download All");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="download-all-wrap">
      <button
        className="download-all-button"
        type="button"
        onClick={() => void downloadAll()}
        disabled={busy}
        title="Download All (ZIP)"
        aria-label="Download All (ZIP)"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 15v5h14v-5" />
        </svg>
        <span className="download-all-full">{label}</span>
        <span className="download-all-short">{busy ? label : "All"}</span>
      </button>
      {error && <small role="status">{error}</small>}
    </span>
  );
}

function InteractionForm({
  guestName,
  noteBody,
  message,
  pending,
  isDemo,
  onGuestNameChange,
  onNoteBodyChange,
  onSubmit,
}: {
  guestName: string;
  noteBody: string;
  message: string;
  pending: boolean;
  isDemo: boolean;
  onGuestNameChange: (value: string) => void;
  onNoteBodyChange: (value: string) => void;
  onSubmit: (formData: FormData) => Promise<void>;
}) {
  const formId = useId();

  return (
    <form action={onSubmit} className="margin-note-form">
      <label htmlFor={`${formId}-guest-name`}>Name</label>
      <input
        id={`${formId}-guest-name`}
        name="guestName"
        value={guestName}
        onChange={(event) => onGuestNameChange(event.target.value)}
        placeholder="Your name"
        maxLength={40}
        required
      />
      <label htmlFor={`${formId}-margin-note`}>Margin note</label>
      <textarea
        id={`${formId}-margin-note`}
        name="body"
        value={noteBody}
        onChange={(event) => onNoteBodyChange(event.target.value)}
        placeholder="Add a margin note..."
        maxLength={400}
        required
      />
      <label className="honeypot-field" htmlFor={`${formId}-website`}>
        Website
        <input
          id={`${formId}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </label>
      <button type="submit" disabled={pending}>
        {pending ? "Adding..." : "Add note"}
      </button>
      {isDemo && (
        <p className="demo-preview-notice">
          Sample chapter preview. Notes added here stay on your screen and are not saved.
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </form>
  );
}

function GuestNoteCard({
  note,
  current = false,
  confirming,
  deleting,
  editing,
  editDraft,
  saving,
  actionError,
  menuOpen,
  onToggleMenu,
  onRequestEdit,
  onEditDraftChange,
  onSaveEdit,
  onCancelEdit,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  note: GuestNote;
  current?: boolean;
  confirming: boolean;
  deleting: boolean;
  editing: boolean;
  editDraft: string;
  saving: boolean;
  actionError?: string;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onRequestEdit: () => void;
  onEditDraftChange: (value: string) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onRequestDelete: (noteId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (noteId: string) => Promise<void>;
}) {
  return (
    <article className={`guest-note ${current ? "guest-note-current" : ""}`}>
      <div className="note-header">
        <div className="note-author">
          <span className="note-avatar">{note.initials}</span>
          <div className="note-author-copy">
            <strong>{note.author}</strong>
            <time dateTime={note.createdAt}>
              {note.date}
              {note.edited && <span className="note-edited">Edited</span>}
            </time>
          </div>
        </div>
        {!confirming && !editing && (note.canEdit || note.canDelete) && (
          <div className="note-menu" data-note-action-menu>
            <button
              className="note-menu-trigger"
              type="button"
              aria-label="Note actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={onToggleMenu}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
              >
                <circle cx="3" cy="8" r="1.25" />
                <circle cx="8" cy="8" r="1.25" />
                <circle cx="13" cy="8" r="1.25" />
              </svg>
            </button>
            {menuOpen && (
              <div className="note-menu-popover" role="menu">
                {note.canEdit && (
                  <button
                    className="note-menu-item"
                    type="button"
                    role="menuitem"
                    onClick={onRequestEdit}
                  >
                    Edit
                  </button>
                )}
                {note.canDelete && (
                  <button
                    className="note-menu-item note-menu-item-delete"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleMenu();
                      onRequestDelete(note.id);
                    }}
                  >
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {editing ? (
        <form
          className="note-edit-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSaveEdit();
          }}
        >
          <label className="sr-only" htmlFor={`edit-note-${note.id}`}>
            Edit note by {note.author}
          </label>
          <textarea
            id={`edit-note-${note.id}`}
            value={editDraft}
            maxLength={400}
            rows={3}
            disabled={saving}
            onChange={(event) => onEditDraftChange(event.target.value)}
          />
          <div className="note-edit-actions">
            <button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </button>
            <button type="button" disabled={saving} onClick={onCancelEdit}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <p>{note.body}</p>
      )}
      {note.canDelete && confirming && (
        <div className="note-delete-confirm">
          <button
            className="note-delete-confirm-action"
            type="button"
            disabled={deleting}
            onClick={() => onConfirmDelete(note.id)}
          >
            {deleting ? "Deleting..." : "Delete"}
          </button>
          <button type="button" disabled={deleting} onClick={onCancelDelete}>
            Cancel
          </button>
        </div>
      )}
      {actionError && (
        <p className="note-action-error" role="alert">
          {actionError}
        </p>
      )}
    </article>
  );
}

function groupInitialReactions(reactions: Reaction[]) {
  return reactions.reduce<Record<string, LiveReaction[]>>((grouped, reaction) => {
    if (reaction.emoji !== HEART_REACTION) return grouped;
    (grouped[reaction.photoId] ??= []).push({
      emoji: reaction.emoji,
      count: reaction.count,
      reacted: reaction.reacted ?? false,
    });
    return grouped;
  }, {});
}

function normalizeReactions(reactions: LiveReaction[]) {
  const heart = reactions.find((reaction) => reaction.emoji === HEART_REACTION);
  return heart ? [heart] : [{
    emoji: HEART_REACTION,
    count: 0,
    reacted: false,
  }];
}

function normalizeReactionMap(reactions: Record<string, LiveReaction[]>) {
  return Object.fromEntries(
    Object.entries(reactions).map(([photoId, photoReactions]) => [
      photoId,
      normalizeReactions(photoReactions),
    ]),
  );
}

function toGuestNote(note: ApiNote): GuestNote {
  const author = note.author_name;
  return {
    id: note.id,
    photoId: note.photo_id,
    author,
    initials: author
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("") || "G",
    body: note.body,
    createdAt: note.created_at,
    date: new Date(note.created_at).toLocaleDateString("en", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
    edited: Boolean(
      note.updated_at && note.updated_at !== note.created_at,
    ),
    canEdit: note.canEdit ?? false,
    canDelete: note.canDelete ?? false,
  };
}

async function readJson(response: Response) {
  return (await response.json().catch(() => ({}))) as {
    error?: string;
    reactions?: LiveReaction[] | Record<string, LiveReaction[]>;
    notes?: Record<string, ApiNote[]>;
    note?: ApiNote;
  };
}

function isReactionMap(
  reactions: LiveReaction[] | Record<string, LiveReaction[]> | undefined,
): reactions is Record<string, LiveReaction[]> {
  return Boolean(reactions) && !Array.isArray(reactions);
}

function ExifDetails({ photo }: { photo: Photo }) {
  const details = formatExifDetails(photo);
  const gps = formatGpsCoordinates(
    photo.exif.gpsLatitude,
    photo.exif.gpsLongitude,
  );
  return (
    <>
      <span className="photo-exif-text">{details}</span>
      {gps && (
        <a
          className="photo-exif-gps"
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(gps.query)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open photo location ${gps.label} in Google Maps`}
        >
          <svg
            className="photo-exif-gps-icon"
            viewBox="0 0 16 16"
            width="10"
            height="10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M8 14s4.5-3.9 4.5-7.5a4.5 4.5 0 1 0-9 0C3.5 10.1 8 14 8 14Z" />
            <circle cx="8" cy="6.5" r="1.5" />
          </svg>
          <span>{gps.label}</span>
          <span aria-hidden="true">↗</span>
        </a>
      )}
    </>
  );
}

function formatExifDetails(photo: Photo) {
  const { lens, aperture, shutterSpeed, iso } = photo.exif;
  const aperturePart =
    lens.toLowerCase().includes(aperture.toLowerCase()) ? null : aperture;
  return [lens, aperturePart, shutterSpeed || null, `ISO ${iso ?? "unavailable"}`]
    .filter(Boolean)
    .join(" · ");
}

function formatGpsCoordinates(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
) {
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }
  const latDir = latitude >= 0 ? "N" : "S";
  const lonDir = longitude >= 0 ? "E" : "W";
  const latLabel = `${Math.abs(latitude).toFixed(4)}° ${latDir}`;
  const lonLabel = `${Math.abs(longitude).toFixed(4)}° ${lonDir}`;
  return {
    label: `${latLabel}, ${lonLabel}`,
    query: `${latitude},${longitude}`,
  };
}

function sanitizeFilename(value: string) {
  return (
    value
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 100)
      .trim() || "hiplah-chapter"
  );
}

function aspectRatioWidthFactor(aspectRatio: string) {
  const [width, height] = aspectRatio
    .split("/")
    .map((value) => Number(value.trim()));
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? width / height
    : 1;
}

function photoImageDimensions(aspectRatio: string) {
  const widthFactor = aspectRatioWidthFactor(aspectRatio);
  return {
    width: 1200,
    height: Math.round(1200 / widthFactor),
  };
}

function flattenDemoPhotos(chapter: Chapter) {
  const directPhotos = chapter.photos.map((photo, index) => ({
    filename: `${String(index + 1).padStart(2, "0")}-photo${fileExtension(photo.src)}`,
    url: photo.src,
  }));
  const subchapterPhotos = (chapter.subchapters ?? []).flatMap(
    (subchapter, subchapterIndex) =>
      subchapter.photos.map((photo, photoIndex) => ({
        filename: `${String(subchapterIndex + 1).padStart(2, "0")}-${sanitizePathPart(
          subchapter.title,
        )}/${String(photoIndex + 1).padStart(2, "0")}-photo${fileExtension(photo.src)}`,
        url: photo.src,
      })),
  );
  return [...directPhotos, ...subchapterPhotos];
}

function fileExtension(url: string) {
  const extension = url.match(/\.([a-z0-9]+)(?:[?#]|$)/i)?.[1];
  return extension ? `.${extension.toLowerCase()}` : ".jpg";
}

function sanitizePathPart(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "subchapter"
  );
}
