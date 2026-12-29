"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  MAX_CHAPTER_COUNTRIES,
  normalizeCountries,
} from "@/lib/countries";
import { COUNTRIES } from "@/lib/taxonomy";

type CountryMultiSelectProps = {
  value: string[];
  onChange: (value: string[]) => void;
  initialFavoriteCountries?: string[];
  label?: string;
  placeholder?: string;
  maxCountries?: number;
};

type OptionEntry =
  | { kind: "country"; name: string; isFavorite: boolean }
  | { kind: "custom"; name: string };

type PopoverRect = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
};

export default function CountryMultiSelect({
  value,
  onChange,
  initialFavoriteCountries = [],
  label = "Countries",
  placeholder = "Add countries...",
  maxCountries = MAX_CHAPTER_COUNTRIES,
}: CountryMultiSelectProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const saveQueueRef = useRef(Promise.resolve());
  const committedFavoritesRef = useRef(
    normalizeFavorites(initialFavoriteCountries),
  );
  const latestRevisionRef = useRef(0);
  const listboxId = useId();
  const inputId = useId();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [popoverRect, setPopoverRect] = useState<PopoverRect | null>(null);
  const [favorites, setFavorites] = useState(() =>
    normalizeFavorites(initialFavoriteCountries),
  );
  const [favoriteError, setFavoriteError] = useState("");

  const selected = useMemo(() => normalizeCountries(value), [value]);
  const selectedLower = useMemo(
    () => new Set(selected.map((c) => c.toLocaleLowerCase())),
    [selected],
  );
  const atLimit = selected.length >= maxCountries;

  const trimmedQuery = query.replace(/\s+/g, " ").trim();
  const normalizedQuery = trimmedQuery.toLocaleLowerCase();

  const matchingCountries = useMemo(() => {
    return COUNTRIES.filter(({ name }) =>
      name.toLocaleLowerCase().includes(normalizedQuery),
    ).sort((left, right) => left.name.localeCompare(right.name));
  }, [normalizedQuery]);

  const favoriteNames = useMemo(() => new Set(favorites), [favorites]);

  const visibleFavorites = useMemo(
    () =>
      matchingCountries
        .filter(({ name }) => favoriteNames.has(name))
        .map(
          ({ name }): OptionEntry => ({
            kind: "country",
            name,
            isFavorite: true,
          }),
        ),
    [favoriteNames, matchingCountries],
  );

  const visibleCountries = useMemo(
    () =>
      matchingCountries
        .filter(({ name }) => !favoriteNames.has(name))
        .map(
          ({ name }): OptionEntry => ({
            kind: "country",
            name,
            isFavorite: false,
          }),
        ),
    [favoriteNames, matchingCountries],
  );

  const canAddCustom = useMemo(() => {
    if (!trimmedQuery || trimmedQuery.includes(",") || atLimit) return false;
    if (selectedLower.has(normalizedQuery)) return false;
    return !COUNTRIES.some(
      (c) => c.name.toLocaleLowerCase() === normalizedQuery,
    );
  }, [atLimit, normalizedQuery, selectedLower, trimmedQuery]);

  const options: OptionEntry[] = useMemo(() => {
    const list: OptionEntry[] = [...visibleFavorites, ...visibleCountries];
    if (canAddCustom) {
      list.push({ kind: "custom", name: trimmedQuery });
    }
    return list;
  }, [canAddCustom, trimmedQuery, visibleCountries, visibleFavorites]);

  const updatePopoverPosition = useCallback(() => {
    const el = controlRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const gutter = 8;
    const desiredWidth = Math.min(Math.max(rect.width, 240), viewportW - gutter * 2);
    const left = Math.max(
      gutter,
      Math.min(rect.left, viewportW - desiredWidth - gutter),
    );
    const spaceBelow = viewportH - rect.bottom - gutter;
    const spaceAbove = rect.top - gutter;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(280, availableSpace - 8));
    const top = openUpward ? rect.top - 6 : rect.bottom + 6;
    setPopoverRect({
      top,
      left,
      width: desiredWidth,
      maxHeight,
      openUpward,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const handleReposition = () => updatePopoverPosition();
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, selected.length, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        rootRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setQuery("");
      setActiveIndex(0);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  useEffect(() => {
    if (!open || !options.length) return;
    document
      .getElementById(`${listboxId}-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listboxId, open, options.length]);

  function closeMenu() {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
  }

  function toggleCountry(name: string) {
    const key = name.toLocaleLowerCase();
    if (selectedLower.has(key)) {
      onChange(selected.filter((c) => c.toLocaleLowerCase() !== key));
      return;
    }
    if (atLimit) return;
    onChange(normalizeCountries([...selected, name]).slice(0, maxCountries));
    setQuery("");
    setActiveIndex(0);
  }

  function removeCountry(name: string) {
    const key = name.toLocaleLowerCase();
    onChange(selected.filter((c) => c.toLocaleLowerCase() !== key));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
      }
      return;
    }
    if (event.key === "Backspace" && !query && selected.length > 0) {
      event.preventDefault();
      onChange(selected.slice(0, -1));
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else if (options.length > 0) {
        setActiveIndex((current) => (current + 1) % options.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(Math.max(0, options.length - 1));
      } else if (options.length > 0) {
        setActiveIndex(
          (current) => (current - 1 + options.length) % options.length,
        );
      }
      return;
    }
    if (event.key === "Enter") {
      if (!open) {
        if (trimmedQuery && canAddCustom) {
          event.preventDefault();
          toggleCountry(trimmedQuery);
        }
        return;
      }
      event.preventDefault();
      const option = options[activeIndex];
      if (option) {
        toggleCountry(option.name);
      }
    }
  }

  function toggleFavorite(country: string) {
    setFavoriteError("");
    const wasFavorite = favorites.includes(country);
    const nextFavorites = wasFavorite
      ? favorites.filter((item) => item !== country)
      : [...favorites, country];
    const revision = latestRevisionRef.current + 1;
    latestRevisionRef.current = revision;
    setFavorites(nextFavorites);

    const request = saveQueueRef.current.then(async () => {
      try {
        const response = await fetch("/api/profile/favorite-countries", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ favoriteCountries: nextFavorites }),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          favoriteCountries?: string[];
        };
        if (!response.ok || !payload.favoriteCountries) {
          throw new Error(
            payload.error ?? "Unable to save favourite countries.",
          );
        }
        committedFavoritesRef.current = normalizeFavorites(
          payload.favoriteCountries,
        );
        if (latestRevisionRef.current === revision) {
          setFavorites(committedFavoritesRef.current);
        }
      } catch (error) {
        if (latestRevisionRef.current === revision) {
          setFavorites(committedFavoritesRef.current);
          setFavoriteError(
            error instanceof Error
              ? error.message
              : "Unable to save favourite countries.",
          );
        }
      }
    });
    saveQueueRef.current = request;
  }

  const popoverNode =
    open && popoverRect && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popoverRef}
            className="country-multi-popover"
            style={{
              position: "fixed",
              top: popoverRect.openUpward ? undefined : `${popoverRect.top}px`,
              bottom: popoverRect.openUpward
                ? `${window.innerHeight - popoverRect.top}px`
                : undefined,
              left: `${popoverRect.left}px`,
              width: `${popoverRect.width}px`,
            }}
          >
            <div
              className="country-select-list country-multi-list"
              id={listboxId}
              role="listbox"
              aria-multiselectable="true"
              aria-label="Countries"
              style={{ maxHeight: `${popoverRect.maxHeight}px` }}
            >
              {visibleFavorites.length > 0 && (
                <p className="country-select-heading">Favourites</p>
              )}
              {visibleFavorites.map((entry, idx) => {
                const isSelected = selectedLower.has(
                  entry.name.toLocaleLowerCase(),
                );
                return (
                  <MultiCountryRow
                    key={`fav-${entry.name}`}
                    id={`${listboxId}-${idx}`}
                    active={activeIndex === idx}
                    selected={isSelected}
                    disabled={!isSelected && atLimit}
                    name={entry.name}
                    isFavorite
                    onClick={() => toggleCountry(entry.name)}
                    onToggleFavorite={() => toggleFavorite(entry.name)}
                  />
                );
              })}

              {visibleCountries.length > 0 && (
                <p className="country-select-heading">All Countries</p>
              )}
              {visibleCountries.map((entry, idx) => {
                const optionIndex = visibleFavorites.length + idx;
                const isSelected = selectedLower.has(
                  entry.name.toLocaleLowerCase(),
                );
                return (
                  <MultiCountryRow
                    key={entry.name}
                    id={`${listboxId}-${optionIndex}`}
                    active={activeIndex === optionIndex}
                    selected={isSelected}
                    disabled={!isSelected && atLimit}
                    name={entry.name}
                    isFavorite={false}
                    onClick={() => toggleCountry(entry.name)}
                    onToggleFavorite={() => toggleFavorite(entry.name)}
                  />
                );
              })}

              {canAddCustom && (
                <div
                  className={`country-select-row country-multi-custom-row ${
                    activeIndex === options.length - 1
                      ? "country-select-row-active"
                      : ""
                  }`}
                  id={`${listboxId}-${options.length - 1}`}
                  role="option"
                  aria-selected={false}
                  tabIndex={-1}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => toggleCountry(trimmedQuery)}
                >
                  <span>Add &ldquo;{trimmedQuery}&rdquo;</span>
                </div>
              )}

              {options.length === 0 && (
                <p className="country-select-empty">
                  {atLimit
                    ? `Up to ${maxCountries} countries allowed`
                    : "No matching countries"}
                </p>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="country-select country-multi-select" ref={rootRef}>
      <label className="country-select-label" htmlFor={inputId}>
        {label}
      </label>
      <div
        ref={controlRef}
        className={`country-multi-control ${open ? "is-open" : ""}`}
        onClick={() => {
          inputRef.current?.focus();
          setOpen(true);
        }}
      >
        {selected.map((country) => (
          <span className="country-multi-chip" key={country}>
            <span className="country-multi-chip-text">{country}</span>
            <button
              type="button"
              className="country-multi-chip-remove"
              aria-label={`Remove ${country}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.stopPropagation();
                removeCountry(country);
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          className="country-multi-input"
          value={query}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            open && options.length > 0
              ? `${listboxId}-${activeIndex}`
              : undefined
          }
          placeholder={
            selected.length === 0
              ? placeholder
              : atLimit
                ? `Max ${maxCountries} reached`
                : "Add another..."
          }
          disabled={atLimit && !query}
          onFocus={() => {
            setOpen(true);
            setActiveIndex(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      {popoverNode}
      {favoriteError && (
        <small className="country-select-error" role="alert">
          {favoriteError}
        </small>
      )}
    </div>
  );
}

function MultiCountryRow({
  id,
  active,
  selected,
  disabled,
  name,
  onClick,
  onToggleFavorite,
  isFavorite,
}: {
  id: string;
  active: boolean;
  selected: boolean;
  disabled?: boolean;
  name: string;
  onClick: () => void;
  onToggleFavorite?: () => void;
  isFavorite?: boolean;
}) {
  return (
    <div
      className={`country-select-row ${
        active ? "country-select-row-active" : ""
      } ${selected ? "country-multi-row-selected" : ""} ${
        disabled ? "is-disabled" : ""
      }`}
      id={id}
      role="option"
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        if (!disabled) onClick();
      }}
    >
      <span className="country-multi-row-label">
        <span className="country-multi-check" aria-hidden="true">
          {selected ? "✓" : ""}
        </span>
        <span>{name}</span>
      </span>
      {onToggleFavorite && (
        <button
          type="button"
          className={`country-favorite-button ${
            isFavorite ? "country-favorite-active" : ""
          }`}
          aria-label={
            isFavorite ? "Remove from favourites" : "Add to favourites"
          }
          aria-pressed={Boolean(isFavorite)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="m10 2.4 2.2 4.5 5 .7-3.6 3.5.8 5-4.4-2.3-4.4 2.3.8-5-3.6-3.5 5-.7L10 2.4Z" />
          </svg>
        </button>
      )}
    </div>
  );
}

function normalizeFavorites(values: string[]) {
  const validCountries = new Set(COUNTRIES.map((country) => country.name));
  return [...new Set(values)]
    .filter((country) => validCountries.has(country))
    .sort((left, right) => left.localeCompare(right));
}
