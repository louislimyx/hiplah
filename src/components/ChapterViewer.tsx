"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { addInteraction } from "@/app/actions/interactions";
import type { Chapter, Photo } from "@/types/chapter";

interface ChapterViewerProps {
  chapter: Chapter;
  eyebrow?: string;
  interactionsEnabled?: boolean;
  isSignedIn?: boolean;
  sharePath?: string;
}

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
  const [shareCopied, setShareCopied] = useState(false);
  const metadataId = useId();
  const filmstripRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef({ x: 0, y: 0 });
  const touchMoved = useRef(false);

  const activePhoto = chapter.photos[activeIndex];
  const visibleNotes = chapter.guestNotes;
  const activeReactions = chapter.reactions.filter((reaction) => reaction.photoId === activePhoto.id);

  useEffect(() => {
    if (!shareCopied) return;
    const timer = window.setTimeout(() => setShareCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [shareCopied]);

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
                <article
                  className={`guest-note ${note.photoId === activePhoto.id ? "guest-note-current" : ""}`}
                  key={note.id}
                >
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
              onClick={() => setActiveIndex(index)}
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

function formatExifDetails(photo: Photo) {
  const { lens, aperture, iso } = photo.exif;
  const aperturePart =
    lens.toLowerCase().includes(aperture.toLowerCase()) ? null : aperture;
  return [lens, aperturePart, `ISO ${iso ?? "—"}`]
    .filter(Boolean)
    .join(" · ");
}
