"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { addInteraction } from "@/app/actions/interactions";
import type { Chapter, Photo } from "@/types/chapter";

interface ChapterViewerProps {
  chapter: Chapter;
  interactionsEnabled?: boolean;
  isSignedIn?: boolean;
  sharePath?: string;
}

interface PhotoStageProps {
  photo: Photo;
  cinema?: boolean;
  index: number;
  total: number;
  metadataVisible: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToggleCinema: () => void;
  onToggleMetadata: () => void;
  onTouchStart: (x: number, y: number) => void;
  onTouchEnd: (x: number, y: number) => void;
}

function PhotoStage({
  photo,
  cinema = false,
  index,
  total,
  metadataVisible,
  onPrevious,
  onNext,
  onToggleCinema,
  onToggleMetadata,
  onTouchStart,
  onTouchEnd,
}: PhotoStageProps) {
  return (
    <div
      className={`photo-stage ${photo.orientation === "portrait" ? "photo-stage-portrait" : ""} ${cinema ? "photo-stage-cinema" : ""}`}
      onClick={onToggleCinema}
      onTouchStart={(event) => onTouchStart(event.touches[0].clientX, event.touches[0].clientY)}
      onTouchEnd={(event) => onTouchEnd(event.changedTouches[0].clientX, event.changedTouches[0].clientY)}
      role="button"
      tabIndex={0}
      aria-label={cinema ? `Exit cinema view. ${photo.alt}` : `Open cinema view. ${photo.alt}`}
    >
      {photo.orientation === "portrait" && (
        <Image
          className="photo-backdrop"
          src={photo.src}
          alt=""
          fill
          sizes="100vw"
          priority={index === 0}
          unoptimized
          aria-hidden="true"
        />
      )}
      <Image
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

      <div className="photo-counter" aria-hidden="true">
        {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
      </div>

      <div className={`metadata-overlay ${cinema ? "metadata-cinema" : ""}`} onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={onToggleMetadata} aria-pressed={metadataVisible}>
          {metadataVisible ? "Hide EXIF" : "Show EXIF"}
        </button>
        {metadataVisible && (
          <span>
            {photo.exif.lens} · {photo.exif.aperture} · ISO {photo.exif.iso ?? "—"} <b>HD</b>
          </span>
        )}
      </div>
    </div>
  );
}

export default function ChapterViewer({
  chapter,
  interactionsEnabled = false,
  isSignedIn = false,
  sharePath = "",
}: ChapterViewerProps) {
  const router = useRouter();
  const [activeIndex, setActiveIndex] = useState(0);
  const [metadataVisible, setMetadataVisible] = useState(true);
  const [cinema, setCinema] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [selectedReactions, setSelectedReactions] = useState<Set<string>>(new Set());
  const [guestName, setGuestName] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [interactionMessage, setInteractionMessage] = useState("");
  const filmstripRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef({ x: 0, y: 0 });
  const touchMoved = useRef(false);

  const activePhoto = chapter.photos[activeIndex];
  const visibleNotes = chapter.guestNotes;
  const activeReactions = chapter.reactions.filter((reaction) => reaction.photoId === activePhoto.id);

  const showPrevious = useCallback(() => {
    setActiveIndex((current) => (current - 1 + chapter.photos.length) % chapter.photos.length);
  }, [chapter.photos.length]);

  const showNext = useCallback(() => {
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

  async function toggleReaction(reactionId: string) {
    if (selectedReactions.has(reactionId)) return;
    const reaction = activeReactions.find((item) => item.id === reactionId);
    if (!reaction) return;

    if (interactionsEnabled) {
      const result = await addInteraction({
        chapterId: chapter.id,
        photoId: activePhoto.id,
        kind: "reaction",
        emoji: reaction.emoji,
        guestName,
        sharePath,
      });
      if (result.error) {
        setInteractionMessage(result.error);
        return;
      }
      router.refresh();
    }
    setSelectedReactions((current) => new Set(current).add(reactionId));
  }

  async function submitNote(formData: FormData) {
    const body = String(formData.get("body") ?? "");
    const name = String(formData.get("guestName") ?? "");
    const result = await addInteraction({
      chapterId: chapter.id,
      photoId: activePhoto.id,
      kind: "note",
      body,
      guestName: name,
      sharePath,
    });

    if (result.error) {
      setInteractionMessage(result.error);
      return;
    }

    setNoteBody("");
    setGuestName(name);
    setInteractionMessage("Your margin note was added.");
    router.refresh();
  }

  const stageProps = {
    photo: activePhoto,
    index: activeIndex,
    total: chapter.photos.length,
    metadataVisible,
    onPrevious: showPrevious,
    onNext: showNext,
    onToggleCinema: toggleCinema,
    onToggleMetadata: () => setMetadataVisible((current) => !current),
    onTouchStart: handleTouchStart,
    onTouchEnd: handleTouchEnd,
  };

  return (
    <main id="chapter" className="chapter-shell">
      <section className="chapter-intro" aria-labelledby="chapter-title">
        <div>
          <p className="chapter-kicker">A visual chapter</p>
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

      <div className="viewer-grid">
        <section className="viewer-main" aria-label="Chapter photos">
          <PhotoStage {...stageProps} />
          <div className="photo-caption-row">
            <p>{activePhoto.caption}</p>
            <span>{activePhoto.exif.camera}</span>
          </div>

          <div ref={filmstripRef} className="filmstrip" aria-label="Photo filmstrip">
            {chapter.photos.map((photo, index) => (
              <button
                className={`thumbnail ${index === activeIndex ? "thumbnail-active" : ""}`}
                data-photo-id={photo.id}
                type="button"
                key={photo.id}
                onClick={() => setActiveIndex(index)}
                aria-label={`View photo ${index + 1}: ${photo.caption}`}
                aria-current={index === activeIndex ? "true" : undefined}
              >
                <Image src={photo.thumbSrc ?? photo.src} alt="" fill sizes="120px" unoptimized />
                <span>{String(index + 1).padStart(2, "0")}</span>
              </button>
            ))}
          </div>

          <a className="download-button mobile-download" href={activePhoto.downloadUrl ?? activePhoto.src} download={!activePhoto.downloadUrl}>
            <span>Download HD</span>
            <span aria-hidden="true">↓</span>
          </a>
        </section>

        <aside className="notes-sidebar" aria-label="Guest notes and reactions">
          <div className="reactions-block">
            <p className="sidebar-label">Reactions</p>
            <div className="reaction-list">
              {activeReactions.map((reaction) => {
                const selected = selectedReactions.has(reaction.id);
                return (
                  <button
                    className={`reaction-pill ${selected ? "reaction-selected" : ""}`}
                    type="button"
                    key={reaction.id}
                    onClick={() => toggleReaction(reaction.id)}
                    aria-pressed={selected}
                    aria-label={`${reaction.emoji} reaction, ${reaction.count + (selected ? 1 : 0)}`}
                  >
                    <span aria-hidden="true">{reaction.emoji}</span>
                    <span>{reaction.count + (selected ? 1 : 0)}</span>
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
              <article className={`guest-note ${note.photoId === activePhoto.id ? "guest-note-current" : ""}`} key={note.id}>
                <div className="note-author">
                  <span className="note-avatar">{note.initials}</span>
                  <div>
                    <strong>{note.author}</strong>
                    <time>{note.date}</time>
                  </div>
                </div>
                <p>{note.body}</p>
              </article>
            ))}
          </div>
          {interactionsEnabled && (
            <InteractionForm
              guestName={guestName}
              noteBody={noteBody}
              signedIn={isSignedIn}
              message={interactionMessage}
              onGuestNameChange={setGuestName}
              onNoteBodyChange={setNoteBody}
              onSubmit={submitNote}
            />
          )}

          <a className="download-button" href={activePhoto.downloadUrl ?? activePhoto.src} download={!activePhoto.downloadUrl}>
            <span>Download HD</span>
            <span aria-hidden="true">↓</span>
          </a>
        </aside>
      </div>

      <section className={`mobile-notes ${notesOpen ? "mobile-notes-open" : ""}`}>
        <button className="mobile-notes-toggle" type="button" onClick={() => setNotesOpen((current) => !current)} aria-expanded={notesOpen}>
          <span>Guest margin notes</span>
          <span aria-hidden="true">{notesOpen ? "−" : "+"}</span>
        </button>
        {notesOpen && (
          <div className="mobile-notes-content">
            <div className="reaction-list">
              {activeReactions.map((reaction) => {
                const selected = selectedReactions.has(reaction.id);
                return (
                  <button className={`reaction-pill ${selected ? "reaction-selected" : ""}`} type="button" key={reaction.id} onClick={() => toggleReaction(reaction.id)} aria-pressed={selected}>
                    <span aria-hidden="true">{reaction.emoji}</span>
                    <span>{reaction.count + (selected ? 1 : 0)}</span>
                  </button>
                );
              })}
            </div>
            {visibleNotes.map((note) => (
              <article className="guest-note" key={note.id}>
                <div className="note-author">
                  <span className="note-avatar">{note.initials}</span>
                  <div><strong>{note.author}</strong><time>{note.date}</time></div>
                </div>
                <p>{note.body}</p>
              </article>
            ))}
            {interactionsEnabled && (
              <InteractionForm
                guestName={guestName}
                noteBody={noteBody}
                signedIn={isSignedIn}
                message={interactionMessage}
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

function InteractionForm({
  guestName,
  noteBody,
  signedIn,
  message,
  onGuestNameChange,
  onNoteBodyChange,
  onSubmit,
}: {
  guestName: string;
  noteBody: string;
  signedIn: boolean;
  message: string;
  onGuestNameChange: (value: string) => void;
  onNoteBodyChange: (value: string) => void;
  onSubmit: (formData: FormData) => Promise<void>;
}) {
  const formId = useId();

  return (
    <form action={onSubmit} className="margin-note-form">
      {!signedIn && (
        <>
          <label htmlFor={`${formId}-guest-name`}>Your name</label>
          <input
            id={`${formId}-guest-name`}
            name="guestName"
            value={guestName}
            onChange={(event) => onGuestNameChange(event.target.value)}
            placeholder="Guest name"
            maxLength={60}
            required
          />
        </>
      )}
      <label htmlFor={`${formId}-margin-note`}>Margin note</label>
      <textarea
        id={`${formId}-margin-note`}
        name="body"
        value={noteBody}
        onChange={(event) => onNoteBodyChange(event.target.value)}
        placeholder="Leave a thought in the margin"
        maxLength={500}
        required
      />
      <button type="submit">Add note</button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
