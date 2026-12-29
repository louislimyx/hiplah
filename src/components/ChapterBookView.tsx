"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  buildBookStructure,
  type BookPlate,
} from "@/lib/bookLayout";
import { formatCountriesDisplay, getChapterCountries } from "@/lib/countries";
import { HEART_REACTION } from "@/lib/reactions";
import { formatVideoDuration } from "@/lib/videoUploadRules";
import type { Chapter, GuestNote, Photo } from "@/types/chapter";

export type BookLiveReaction = {
  emoji: string;
  count: number;
  reacted: boolean;
};

export type ChapterBookViewProps = {
  chapter: Chapter;
  visibleSubchapters: Chapter[];
  eyebrow: string;
  creatorProfile: {
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
  } | null;
  downloadsAvailable: boolean;
  interactionsEnabled: boolean;
  isDemo: boolean;
  notes: GuestNote[];
  reactionsByPhoto: Record<string, BookLiveReaction[]>;
  guestName: string;
  noteBody: string;
  interactionMessage: string;
  interactionPending: boolean;
  confirmingNoteId: string | null;
  deletingNoteId: string | null;
  editingNoteId: string | null;
  editDraft: string;
  savingNoteId: string | null;
  noteActionErrors: Record<string, string>;
  openMenuNoteId: string | null;
  onGuestNameChange: (value: string) => void;
  onNoteBodyChange: (value: string) => void;
  onSubmitNoteForPhoto: (photoId: string, event: FormEvent) => void;
  onToggleReactionForPhoto: (photoId: string) => void;
  onToggleNoteMenu: (noteId: string) => void;
  onRequestEditNote: (note: GuestNote) => void;
  onEditDraftChange: (value: string) => void;
  onSaveEditNote: (noteId: string) => void;
  onCancelEditNote: () => void;
  onRequestDeleteNote: (noteId: string) => void;
  onCancelDeleteNote: () => void;
  onConfirmDeleteNote: (noteId: string) => void;
  onCopyBookLink: () => void;
  bookLinkCopied: boolean;
  canShareLink?: boolean;
  embeddedInOwnerShell?: boolean;
  floatingRightControls?: ReactNode;
  renderDownloadAllButton?: () => ReactNode;
  scrollToSectionId?: string | null;
  onScrolledToSection?: () => void;
};

