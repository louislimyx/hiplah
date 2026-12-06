"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { Chapter, GuestNote, Photo, Reaction } from "@/types/chapter";

interface ChapterViewerProps {
  chapter: Chapter;
  eyebrow?: string;
  interactionsEnabled?: boolean;
  isOwner?: boolean;
  shareToken?: string;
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
  return (
    <div
      className={`photo-stage ${photo.orientation === "portrait" ? "photo-stage-portrait" : ""} ${cinema ? "photo-stage-cinema" : ""}`}
      style={{
        "--photo-aspect-ratio": photo.aspectRatio,
      } as CSSProperties}
      onClick={onToggleCinema}
      onTouchStart={(event) => onTouchStart(event.touches[0].clientX, event.touches[0].clientY)}
      onTouchEnd={(event) => onTouchEnd(event.changedTouches[0].clientX, event.changedTouches[0].clientY)}
      role="button"
      tabIndex={0}
      aria-label={cinema ? `Exit cinema view. ${photo.alt}` : `Open cinema view. ${photo.alt}`}
    >
      <Image
        key={`photo-${photo.id}`}
        className="photo-main"
        src={photo.src}
        alt={photo.alt}
        fill
        sizes={cinema ? "100vw" : "(min-width: 1024px) 72vw, 100vw"}
        priority={index === 0}
        unoptimized
      />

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
  const href = photo.downloadUrl ?? photo.src;
  const desktopDownload = !photo.downloadUrl;

  return (
    <>
      <a
        className="hd-download-desktop"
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
        <span>Download HD</span>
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
  isOwner = false,
  shareToken = "",
}: ChapterViewerProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [metadataVisible, setMetadataVisible] = useState(true);
  const [cinema, setCinema] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [reactionsByPhoto, setReactionsByPhoto] = useState<Record<string, LiveReaction[]>>(
    () => groupInitialReactions(chapter.reactions),
  );
  const [notes, setNotes] = useState(chapter.guestNotes);
  const [guestName, setGuestName] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [interactionMessage, setInteractionMessage] = useState("");
  const [interactionPending, setInteractionPending] = useState(false);
  const [confirmingNoteId, setConfirmingNoteId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const metadataId = useId();
  const filmstripRef = useRef<HTMLDivElement>(null);
  const visitorIdRef = useRef("");
  const touchStart = useRef({ x: 0, y: 0 });
  const touchMoved = useRef(false);

  const activePhoto = chapter.photos[activeIndex];
  const visibleNotes = interactionsEnabled
    ? notes.filter((note) => note.photoId === activePhoto.id)
    : notes;
  const activeReactions = reactionsByPhoto[activePhoto.id] ?? [];

  useEffect(() => {
    if (!interactionsEnabled || !shareToken) return;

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
          isReactionMap(payload.reactions) ? payload.reactions : {},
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
  }, [interactionsEnabled, shareToken]);

  useEffect(() => {
    if (!shareToken || isOwner) return;
    const storageKey = `hiplah_viewed_${shareToken}`;
    if (window.sessionStorage.getItem(storageKey)) return;
    window.sessionStorage.setItem(storageKey, "true");
    void fetch(`/api/chapters/${encodeURIComponent(shareToken)}/view`, {
      method: "POST",
    }).then((response) => {
      if (!response.ok) window.sessionStorage.removeItem(storageKey);
    }).catch(() => window.sessionStorage.removeItem(storageKey));
  }, [isOwner, shareToken]);

  useEffect(() => {
    if (!shareCopied) return;
    const timer = window.setTimeout(() => setShareCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [shareCopied]);

  const changePhoto = useCallback((index: number) => {
    setConfirmingNoteId(null);
    setActiveIndex(index);
  }, []);

  const showPrevious = useCallback(() => {
    setConfirmingNoteId(null);
    setActiveIndex((current) => (current - 1 + chapter.photos.length) % chapter.photos.length);
  }, [chapter.photos.length]);

  const showNext = useCallback(() => {
    setConfirmingNoteId(null);
    setActiveIndex((current) => (current + 1) % chapter.photos.length);
  }, [chapter.photos.length]);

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
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        showPrevious();
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        showNext();
      }
      if (event.key === "Escape" && cinema) setCinema(false);
      if (event.key === "Escape") setConfirmingNoteId(null);
      if (event.key.toLowerCase() === "f") setCinema((current) => !current);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [cinema, showNext, showPrevious]);

  useEffect(() => {
    const activeThumbnail = filmstripRef.current?.querySelector<HTMLElement>(`[data-photo-id="${activePhoto.id}"]`);
    activeThumbnail?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [activePhoto.id]);

  useEffect(() => {
    const landscapeQuery = window.matchMedia("(max-width: 1024px) and (orientation: landscape)");
    const enterCinemaWhenLandscape = () => {
      if (landscapeQuery.matches) setCinema(true);
    };
    landscapeQuery.addEventListener("change", enterCinemaWhenLandscape);
    enterCinemaWhenLandscape();
    return () => landscapeQuery.removeEventListener("change", enterCinemaWhenLandscape);
  }, []);

  async function toggleReaction(emoji: string) {
    const current = activeReactions.find((reaction) => reaction.emoji === emoji);
    if (!current) return;
    const previous = activeReactions;
    const optimistic = previous.map((reaction) =>
      reaction.emoji === emoji
        ? {
            ...reaction,
            reacted: !reaction.reacted,
            count: Math.max(0, reaction.count + (reaction.reacted ? -1 : 1)),
          }
        : reaction,
    );
    setReactionsByPhoto((state) => ({
      ...state,
      [activePhoto.id]: optimistic,
    }));
    setInteractionMessage("");

    if (!interactionsEnabled || !shareToken) return;
    if (!visitorIdRef.current) {
      setReactionsByPhoto((state) => ({ ...state, [activePhoto.id]: previous }));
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
            photoId: activePhoto.id,
            emoji,
            visitorId: visitorIdRef.current,
          }),
        },
      );
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Unable to update reaction.");
      setReactionsByPhoto((state) => ({
        ...state,
        [activePhoto.id]: Array.isArray(payload.reactions)
          ? payload.reactions
          : previous,
      }));
    } catch (error) {
      setReactionsByPhoto((state) => ({ ...state, [activePhoto.id]: previous }));
      setInteractionMessage(
        error instanceof Error ? error.message : "Unable to update reaction.",
      );
    }
  }

  async function submitNote(formData: FormData) {
    if (!interactionsEnabled || !shareToken) return;
    const body = String(formData.get("body") ?? "");
    const authorName = String(formData.get("guestName") ?? "");
    const website = String(formData.get("website") ?? "");
    setInteractionPending(true);
    setInteractionMessage("");

    try {
      const response = await fetch(
        `/api/chapters/${encodeURIComponent(shareToken)}/notes`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photoId: activePhoto.id,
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

  async function deleteNote(noteId: string) {
    if (!isOwner || !shareToken || deletingNoteId) return;
    setDeletingNoteId(noteId);
    setInteractionMessage("");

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
      setInteractionMessage(
        error instanceof Error ? error.message : "Unable to delete note.",
      );
    } finally {
      setDeletingNoteId(null);
    }
  }

  async function copyMagicLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = window.location.href;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      textArea.remove();
    }
    setShareCopied(true);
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

  return (
    <main
      id="chapter"
      className={`chapter-shell ${activePhoto.orientation === "portrait" ? "chapter-shell-portrait" : ""}`}
    >
      <section
        className={`viewer-main ${activePhoto.orientation === "portrait" ? "viewer-main-portrait" : ""}`}
        aria-label="Chapter photos"
      >
        <PhotoStage {...stageProps} />
        {activePhoto.orientation === "portrait" && (
          <aside className="portrait-editorial-panel" aria-label="Photo and chapter details">
            <div className="portrait-photo-details">
              <div className="portrait-detail-topline">
                <span aria-label={`Photo ${activeIndex + 1} of ${chapter.photos.length}`}>
                  {String(activeIndex + 1).padStart(2, "0")} / {String(chapter.photos.length).padStart(2, "0")}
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
                  {formatExifDetails(activePhoto)}
                </div>
              )}
              <div className="portrait-actions">
                <HdDownloadActions photo={activePhoto} />
                {shareToken && <DownloadAllButton shareToken={shareToken} />}
                <button className="share-inline-button" type="button" onClick={copyMagicLink}>
                  <svg width="14" height="14" viewBox="0 0 18 18" stroke="currentColor" fill="none" aria-hidden="true">
                    <path d="m7.2 10.8 3.6-3.6M6.4 6.1l1.1-1.1a3 3 0 0 1 4.2 4.2l-1.1 1.1M7.4 7.7l-1.1 1.1a3 3 0 1 0 4.2 4.2l1.1-1.1" />
                  </svg>
                  <span className="viewer-share-label">
                    {shareCopied ? "Copied" : "Share Magic Link"}
                  </span>
                </button>
              </div>
            </div>

            <div className="portrait-divider" />

            <div className="portrait-chapter-copy">
              <p className="chapter-kicker">{eyebrow}</p>
              <h2>{chapter.title}</h2>
              <p>{chapter.subtitle}</p>
              <div className="chapter-meta">
                <span>{chapter.dateRange}</span>
                {chapter.location && <span>{chapter.location}</span>}
              </div>
            </div>

            <div className="portrait-interactions">
              <div className="reactions-block">
                <p className="sidebar-label">Reactions</p>
                <div className="reaction-list">
                  {activeReactions.map((reaction) => {
                    return (
                      <button
                        className={`reaction-pill ${reaction.reacted ? "reaction-selected" : ""}`}
                        type="button"
                        key={reaction.emoji}
                        onClick={() => toggleReaction(reaction.emoji)}
                        aria-pressed={reaction.reacted}
                        aria-label={`${reaction.emoji} reaction, ${reaction.count}`}
                      >
                        <span aria-hidden="true">{reaction.emoji}</span>
                        <span>{reaction.count}</span>
                      </button>
                    );
                  })}
                </div>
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
                  canDelete={isOwner}
                  confirming={confirmingNoteId === note.id}
                  deleting={deletingNoteId === note.id}
                  onRequestDelete={setConfirmingNoteId}
                  onCancelDelete={() => setConfirmingNoteId(null)}
                  onConfirmDelete={deleteNote}
                />
              ))}
            </div>
            {interactionsEnabled && (
              <InteractionForm
                guestName={guestName}
                noteBody={noteBody}
                message={interactionMessage}
                pending={interactionPending}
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
            <span>{activePhoto.exif.camera}</span>
          </div>
          <div className="photo-tools">
            <span className="photo-counter" aria-label={`Photo ${activeIndex + 1} of ${chapter.photos.length}`}>
              {String(activeIndex + 1).padStart(2, "0")} / {String(chapter.photos.length).padStart(2, "0")}
            </span>
            <button
              className="exif-toggle"
              type="button"
              onClick={() => setMetadataVisible((current) => !current)}
              aria-pressed={metadataVisible}
              aria-controls={metadataId}
            >
              EXIF
            </button>
            <HdDownloadActions photo={activePhoto} />
            {shareToken && <DownloadAllButton shareToken={shareToken} />}
            <button
              className="share-inline-button"
              type="button"
              onClick={copyMagicLink}
            >
              <svg width="14" height="14" viewBox="0 0 18 18" stroke="currentColor" fill="none" aria-hidden="true">
                <path d="m7.2 10.8 3.6-3.6M6.4 6.1l1.1-1.1a3 3 0 0 1 4.2 4.2l-1.1 1.1M7.4 7.7l-1.1 1.1a3 3 0 1 0 4.2 4.2l1.1-1.1" />
              </svg>
              <span className="viewer-share-label">
                {shareCopied ? "Copied" : "Share Magic Link"}
              </span>
            </button>
          </div>
        </div>
        {metadataVisible && (
          <div className="photo-exif-details" id={metadataId}>
            {formatExifDetails(activePhoto)}
          </div>
        )}

        <div ref={filmstripRef} className="filmstrip" aria-label="Photo filmstrip">
          {chapter.photos.map((photo, index) => (
            <button
              className={`thumbnail ${index === activeIndex ? "thumbnail-active" : ""}`}
              data-photo-id={photo.id}
              type="button"
              key={photo.id}
              onClick={() => changePhoto(index)}
              aria-label={`View photo ${index + 1}: ${photo.caption}`}
              aria-current={index === activeIndex ? "true" : undefined}
            >
              <Image src={photo.thumbSrc ?? photo.src} alt="" fill sizes="120px" unoptimized />
              <span>{String(index + 1).padStart(2, "0")}</span>
            </button>
          ))}
        </div>
      </section>
      <div className={`toast ${shareCopied ? "toast-visible" : ""}`} role="status" aria-live="polite">
        Magic link copied
      </div>

      <section className="chapter-intro" aria-labelledby="chapter-title">
        <div>
          <p className="chapter-kicker">{eyebrow}</p>
          <h1 id="chapter-title">{chapter.title}</h1>
        </div>
        <div className="chapter-summary">
          <p>{chapter.subtitle}</p>
          <div className="chapter-meta">
            <span>{chapter.dateRange}</span>
            {chapter.location && <span>{chapter.location}</span>}
          </div>
        </div>
      </section>

      <aside className="notes-sidebar" aria-label="Guest notes and reactions">
          <div className="reactions-block">
            <p className="sidebar-label">Reactions</p>
            <div className="reaction-list">
              {activeReactions.map((reaction) => {
                return (
                  <button
                    className={`reaction-pill ${reaction.reacted ? "reaction-selected" : ""}`}
                    type="button"
                    key={reaction.emoji}
                    onClick={() => toggleReaction(reaction.emoji)}
                    aria-pressed={reaction.reacted}
                    aria-label={`${reaction.emoji} reaction, ${reaction.count}`}
                  >
                    <span aria-hidden="true">{reaction.emoji}</span>
                    <span>{reaction.count}</span>
                  </button>
                );
              })}
            </div>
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
                canDelete={isOwner}
                confirming={confirmingNoteId === note.id}
                deleting={deletingNoteId === note.id}
                onRequestDelete={setConfirmingNoteId}
                onCancelDelete={() => setConfirmingNoteId(null)}
                onConfirmDelete={deleteNote}
              />
            ))}
          </div>
        {interactionsEnabled && (
          <InteractionForm
            guestName={guestName}
            noteBody={noteBody}
            message={interactionMessage}
            pending={interactionPending}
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
            <div className="reaction-list">
              {activeReactions.map((reaction) => {
                return (
                  <button className={`reaction-pill ${reaction.reacted ? "reaction-selected" : ""}`} type="button" key={reaction.emoji} onClick={() => toggleReaction(reaction.emoji)} aria-pressed={reaction.reacted}>
                    <span aria-hidden="true">{reaction.emoji}</span>
                    <span>{reaction.count}</span>
                  </button>
                );
              })}
            </div>
            {visibleNotes.map((note) => (
              <GuestNoteCard
                key={note.id}
                note={note}
                canDelete={isOwner}
                confirming={confirmingNoteId === note.id}
                deleting={deletingNoteId === note.id}
                onRequestDelete={setConfirmingNoteId}
                onCancelDelete={() => setConfirmingNoteId(null)}
                onConfirmDelete={deleteNote}
              />
            ))}
            {interactionsEnabled && (
              <InteractionForm
                guestName={guestName}
                noteBody={noteBody}
                message={interactionMessage}
                pending={interactionPending}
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
          <div className="cinema-hint" aria-hidden="true">Swipe or use arrow keys · tap photo to exit</div>
        </section>
      )}
    </main>
  );
}

