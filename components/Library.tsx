"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Reader, Series, Volume } from "@prisma/client";
import AddTagForm from "./AddTagForm";
import AddVolumePanel from "./AddVolumePanel";
import SeriesBadges from "./SeriesBadges";
import SeriesStatusButtons from "./SeriesStatusButtons";
import ToggleCompleteButton from "./ToggleCompleteButton";
import ViewToggle, { type ViewMode } from "./ViewToggle";
import FeedbackToast, { type Toast } from "./FeedbackToast";
import ReadingListPanel from "./ReadingListPanel";
import { countByEdition, missingVolumeNumbers } from "@/lib/volumes";

type SeriesWithVolumes = Series & { volumes: Volume[]; readers: Reader[] };

type VolumeChip = {
  key: string;
  text: string;
  title?: string;
  isbn?: string;
  number?: number;
  missing: boolean;
};

const NO_READER_FILTER = "__none__";
const TAGS_COLLAPSED_COUNT = 8;

function sameItems(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

function buildVolumeChips(s: SeriesWithVolumes, includeIsbn: boolean): VolumeChip[] {
  const missing = new Set(missingVolumeNumbers(s.volumes));
  const maxOwned = s.volumes.reduce((max, v) => Math.max(max, v.number ?? 0), 0);
  const chips: VolumeChip[] = [];
  for (let n = 1; n <= maxOwned; n += 1) {
    const v = s.volumes.find((vol) => vol.number === n);
    if (v) {
      chips.push({
        key: v.id,
        text: `T${n}${v.edition === "VO" ? " · VO" : ""}`,
        title: v.title ?? undefined,
        isbn: includeIsbn && v.isbn ? v.isbn : undefined,
        number: n,
        missing: false,
      });
    } else if (missing.has(n)) {
      chips.push({ key: `missing-${n}`, text: `T${n}`, number: n, missing: true });
    }
  }
  for (const v of s.volumes.filter((vol) => vol.number === null)) {
    chips.push({
      key: v.id,
      text: `T?${v.edition === "VO" ? " · VO" : ""}`,
      title: v.title ?? undefined,
      isbn: includeIsbn && v.isbn ? v.isbn : undefined,
      missing: false,
    });
  }
  return chips;
}

// "3/12 VF · 1/20 VO" — possédés/parus en VF, puis en VO s'il y en a.
function formatEditionCounts(s: SeriesWithVolumes): string {
  const { vf, vo } = countByEdition(s.volumes);
  let text = `${vf}/${s.totalVolumes ?? "?"} VF`;
  if (vo > 0 || s.totalVolumesVo) text += ` · ${vo}/${s.totalVolumesVo ?? "?"} VO`;
  return text;
}

export default function Library({
  series,
  readers,
}: {
  series: SeriesWithVolumes[];
  readers: Reader[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [toast, setToast] = useState<Toast>(null);
  const [view, setView] = useState<ViewMode>("grid");
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [activeTags, setActiveTags] = useState<string[]>(() =>
    (searchParams.get("tags") ?? "").split(",").filter(Boolean),
  );
  const [activeReaders, setActiveReaders] = useState<string[]>(() =>
    (searchParams.get("readers") ?? "").split(",").filter(Boolean),
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [prefill, setPrefill] = useState<{
    seriesId: string;
    number: number;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("series-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  // Keep the filters in the URL so they survive navigation (back/forward, series pages).
  useEffect(() => {
    const q = searchParams.get("q") ?? "";
    const tags = (searchParams.get("tags") ?? "").split(",").filter(Boolean);
    const readerIds = (searchParams.get("readers") ?? "").split(",").filter(Boolean);
    setQuery((prev) => (prev === q ? prev : q));
    setActiveTags((prev) => (sameItems(prev, tags) ? prev : tags));
    setActiveReaders((prev) => (sameItems(prev, readerIds) ? prev : readerIds));
  }, [searchParams]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query);
    if (activeTags.length > 0) params.set("tags", activeTags.join(","));
    if (activeReaders.length > 0) params.set("readers", activeReaders.join(","));
    const next = params.toString();
    if (next !== searchParams.toString()) {
      router.replace(next ? `/?${next}` : "/", { scroll: false });
    }
  }, [query, activeTags, activeReaders, searchParams, router]);

  function changeView(next: ViewMode) {
    setView(next);
    localStorage.setItem("series-view", next);
  }

  async function handleDelete(seriesId: string) {
    if (confirmDeleteId !== seriesId) {
      setConfirmDeleteId(seriesId);
      setTimeout(() => setConfirmDeleteId((cur) => (cur === seriesId ? null : cur)), 3000);
      return;
    }
    setConfirmDeleteId(null);
    await fetch(`/api/series/${seriesId}`, { method: "DELETE" });
    router.refresh();
  }

  const hasActiveFilters =
    query.trim() !== "" || activeTags.length > 0 || activeReaders.length > 0;

  function clearFilters() {
    setQuery("");
    setActiveTags([]);
    setActiveReaders([]);
  }

  const totalVolumes = series.reduce((acc, s) => acc + s.volumes.length, 0);

  const normalizeText = (value: string) =>
    value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  const allTags = [...new Set(series.flatMap((s) => s.tags))].sort((a, b) =>
    a.localeCompare(b, "fr"),
  );

  const q = normalizeText(query.trim());
  const filtered = series.filter((s) => {
    if (activeTags.length > 0) {
      const tags = s.tags.map((t) => t.toLowerCase());
      if (!activeTags.every((t) => tags.includes(t.toLowerCase()))) return false;
    }
    if (activeReaders.length > 0) {
      const readerIds = s.readers.map((r) => r.id);
      const matchesReader = activeReaders.some(
        (id) => id !== NO_READER_FILTER && readerIds.includes(id),
      );
      const matchesUnassigned =
        activeReaders.includes(NO_READER_FILTER) && s.readers.length === 0;
      if (!matchesReader && !matchesUnassigned) return false;
    }
    if (!q) return true;
    return (
      normalizeText(s.title).includes(q) ||
      (s.author?.toLowerCase() ?? "").includes(q) ||
      (s.publisher?.toLowerCase() ?? "").includes(q)
    );
  });
  const filteredVolumes = filtered.reduce((acc, s) => acc + s.volumes.length, 0);

  function toggleTag(tag: string) {
    setActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  function toggleReader(id: string) {
    setActiveReaders((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id],
    );
  }

  return (
    <main className="container">
      <header className="app-header">
        <div className="app-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="app-logo" />
          <h1>Ma Mangathèque</h1>
        </div>
        <p className="muted">
          {filtered.length} série(s) · {filteredVolumes} tome(s)
        </p>
      </header>

      <div className="toolbar">
        <Link href="/ajouter" className="btn btn-primary">
          + Ajouter
        </Link>
        <ViewToggle value={view} onChange={changeView} />
      </div>

      <div className="filters">
        <input
          className="input search-input"
          type="search"
          placeholder="Rechercher un titre, un auteur, un éditeur…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Rechercher"
        />
        {hasActiveFilters && (
          <div>
            <button type="button" className="chip chip-clear-filters" onClick={clearFilters}>
              ✕ Tout effacer
            </button>
          </div>
        )}
        {allTags.length > 0 && (
          <div className="chips filter-tags" role="group" aria-label="Filtrer par tag">
            {(tagsExpanded ? allTags : allTags.slice(0, TAGS_COLLAPSED_COUNT)).map((tag) => (
              <button
                key={tag}
                type="button"
                className={`chip chip-tag chip-filter${activeTags.includes(tag) ? " active" : ""}`}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            ))}
            {allTags.length > TAGS_COLLAPSED_COUNT && (
              <button
                type="button"
                className="chip chip-filter chip-toggle-tags"
                onClick={() => setTagsExpanded((prev) => !prev)}
                aria-expanded={tagsExpanded}
              >
                {tagsExpanded ? "Réduire" : `+ ${allTags.length - TAGS_COLLAPSED_COUNT} autres`}
              </button>
            )}
          </div>
        )}
        {readers.length > 0 && (
          <div className="chips filter-tags" role="group" aria-label="Filtrer par lecteur">
            <button
              type="button"
              className={`chip chip-reader chip-filter${activeReaders.includes(NO_READER_FILTER) ? " active" : ""}`}
              onClick={() => toggleReader(NO_READER_FILTER)}
            >
              Non attribué
            </button>
            {readers.map((reader) => (
              <button
                key={reader.id}
                type="button"
                className={`chip chip-reader chip-filter${activeReaders.includes(reader.id) ? " active" : ""}`}
                onClick={() => toggleReader(reader.id)}
              >
                {reader.name}
              </button>
            ))}
          </div>
        )}
        {readers.length > 0 && (
          <div className="filter-actions">
            <ReadingListPanel
              readers={readers}
              selectedIds={activeReaders.filter((id) => id !== NO_READER_FILTER)}
            />
          </div>
        )}
      </div>

      <FeedbackToast toast={toast} onDone={() => setToast(null)} />

      {series.length === 0 ? (
        <p className="muted">
          Aucun manga pour l&apos;instant. Ajoute une série, scanne un code-barres ou importe un
          fichier depuis le menu Paramètres.
        </p>
      ) : filtered.length === 0 ? (
        <p className="muted">Aucune série ne correspond à la recherche.</p>
      ) : view === "grid" ? (
        <div className="grid">
          {filtered.map((s) => (
            <article key={s.id} className="card">
              <Link href={`/series/${s.id}`} className="card-link">
                {s.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="cover" src={s.coverUrl} alt={s.title} />
                ) : (
                  <div className="cover cover-placeholder">{s.title}</div>
                )}
                <div>
                  <h2>{s.title}</h2>
                  {s.author && (
                    <p className="muted">
                      {s.author}
                      {s.publisher ? ` · ${s.publisher}` : ""}
                    </p>
                  )}
                </div>
              </Link>
              <SeriesBadges
                status={s.status}
                volumes={s.volumes}
                totalVolumes={s.totalVolumes}
                complete={s.complete}
              />
              {s.readers.length > 0 && (
                <div className="chips">
                  {s.readers.map((reader) => (
                    <span key={reader.id} className="chip chip-reader">
                      {reader.name}
                    </span>
                  ))}
                </div>
              )}
              <div className="chips">
                {s.volumes.length === 0 && <span className="muted">Aucun tome</span>}
                {buildVolumeChips(s, true).map((chip) =>
                  chip.missing ? (
                    <button
                      key={chip.key}
                      type="button"
                      className="chip chip-volume-missing"
                      title={`Ajouter le tome manquant n° ${chip.number ?? "?"}`}
                      onClick={() =>
                        setPrefill({ seriesId: s.id, number: chip.number ?? 0, nonce: Date.now() })
                      }
                    >
                      {chip.text}
                    </button>
                  ) : (
                    <span key={chip.key} className="chip chip-volume-owned" title={chip.title}>
                      {chip.text}
                      {chip.isbn && <span className="chip-isbn"> · {chip.isbn}</span>}
                    </span>
                  ),
                )}
              </div>
              {s.tags.length > 0 && (
                <div className="chips">
                  {s.tags.map((t) => (
                    <span key={t} className="chip chip-tag">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              <AddTagForm seriesId={s.id} tags={s.tags} />
              <AddVolumePanel
                seriesId={s.id}
                seriesTitle={s.title}
                prefill={prefill?.seriesId === s.id ? prefill : null}
              />
              <SeriesStatusButtons seriesId={s.id} title={s.title} status={s.status} />
              <ToggleCompleteButton seriesId={s.id} complete={s.complete} />
              <button
                type="button"
                className={`btn-icon-danger${confirmDeleteId === s.id ? " confirming" : ""}`}
                onClick={() => handleDelete(s.id)}
                aria-label={
                  confirmDeleteId === s.id
                    ? `Confirmer la suppression de ${s.title}`
                    : `Supprimer ${s.title}`
                }
                title={
                  confirmDeleteId === s.id
                    ? "Cliquer encore pour confirmer la suppression"
                    : "Supprimer la série et tous ses tomes"
                }
              >
                {confirmDeleteId === s.id ? (
                  "Confirmer ?"
                ) : (
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path
                      d="M4 7 h16 M9 7 V5 a1 1 0 0 1 1-1 h4 a1 1 0 0 1 1 1 v2 M6 7 l1 13 a1 1 0 0 0 1 1 h8 a1 1 0 0 0 1-1 l1-13 M10 11 v6 M14 11 v6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="list-rows">
          {filtered.map((s) => (
            <Link key={s.id} href={`/series/${s.id}`} className="row">
              {s.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="thumb" src={s.coverUrl} alt="" />
              ) : (
                <div className="thumb cover-placeholder">{s.title.slice(0, 2)}</div>
              )}
              <div className="row-main">
                <strong>{s.title}</strong>
                <span className="muted">
                  {[s.author, s.publisher].filter(Boolean).join(" · ")}
                  {s.author || s.publisher ? " · " : ""}
                  {formatEditionCounts(s)}
                </span>
                <SeriesBadges
                  status={s.status}
                  volumes={s.volumes}
                  totalVolumes={s.totalVolumes}
                  complete={s.complete}
                />
                {s.readers.length > 0 && (
                  <span className="chips row-tags">
                    {s.readers.map((reader) => (
                      <span key={reader.id} className="chip chip-reader">
                        {reader.name}
                      </span>
                    ))}
                  </span>
                )}
                {s.tags.length > 0 && (
                  <span className="chips row-tags">
                    {s.tags.map((t) => (
                      <span key={t} className="chip chip-tag">
                        {t}
                      </span>
                    ))}
                  </span>
                )}
              </div>
              <div className="chips row-volumes">
                {buildVolumeChips(s, false).map((chip) => (
                  <span
                    key={chip.key}
                    className={`chip ${chip.missing ? "chip-volume-missing" : "chip-volume-owned"}`}
                    title={chip.missing ? "Tome manquant" : chip.title}
                  >
                    {chip.text}
                    {chip.isbn && <span className="chip-isbn"> · {chip.isbn}</span>}
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