export default function ChapterBookView({
  chapter,
  visibleSubchapters,
  eyebrow,
  creatorProfile,
  downloadsAvailable,
  interactionsEnabled,
  isDemo,
  notes,
  reactionsByPhoto,
  guestName,
  noteBody,
  interactionMessage,
  interactionPending,
  confirmingNoteId,
  deletingNoteId,
  editingNoteId,
  editDraft,
  savingNoteId,
  noteActionErrors,
  openMenuNoteId,
  onGuestNameChange,
  onNoteBodyChange,
  onSubmitNoteForPhoto,
  onToggleReactionForPhoto,
  onToggleNoteMenu,
  onRequestEditNote,
  onEditDraftChange,
  onSaveEditNote,
  onCancelEditNote,
  onRequestDeleteNote,
  onCancelDeleteNote,
  onConfirmDeleteNote,
  onCopyBookLink,
  bookLinkCopied,
  canShareLink = true,
  embeddedInOwnerShell = false,
  floatingRightControls,
  renderDownloadAllButton,
  scrollToSectionId,
  onScrolledToSection,
}: ChapterBookViewProps) {
  const notesByPhoto = useMemo(() => {
    const map = new Map<string, GuestNote[]>();
    for (const note of notes) {
      const list = map.get(note.photoId);
      if (list) list.push(note);
      else map.set(note.photoId, [note]);
    }
    return map;
  }, [notes]);

  const photoIdsWithNotes = useMemo(
    () => new Set(notesByPhoto.keys()),
    [notesByPhoto],
  );

  const book = useMemo(
    () => buildBookStructure(chapter, visibleSubchapters, photoIdsWithNotes),
    [chapter, photoIdsWithNotes, visibleSubchapters],
  );

  const [progress, setProgress] = useState(0);
  const [activeAnchorId, setActiveAnchorId] = useState("book-cover");
  const [tocOpen, setTocOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxExifOpen, setLightboxExifOpen] = useState(false);

  const touchStartRef = useRef({ x: 0, y: 0 });
  const gotoMenuRef = useRef<HTMLDivElement>(null);
  const hasSubchapters = book.sections.some((s) => s.kind === "subchapter");

  const leadPhotoId =
    book.coverPlate?.photo.id ??
    book.allPlates[0]?.photo.id ??
    chapter.photos[0]?.id ??
    "";

  const leadReaction = useMemo(() => {
    const list = reactionsByPhoto[leadPhotoId] ?? [];
    return (
      list.find((r) => r.emoji === HEART_REACTION) ?? {
        emoji: HEART_REACTION,
        count: 0,
        reacted: false,
      }
    );
  }, [leadPhotoId, reactionsByPhoto]);

  const lightboxPlate =
    lightboxIndex !== null ? (book.allPlates[lightboxIndex] ?? null) : null;

  const lightboxReaction = useMemo(() => {
    if (!lightboxPlate) {
      return { emoji: HEART_REACTION, count: 0, reacted: false };
    }
    const list = reactionsByPhoto[lightboxPlate.photo.id] ?? [];
    return (
      list.find((r) => r.emoji === HEART_REACTION) ?? {
        emoji: HEART_REACTION,
        count: 0,
        reacted: false,
      }
    );
  }, [lightboxPlate, reactionsByPhoto]);

  const tocItems = useMemo(() => {
    const items: Array<{ id: string; label: string; count?: number }> = [
      { id: "book-cover", label: "Cover" },
    ];
    for (const section of book.sections) {
      items.push({
        id: section.anchorId,
        label: section.title,
        count: section.photoCount,
      });
    }
    items.push({
      id: "book-guestbook",
      label: "Guestbook",
      count: notes.length,
    });
    return items;
  }, [book.sections, notes.length]);

  const activeGotoLabel = useMemo(() => {
    if (activeAnchorId === "book-cover") return "Go to";
    return (
      tocItems.find((item) => item.id === activeAnchorId)?.label ?? "Go to"
    );
  }, [activeAnchorId, tocItems]);

  // Reading progress bar
  useEffect(() => {
    let rafId = 0;
    const updateProgress = () => {
      rafId = 0;
      const scrollTop = window.scrollY;
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, scrollTop / maxScroll)) : 0;
      setProgress(ratio);
    };
    const handleScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };
    updateProgress();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  // Track active section via IntersectionObserver
  useEffect(() => {
    const anchorIds = tocItems.map((item) => item.id);
    const elements = anchorIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) =>
              Math.abs(a.boundingClientRect.top) -
              Math.abs(b.boundingClientRect.top),
          );
        if (visible[0]?.target.id) {
          setActiveAnchorId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-15% 0px -65% 0px",
        threshold: 0,
      },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [tocItems]);

  // Close Go to dropdown when clicking outside
  useEffect(() => {
    if (!tocOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        gotoMenuRef.current &&
        event.target instanceof Node &&
        !gotoMenuRef.current.contains(event.target)
      ) {
        setTocOpen(false);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [tocOpen]);

  // Smooth scroll to subchapter when triggered from Itinerary modal ("View Day Photos")
  useEffect(() => {
    if (!scrollToSectionId) return;
    const target = document.getElementById(`book-section-${scrollToSectionId}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    onScrolledToSection?.();
  }, [onScrolledToSection, scrollToSectionId]);

  const showPrevLightbox = useCallback(() => {
    setLightboxIndex((current) => {
      if (current === null || book.allPlates.length === 0) return current;
      return (current - 1 + book.allPlates.length) % book.allPlates.length;
    });
  }, [book.allPlates.length]);

  const showNextLightbox = useCallback(() => {
    setLightboxIndex((current) => {
      if (current === null || book.allPlates.length === 0) return current;
      return (current + 1) % book.allPlates.length;
    });
  }, [book.allPlates.length]);

  // Lightbox keyboard handling
  useEffect(() => {
    if (lightboxIndex === null && !tocOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (lightboxIndex !== null) {
          setLightboxIndex(null);
          return;
        }
        if (tocOpen) {
          setTocOpen(false);
          return;
        }
      }
      if (lightboxIndex !== null) {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          showPrevLightbox();
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          showNextLightbox();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, showNextLightbox, showPrevLightbox, tocOpen]);

  function scrollToAnchor(anchorId: string) {
    setTocOpen(false);
    const el = document.getElementById(anchorId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const coverCountries = formatCountriesDisplay(getChapterCountries(chapter), {
    maxVisible: 3,
    separator: " · ",
  });
  const coverMetaParts = [
    chapter.dateRange && chapter.dateRange !== "UNDATED CHAPTER"
      ? chapter.dateRange
      : null,
    [chapter.city, coverCountries].filter(Boolean).join(", ") || null,
    chapter.category || null,
  ].filter(Boolean);

  const chapterSubtitle =
    chapter.subtitle?.trim() &&
    chapter.subtitle.trim() !== "A quiet collection of moments."
      ? chapter.subtitle.trim()
      : null;

  const sectionCount = book.sections.filter(
    (s) => s.kind === "subchapter",
  ).length;

  return (
    <article
      className={`book-shell ${embeddedInOwnerShell ? "book-shell-embedded" : ""}`}
      aria-label={`${chapter.title} photo book`}
    >
      {/* Hairline Reading Progress Bar */}
      <div className="book-progress-track" aria-hidden="true">
        <div
          className="book-progress-fill"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      {/* Minimal Floating Reading Chrome (Top-Left Go to Pill + Top-Right Mode Switch) */}
      <div className="book-floating-chrome">
        <div className="book-goto-wrap" ref={gotoMenuRef}>
          <button
            type="button"
            className={`book-goto-pill ${tocOpen ? "is-open" : ""}`}
            aria-expanded={tocOpen}
            aria-controls="book-goto-menu"
            onClick={() => setTocOpen((v) => !v)}
          >
            <span>{activeGotoLabel}</span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 6l4 4 4-4" />
            </svg>
          </button>

          {tocOpen && (
            <nav
              id="book-goto-menu"
              className="book-goto-menu"
              aria-label="Jump to book section"
            >
              <ol className="book-toc-list">
                {tocItems.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={activeAnchorId === item.id ? "is-active" : ""}
                      onClick={() => scrollToAnchor(item.id)}
                    >
                      <span>{item.label}</span>
                      {typeof item.count === "number" && (
                        <small>{item.count}</small>
                      )}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
        </div>

        {floatingRightControls && (
          <div className="book-floating-right">{floatingRightControls}</div>
        )}
      </div>

      {/* 1. Opening Title Spread (Book Cover) */}
      <header id="book-cover" className="book-cover-spread">
        <div className="book-cover-copy">
          <p className="book-kicker">{eyebrow}</p>
          {coverMetaParts.length > 0 && (
            <p className="book-cover-meta">
              {coverMetaParts.join(" · ")}
            </p>
          )}
          <h1 className="book-cover-title">{chapter.title}</h1>
          {chapterSubtitle && (
            <p className="book-cover-subtitle">{chapterSubtitle}</p>
          )}
          <div className="book-cover-byline">
            {creatorProfile && (
              <Link
                className="book-creator-link"
                href={`/u/${creatorProfile.username}`}
              >
                {creatorProfile.avatarUrl ? (
                  <Image
                    src={creatorProfile.avatarUrl}
                    alt=""
                    width={22}
                    height={22}
                    unoptimized
                  />
                ) : (
                  <span className="book-creator-initial" aria-hidden="true">
                    {(creatorProfile.displayName || creatorProfile.username)
                      .replace(/^@/, "")
                      .charAt(0)
                      .toUpperCase()}
                  </span>
                )}
                <span>
                  By {creatorProfile.displayName || `@${creatorProfile.username}`}
                </span>
              </Link>
            )}
            <span className="book-cover-counts">
              {sectionCount > 0
                ? `${sectionCount} ${sectionCount === 1 ? "section" : "sections"} · `
                : ""}
              {book.totalPhotographs}{" "}
              {book.totalPhotographs === 1 ? "photograph" : "photographs"}
            </span>
            {canShareLink && (
              <button
                type="button"
                className={`book-cover-share-btn ${bookLinkCopied ? "is-copied" : ""}`}
                onClick={onCopyBookLink}
                aria-label={bookLinkCopied ? "Book link copied" : "Copy Book link"}
              >
                {bookLinkCopied ? (
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 18 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 9.5 7.2 12.7 14 5.5" />
                  </svg>
                ) : (
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 18 18"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m7.2 10.8 3.6-3.6M6.4 6.1l1.1-1.1a3 3 0 0 1 4.2 4.2l-1.1 1.1M7.4 7.7l-1.1 1.1a3 3 0 1 0 4.2 4.2l1.1-1.1" />
                  </svg>
                )}
                <span>{bookLinkCopied ? "Copied" : "Share"}</span>
              </button>
            )}
          </div>

          {chapter.parent && (
            <Link
              className="book-parent-link"
              href={`/c/${chapter.parent.shareToken}?view=book`}
            >
              Part of {chapter.parent.title} ↗
            </Link>
          )}
        </div>

        {book.coverPlate && (
          <figure
            className={`book-cover-plate-wrap is-shape-${book.coverPlate.shape}`}
          >
            <button
              type="button"
              className="book-plate-trigger book-cover-plate-trigger"
              onClick={() => {
                if (book.coverPlate && book.coverPlate.globalIndex >= 0) {
                  setLightboxExifOpen(false);
                  setLightboxIndex(book.coverPlate.globalIndex);
                }
              }}
              aria-label={`Inspect cover photograph: ${book.coverPlate.photo.caption || chapter.title}`}
            >
              <div
                className="book-plate-frame"
                style={{ aspectRatio: book.coverPlate.cssAspectRatio }}
              >
                <Image
                  src={book.coverPlate.photo.src}
                  alt={book.coverPlate.photo.alt}
                  width={book.coverPlate.width}
                  height={book.coverPlate.height}
                  sizes="(min-width: 900px) 620px, 80vw"
                  priority
                  loading="eager"
                  decoding="async"
                  unoptimized
                />
              </div>
            </button>
            {book.coverPlate.photo.caption && (
              <figcaption className="book-plate-caption">
                <p>{book.coverPlate.photo.caption}</p>
              </figcaption>
            )}
            {(notesByPhoto.get(book.coverPlate.photo.id)?.length ?? 0) > 0 && (
              <BookMarginNotesBlock
                notes={notesByPhoto.get(book.coverPlate.photo.id) ?? []}
                inline
                onViewGuestbook={() => scrollToAnchor("book-guestbook")}
              />
            )}
          </figure>
        )}

        {hasSubchapters && (
          <nav
            className="book-jump-strip"
            aria-label="Jump to section"
          >
            {book.sections
              .filter((section) => section.kind === "subchapter")
              .map((section, idx) => (
                <button
                  key={section.id}
                  type="button"
                  className="book-jump-pill"
                  onClick={() => scrollToAnchor(section.anchorId)}
                >
                  <span>{String(idx + 1).padStart(2, "0")}</span>
                  <strong>{section.title}</strong>
                </button>
              ))}
          </nav>
        )}
      </header>

      {/* 2. Continuous Curated Flow & Subchapter Dividers */}
      <div className="book-flow">
        {book.sections.map((section) => (
          <section
            key={section.id}
            id={section.anchorId}
            className={`book-section ${
              section.kind === "subchapter" ? "is-subchapter" : "is-main"
            }`}
            aria-label={section.title}
          >
            {section.kind === "subchapter" && (
              <header className="book-section-divider">
                <div className="book-section-divider-meta">
                  <p className="book-section-index">
                    {section.indexLabel}
                    {section.location ? ` · ${section.location}` : ""}
                  </p>
                  {section.tag && (
                    <span className="subchapter-tag-pill">{section.tag}</span>
                  )}
                </div>
                <h2 className="book-section-title">{section.title}</h2>
                {section.subtitle && (
                  <p className="book-section-story">{section.subtitle}</p>
                )}
                <div className="book-hairline" aria-hidden="true" />
              </header>
            )}

            <div className="book-rows">
              {section.rows.map((row) => {
                if (row.kind === "spread") {
                  return (
                    <div
                      key={row.key}
                      className={`book-row book-row-spread is-${row.stagger}`}
                    >
                      {row.plates.map((plate, plateIdx) => (
                        <BookPlateFigure
                          key={plate.photo.id}
                          plate={plate}
                          spreadPosition={plateIdx === 0 ? "first" : "second"}
                          onOpen={() => {
                            setLightboxExifOpen(false);
                            setLightboxIndex(plate.globalIndex);
                          }}
                        />
                      ))}
                    </div>
                  );
                }

                const plateNotes = notesByPhoto.get(row.plate.photo.id) ?? [];
                const hasNotes = plateNotes.length > 0;

                return (
                  <div
                    key={row.key}
                    className={`book-row book-row-solo is-slot-${row.slot} is-shape-${row.plate.shape} ${
                      hasNotes ? "has-margin-notes" : ""
                    }`}
                  >
                    <BookPlateFigure
                      plate={row.plate}
                      onOpen={() => {
                        setLightboxExifOpen(false);
                        setLightboxIndex(row.plate.globalIndex);
                      }}
                    />
                    {hasNotes && (
                      <BookMarginNotesBlock
                        notes={plateNotes}
                        onViewGuestbook={() => scrollToAnchor("book-guestbook")}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* 3. Closing Colophon & End-of-Book Guestbook */}
      <footer id="book-guestbook" className="book-colophon">
        <div className="book-colophon-rule" aria-hidden="true" />

        <div className="book-colophon-head">
          <p className="book-kicker">COLOPHON</p>
          <h2>{chapter.title}</h2>
          <p className="book-colophon-meta">
            {[
              chapter.dateRange && chapter.dateRange !== "UNDATED CHAPTER"
                ? chapter.dateRange
                : null,
              creatorProfile
                ? `Photographed by ${creatorProfile.displayName || `@${creatorProfile.username}`}`
                : null,
              `${book.totalPhotographs} ${book.totalPhotographs === 1 ? "photograph" : "photographs"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>

          <div className="book-colophon-actions">
            {downloadsAvailable && renderDownloadAllButton?.()}
            {canShareLink && (
              <button
                type="button"
                className="book-colophon-btn"
                onClick={onCopyBookLink}
              >
                {bookLinkCopied ? "Book Link Copied" : "Share Book Link"}
              </button>
            )}
            <button
              type="button"
              className="book-colophon-btn"
              onClick={() => scrollToAnchor("book-cover")}
            >
              Back to top ↑
            </button>
          </div>
        </div>

        {(interactionsEnabled || isDemo) && leadPhotoId && (
          <section className="book-guestbook" aria-label="Guestbook">
            <div className="book-guestbook-header">
              <div>
                <p className="book-kicker">GUESTBOOK</p>
                <h3>Margin Notes &amp; Appreciation</h3>
              </div>
              <button
                type="button"
                className={`reaction-pill heart-reaction ${
                  leadReaction.reacted ? "reaction-selected" : ""
                }`}
                onClick={() => onToggleReactionForPhoto(leadPhotoId)}
                aria-pressed={leadReaction.reacted}
                aria-label={`${leadReaction.reacted ? "Unlike" : "Like"} chapter, ${leadReaction.count} ${
                  leadReaction.count === 1 ? "heart" : "hearts"
                }`}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill={leadReaction.reacted ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
                </svg>
                <span>{leadReaction.count}</span>
              </button>
            </div>

            {notes.length > 0 ? (
              <div className="book-guestbook-notes">
                {notes.map((note) => {
                  const hasMenu = Boolean(note.canEdit || note.canDelete);
                  const menuOpen = openMenuNoteId === note.id;
                  const editing = editingNoteId === note.id;
                  const confirming = confirmingNoteId === note.id;
                  const saving = savingNoteId === note.id;
                  const deleting = deletingNoteId === note.id;
                  const actionError = noteActionErrors[note.id];

                  return (
                    <article key={note.id} className="book-note-card">
                      <div className="note-header">
                        <span className="note-avatar" aria-hidden="true">
                          {note.initials}
                        </span>
                        <div className="note-author">
                          <strong>{note.author}</strong>
                          <span>
                            {note.date}
                            {note.edited ? " · Edited" : ""}
                          </span>
                        </div>
                        {hasMenu && !editing && (
                          <div className="note-actions" data-note-action-menu>
                            <button
                              type="button"
                              className="note-menu-trigger"
                              aria-label={`More options for note by ${note.author}`}
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                              onClick={() => onToggleNoteMenu(note.id)}
                            >
                              ···
                            </button>
                            {menuOpen && (
                              <div className="note-menu" role="menu">
                                {note.canEdit && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      onToggleNoteMenu(note.id);
                                      onRequestEditNote(note);
                                    }}
                                  >
                                    Edit
                                  </button>
                                )}
                                {note.canDelete && (
                                  <button
                                    type="button"
                                    className="note-menu-danger"
                                    role="menuitem"
                                    onClick={() => {
                                      onToggleNoteMenu(note.id);
                                      onRequestDeleteNote(note.id);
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
                            onSaveEditNote(note.id);
                          }}
                        >
                          <label
                            className="sr-only"
                            htmlFor={`book-edit-note-${note.id}`}
                          >
                            Edit note by {note.author}
                          </label>
                          <textarea
                            id={`book-edit-note-${note.id}`}
                            value={editDraft}
                            maxLength={400}
                            rows={3}
                            disabled={saving}
                            onChange={(event) =>
                              onEditDraftChange(event.target.value)
                            }
                          />
                          <div className="note-edit-actions">
                            <button type="submit" disabled={saving}>
                              {saving ? "Saving..." : "Save"}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={onCancelEditNote}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <p className="book-note-body">{note.body}</p>
                      )}

                      {note.canDelete && confirming && (
                        <div className="note-delete-confirm">
                          <button
                            className="note-delete-confirm-action"
                            type="button"
                            disabled={deleting}
                            onClick={() => onConfirmDeleteNote(note.id)}
                          >
                            {deleting ? "Deleting..." : "Delete"}
                          </button>
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={onCancelDeleteNote}
                          >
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
                })}
              </div>
            ) : (
              <p className="book-guestbook-empty">
                No notes yet. Leave a quiet note for the creator below.
              </p>
            )}

            <form
              className="book-guestbook-form"
              onSubmit={(event) => onSubmitNoteForPhoto(leadPhotoId, event)}
            >
              <div className="book-guestbook-form-grid">
                <input
                  type="text"
                  value={guestName}
                  maxLength={60}
                  placeholder="Your name"
                  aria-label="Your name"
                  onChange={(event) => onGuestNameChange(event.target.value)}
                  required
                />
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  className="sr-only"
                  aria-hidden="true"
                />
                <textarea
                  value={noteBody}
                  maxLength={400}
                  rows={3}
                  placeholder="Write a margin note..."
                  aria-label="Write a margin note"
                  onChange={(event) => onNoteBodyChange(event.target.value)}
                  required
                />
              </div>
              <div className="book-guestbook-form-footer">
                {interactionMessage ? (
                  <p className="interaction-feedback" role="status">
                    {interactionMessage}
                  </p>
                ) : (
                  <span className="book-guestbook-hint">
                    No sign-in required.
                  </span>
                )}
                <button
                  type="submit"
                  className="book-guestbook-submit"
                  disabled={interactionPending}
                >
                  {interactionPending ? "Sending..." : "Leave Note"}
                </button>
              </div>
            </form>
          </section>
        )}
      </footer>

      {/* 5. Tap-to-Inspect Lightbox */}
      {lightboxPlate && lightboxIndex !== null && (
        <section
          className="book-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Photograph ${lightboxPlate.plateNumber} of ${book.allPlates.length}`}
          onTouchStart={(event) => {
            touchStartRef.current = {
              x: event.touches[0].clientX,
              y: event.touches[0].clientY,
            };
          }}
          onTouchEnd={(event) => {
            const dx = touchStartRef.current.x - event.changedTouches[0].clientX;
            const dy = Math.abs(
              touchStartRef.current.y - event.changedTouches[0].clientY,
            );
            if (Math.abs(dx) > 55 && dy < 90) {
              if (dx > 0) showNextLightbox();
              else showPrevLightbox();
            }
          }}
        >
          <header className="book-lightbox-bar">
            <div className="book-lightbox-counter">
              <strong>
                {String(lightboxIndex + 1).padStart(2, "0")} /{" "}
                {String(book.allPlates.length).padStart(2, "0")}
              </strong>
              <span>{lightboxPlate.sectionTitle}</span>
            </div>

            <div className="book-lightbox-actions">
              <button
                type="button"
                className={`book-lightbox-btn ${
                  lightboxReaction.reacted ? "is-active" : ""
                }`}
                aria-pressed={lightboxReaction.reacted}
                aria-label={`${lightboxReaction.reacted ? "Unlike" : "Like"} photo`}
                onClick={() => onToggleReactionForPhoto(lightboxPlate.photo.id)}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill={lightboxReaction.reacted ? "currentColor" : "none"}
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
                </svg>
                <span>{lightboxReaction.count}</span>
              </button>

              <button
                type="button"
                className={`book-lightbox-btn ${
                  lightboxExifOpen ? "is-active" : ""
                }`}
                aria-pressed={lightboxExifOpen}
                onClick={() => setLightboxExifOpen((v) => !v)}
              >
                EXIF
              </button>

              {downloadsAvailable && (
                <a
                  className="book-lightbox-btn"
                  href={
                    lightboxPlate.photo.downloadUrl ??
                    (lightboxPlate.photo.mediaType === "video"
                      ? lightboxPlate.photo.videoSrc ?? lightboxPlate.photo.src
                      : lightboxPlate.photo.src)
                  }
                  download={!lightboxPlate.photo.downloadUrl}
                  aria-label={
                    lightboxPlate.photo.mediaType === "video"
                      ? "Download Video"
                      : "Download HD"
                  }
                >
                  {lightboxPlate.photo.mediaType === "video"
                    ? "Download Video"
                    : "Download HD"}
                </a>
              )}

              <button
                type="button"
                className="book-lightbox-close"
                onClick={() => setLightboxIndex(null)}
                aria-label="Close lightbox"
              >
                ×
              </button>
            </div>
          </header>

          <div
            className="book-lightbox-stage"
            onClick={(event) => {
              if (event.target === event.currentTarget) setLightboxIndex(null);
            }}
          >
            {book.allPlates.length > 1 && (
              <button
                type="button"
                className="book-lightbox-nav is-prev"
                aria-label="Previous photograph"
                onClick={showPrevLightbox}
              >
                ←
              </button>
            )}

            {lightboxPlate.photo.mediaType === "video" &&
            lightboxPlate.photo.videoSrc ? (
              <video
                key={lightboxPlate.photo.id}
                className="book-lightbox-video"
                controls
                playsInline
                preload="metadata"
                poster={lightboxPlate.photo.src}
                onClick={(event) => event.stopPropagation()}
              >
                <source
                  src={lightboxPlate.photo.videoSrc}
                  type={lightboxPlate.photo.videoMimeType ?? undefined}
                />
              </video>
            ) : (
              <Image
                key={lightboxPlate.photo.id}
                className="book-lightbox-img"
                src={lightboxPlate.photo.src}
                alt={lightboxPlate.photo.alt}
                width={lightboxPlate.width}
                height={lightboxPlate.height}
                sizes="100vw"
                loading="eager"
                decoding="sync"
                unoptimized
              />
            )}

            {book.allPlates.length > 1 && (
              <button
                type="button"
                className="book-lightbox-nav is-next"
                aria-label="Next photograph"
                onClick={showNextLightbox}
              >
                →
              </button>
            )}
          </div>

          <footer className="book-lightbox-footer">
            {lightboxPlate.photo.caption && (
              <p className="book-lightbox-caption">
                {lightboxPlate.photo.caption}
              </p>
            )}
            {lightboxExifOpen && (
              <div className="book-lightbox-exif">
                <BookExifDetails photo={lightboxPlate.photo} />
              </div>
            )}
          </footer>
        </section>
      )}
    </article>
  );
}

function BookMarginNotesBlock({
  notes,
  inline = false,
  onViewGuestbook,
}: {
  notes: GuestNote[];
  inline?: boolean;
  onViewGuestbook: () => void;
}) {
  const visible = notes.slice(0, 3);
  const remaining = notes.length - visible.length;

  return (
    <aside
      className={`book-margin-notes ${inline ? "is-inline" : ""}`}
      aria-label="Reader margin notes"
    >
      <p className="book-margin-notes-kicker">
        {notes.length === 1 ? "MARGIN NOTE" : `${notes.length} MARGIN NOTES`}
      </p>
      <div className="book-margin-notes-list">
        {visible.map((note) => (
          <blockquote key={note.id} className="book-margin-quote">
            <p>&ldquo;{note.body}&rdquo;</p>
            <footer>
              <span>{note.author}</span>
              <small>{note.date}</small>
            </footer>
          </blockquote>
        ))}
      </div>
      {remaining > 0 && (
        <button
          type="button"
          className="book-margin-notes-more"
          onClick={onViewGuestbook}
        >
          +{remaining} more in Guestbook ↓
        </button>
      )}
    </aside>
  );
}

function BookPlateFigure({
  plate,
  spreadPosition,
  onOpen,
}: {
  plate: BookPlate;
  spreadPosition?: "first" | "second";
  onOpen: () => void;
}) {
  const eager = plate.globalIndex < 2;
  const sizes =
    plate.shape === "landscape"
      ? "(min-width: 900px) 640px, 80vw"
      : "(min-width: 900px) 440px, 58vw";

  return (
    <figure
      className={`book-plate is-shape-${plate.shape} ${
        spreadPosition
          ? `is-spread-${spreadPosition} is-mobile-slot-${plate.mobileSlot}`
          : ""
      }`}
    >
      <button
        type="button"
        className="book-plate-trigger"
        onClick={onOpen}
        aria-label={`Inspect photograph${
          plate.photo.caption ? `: ${plate.photo.caption}` : ""
        }`}
      >
        <div
          className="book-plate-frame"
          style={{ aspectRatio: plate.cssAspectRatio }}
        >
          <Image
            src={plate.photo.src}
            alt={plate.photo.alt}
            width={plate.width}
            height={plate.height}
            sizes={sizes}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            unoptimized
          />
          {plate.photo.mediaType === "video" && (
            <span className="media-video-badge" aria-hidden="true">
              <svg viewBox="0 0 16 16">
                <path d="M5 3.5l8 4.5-8 4.5V3.5z" fill="currentColor" />
              </svg>
              {plate.photo.videoDurationSeconds != null
                ? formatVideoDuration(plate.photo.videoDurationSeconds)
                : "Video"}
            </span>
          )}
        </div>
      </button>

      {plate.photo.caption && (
        <figcaption className="book-plate-caption">
          <p>{plate.photo.caption}</p>
        </figcaption>
      )}
    </figure>
  );
}

function BookExifDetails({ photo }: { photo: Photo }) {
  const { camera, lens, aperture, shutterSpeed, iso, gpsLatitude, gpsLongitude } =
    photo.exif;
  const aperturePart = lens.toLowerCase().includes(aperture.toLowerCase())
    ? null
    : aperture;
  const line = [
    camera,
    lens,
    aperturePart,
    shutterSpeed || null,
    `ISO ${iso ?? "unavailable"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const hasGps =
    typeof gpsLatitude === "number" &&
    typeof gpsLongitude === "number" &&
    Number.isFinite(gpsLatitude) &&
    Number.isFinite(gpsLongitude);
  const gpsLabel = hasGps
    ? `${Math.abs(gpsLatitude).toFixed(4)}° ${gpsLatitude >= 0 ? "N" : "S"}, ${Math.abs(
        gpsLongitude,
      ).toFixed(4)}° ${gpsLongitude >= 0 ? "E" : "W"}`
    : null;

  return (
    <>
      <span>{line}</span>
      {hasGps && gpsLabel && (
        <a
          className="photo-exif-gps"
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${gpsLatitude},${gpsLongitude}`,
          )}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>{gpsLabel}</span>
          <span aria-hidden="true">↗</span>
        </a>
      )}
    </>
  );
}
