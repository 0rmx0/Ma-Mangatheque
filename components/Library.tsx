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
import { missingVolumeNumbers } from "@/lib/volumes";

type SeriesWithVolumes = Series & { volumes: Volume[]; readers: Reader[] };

type VolumeChip = { key: string; text: string; title?: string; missing: boolean };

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
        text: `T${n}${includeIsbn && v.isbn ? ` · ${v.isbn}` : ""}`,
        title: v.title ?? undefined,
        missing: false,
      });
    } else if (missing.has(n)) {
      chips.push({ key: `missing-${n}`, text: `T${n}`, missing: true });
    }
  }
  for (const v of s.volumes.filter((vol) => vol.number === null)) {
    chips.push({
      key: v.id,
      text: includeIsbn && v.isbn ? `T? · ${v.isbn}` : "T?",
      title: v.title ?? undefined,
      missing: false,
    });
  }
  return chips;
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
    if (!window.confirm("Supprimer cette série et tous ses tomes ?")) return;
    await fetch(`/api/series/${seriesId}`, { method: "DELETE" });
    router.refresh();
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
      if (!activeReaders.some((id) => readerIds.includes(id))) return false;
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
        {allTags.length > 0 && (
          <div className="chips filter-tags" role="group" aria-label="Filtrer par tag">
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`chip chip-tag chip-filter${activeTags.includes(tag) ? " active" : ""}`}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
        {readers.length > 0 && (
          <div className="chips filter-tags" role="group" aria-label="Filtrer par lecteur">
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
                {buildVolumeChips(s, true).map((chip) => (
                  <span
                    key={chip.key}
                    className={`chip ${chip.missing ? "chip-volume-missing" : "chip-volume-owned"}`}
                    title={chip.title ?? (chip.missing ? "Tome manquant" : undefined)}
                  >
                    {chip.text}
                  </span>
                ))}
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
              <AddVolumePanel seriesId={s.id} seriesTitle={s.title} />
              <SeriesStatusButtons seriesId={s.id} title={s.title} status={s.status} />
              <ToggleCompleteButton seriesId={s.id} complete={s.complete} />
              <button className="btn btn-danger" onClick={() => handleDelete(s.id)}>
                Supprimer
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
                  {s.volumes.length}
                  {s.totalVolumes ? `/${s.totalVolumes}` : ""} tome(s)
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