function DownloadAllButton({ shareToken }: { shareToken: string }) {
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState("Download All");
  const [error, setError] = useState("");

  async function downloadAll() {
    if (busy) return;
    setBusy(true);
    setError("");
    setLabel("Preparing...");

    try {
      const manifestResponse = await fetch(
        `/api/chapters/${encodeURIComponent(shareToken)}/download-manifest`,
      );
      const manifest = (await manifestResponse.json()) as {
        error?: string;
        title?: string;
        photos?: { filename: string; url: string }[];
      };
      if (!manifestResponse.ok || !manifest.photos || !manifest.title) {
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
      >
        {label}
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
  onGuestNameChange,
  onNoteBodyChange,
  onSubmit,
}: {
  guestName: string;
  noteBody: string;
  message: string;
  pending: boolean;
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
      {message && <p role="status">{message}</p>}
    </form>
  );
}

function GuestNoteCard({
  note,
  current = false,
  canDelete,
  confirming,
  deleting,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  note: GuestNote;
  current?: boolean;
  canDelete: boolean;
  confirming: boolean;
  deleting: boolean;
  onRequestDelete: (noteId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (noteId: string) => Promise<void>;
}) {
  return (
    <article className={`guest-note ${current ? "guest-note-current" : ""}`}>
      <div className="note-author">
        <span className="note-avatar">{note.initials}</span>
        <div>
          <strong>{note.author}</strong>
          <time>{note.date}</time>
        </div>
        {canDelete && !confirming && (
          <button
            className="note-delete"
            type="button"
            onClick={() => onRequestDelete(note.id)}
            aria-label={`Delete note by ${note.author}`}
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
        {canDelete && confirming && (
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
      </div>
      <p>{note.body}</p>
    </article>
  );
}

function groupInitialReactions(reactions: Reaction[]) {
  return reactions.reduce<Record<string, LiveReaction[]>>((grouped, reaction) => {
    (grouped[reaction.photoId] ??= []).push({
      emoji: reaction.emoji,
      count: reaction.count,
      reacted: reaction.reacted ?? false,
    });
    return grouped;
  }, {});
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
    date: new Date(note.created_at).toLocaleDateString("en", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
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

function formatExifDetails(photo: Photo) {
  const { lens, aperture, iso } = photo.exif;
  const aperturePart =
    lens.toLowerCase().includes(aperture.toLowerCase()) ? null : aperture;
  return [lens, aperturePart, `ISO ${iso ?? "—"}`]
    .filter(Boolean)
    .join(" · ");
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
