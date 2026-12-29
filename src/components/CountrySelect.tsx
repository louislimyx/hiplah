"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { COUNTRIES } from "@/lib/taxonomy";

type CountrySelectProps = {
  value: string;
  onChange: (value: string) => void;
  initialFavoriteCountries: string[];
  suggestedCountries?: string[];
  label?: string;
};

type CountryOption = {
  name: string;
  isFavorite: boolean;
  isSuggested?: boolean;
};

export default function CountrySelect({
  value,
  onChange,
  initialFavoriteCountries,
  suggestedCountries = [],
  label = "Country",
}: CountrySelectProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const saveQueueRef = useRef(Promise.resolve());
  const committedFavoritesRef = useRef(normalizeFavorites(initialFavoriteCountries));
  const latestRevisionRef = useRef(0);
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [favorites, setFavorites] = useState(() =>
    normalizeFavorites(initialFavoriteCountries),
  );
  const [favoriteError, setFavoriteError] = useState("");

  const matchingCountries = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return COUNTRIES.filter(({ name }) =>
      name.toLocaleLowerCase().includes(normalizedQuery),
    ).sort((left, right) => left.name.localeCompare(right.name));
  }, [query]);

  const favoriteNames = useMemo(
    () => new Set(favorites),
    [favorites],
  );
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleSuggested = useMemo(() => {
    const seen = new Set<string>();
    const list: CountryOption[] = [];
    for (const raw of suggestedCountries) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const lower = cleaned.toLocaleLowerCase();
      if (seen.has(lower)) continue;
      if (normalizedQuery && !lower.includes(normalizedQuery)) continue;
      seen.add(lower);
      list.push({
        name: cleaned,
        isFavorite: favoriteNames.has(cleaned),
        isSuggested: true,
      });
    }
    return list;
  }, [favoriteNames, normalizedQuery, suggestedCountries]);
  const suggestedLower = useMemo(
    () => new Set(visibleSuggested.map((item) => item.name.toLocaleLowerCase())),
    [visibleSuggested],
  );
  const visibleFavorites = matchingCountries
    .filter(
      ({ name }) =>
        favoriteNames.has(name) &&
        !suggestedLower.has(name.toLocaleLowerCase()),
    )
    .map(({ name }) => ({ name, isFavorite: true }));
  const visibleCountries = matchingCountries
    .filter(
      ({ name }) =>
        !favoriteNames.has(name) &&
        !suggestedLower.has(name.toLocaleLowerCase()),
    )
    .map(({ name }) => ({ name, isFavorite: false }));
  const options: (CountryOption | null)[] = [
    ...(!query ? [null] : []),
    ...visibleSuggested,
    ...visibleFavorites,
    ...visibleCountries,
  ];

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
        setQuery("");
        setActiveIndex(0);
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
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

  function selectOption(index: number) {
    const option = options[index];
    if (option === undefined) return;
    onChange(option?.name ?? "");
    closeMenu();
  }

  function handleKeyboard(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
      return;
    }
    if (
      event.target instanceof HTMLButtonElement &&
      !event.target.classList.contains("country-select-trigger")
    ) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) =>
        options.length ? (current + 1) % options.length : 0,
      );
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        options.length
          ? (current - 1 + options.length) % options.length
          : 0,
      );
      return;
    }
    if (event.key === "Enter" && options.length) {
      event.preventDefault();
      selectOption(activeIndex);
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
          throw new Error(payload.error ?? "Unable to save favourite countries.");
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

  return (
    <div className="country-select" ref={rootRef}>
      <span className="country-select-label">{label}</span>
      <button
        className="country-select-trigger"
        type="button"
        data-empty={!value || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          setActiveIndex(0);
          setOpen((current) => !current);
        }}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            setActiveIndex(0);
            setOpen(true);
          } else if (open) {
            handleKeyboard(event);
          }
        }}
      >
        <span>{value || "Not set"}</span>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div className="country-select-popover" onKeyDown={handleKeyboard}>
          <div className="country-select-search">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" />
            </svg>
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              placeholder="Search countries..."
              aria-label="Search countries"
              aria-controls={listboxId}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear country search"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  searchRef.current?.focus();
                }}
              >
                ×
              </button>
            )}
          </div>
          <div
            className="country-select-list"
            id={listboxId}
            role="listbox"
            aria-label="Countries"
            aria-activedescendant={
              options.length ? `${listboxId}-${activeIndex}` : undefined
            }
          >
            {!query && (
              <CountryRow
                id={`${listboxId}-0`}
                active={activeIndex === 0}
                selected={!value}
                name="Not set"
                onClick={() => selectOption(0)}
              />
            )}
            {visibleSuggested.length > 0 && (
              <p className="country-select-heading">Trip Countries</p>
            )}
            {visibleSuggested.map((country, index) => {
              const optionIndex = index + (query ? 0 : 1);
              return (
                <CountryRow
                  key={`suggested-${country.name}`}
                  id={`${listboxId}-${optionIndex}`}
                  active={activeIndex === optionIndex}
                  selected={value === country.name}
                  name={country.name}
                  isFavorite={country.isFavorite}
                  onClick={() => selectOption(optionIndex)}
                  onToggleFavorite={() => toggleFavorite(country.name)}
                />
              );
            })}
            {visibleFavorites.length > 0 && (
              <p className="country-select-heading">Favourites</p>
            )}
            {visibleFavorites.map((country, index) => {
              const optionIndex =
                index + visibleSuggested.length + (query ? 0 : 1);
              return (
                <CountryRow
                  key={country.name}
                  id={`${listboxId}-${optionIndex}`}
                  active={activeIndex === optionIndex}
                  selected={value === country.name}
                  name={country.name}
                  isFavorite
                  onClick={() => selectOption(optionIndex)}
                  onToggleFavorite={() => toggleFavorite(country.name)}
                />
              );
            })}
            {visibleCountries.length > 0 && (
              <p className="country-select-heading">All Countries</p>
            )}
            {visibleCountries.map((country, index) => {
              const optionIndex =
                index +
                visibleSuggested.length +
                visibleFavorites.length +
                (query ? 0 : 1);
              return (
                <CountryRow
                  key={country.name}
                  id={`${listboxId}-${optionIndex}`}
                  active={activeIndex === optionIndex}
                  selected={value === country.name}
                  name={country.name}
                  isFavorite={false}
                  onClick={() => selectOption(optionIndex)}
                  onToggleFavorite={() => toggleFavorite(country.name)}
                />
              );
            })}
            {options.length === 0 && (
              <p className="country-select-empty">No matching countries</p>
            )}
          </div>
        </div>
      )}
      {favoriteError && (
        <small className="country-select-error" role="alert">
          {favoriteError}
        </small>
      )}
    </div>
  );
}

function CountryRow({
  id,
  active,
  selected,
  name,
  onClick,
  onToggleFavorite,
  isFavorite,
}: {
  id: string;
  active: boolean;
  selected: boolean;
  name: string;
  onClick: () => void;
  onToggleFavorite?: () => void;
  isFavorite?: boolean;
}) {
  return (
    <div
      className={`country-select-row ${active ? "country-select-row-active" : ""}`}
      id={id}
      role="option"
      aria-selected={selected}
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <span>{name}</span>
      {onToggleFavorite && (
        <button
          type="button"
          className={`country-favorite-button ${isFavorite ? "country-favorite-active" : ""}`}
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
