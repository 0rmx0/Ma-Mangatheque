"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import FeedbackToast, { type Toast } from "./FeedbackToast";
import type { TitleSearchResult } from "@/lib/search";

type SeriesInfo = {
  id: string;
  title: string;
  author: string | null;
  publisher: string | null;
  coverUrl: string | null;
  summary: string | null;
  totalVolumes: number | null;
  totalVolumesVo: number | null;
};

export default function SeriesMetadataPanel({ series }: { series: SeriesInfo }) {
  const router = useRouter();
  const [query, setQuery] = useState(series.title);
  const [results, setResults] = useState<TitleSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [totals, setTotals] = useState({
    vf: series.totalVolumes ? String(series.totalVolumes) : "",
    vo: series.totalVolumesVo ? String(series.totalVolumesVo) : "",
  });

  async function saveTotals(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${series.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          totalVolumes: totals.vf ? Number(totals.vf) : null,
          totalVolumesVo: totals.vo ? Number(totals.vo) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Enregistrement impossible" });
        return;
      }
      setToast({ kind: "success", text: "Totaux de tomes parus enregistrés." });
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  async function search() {
    const q = query.trim();
    if (q.length < 2) return;
    setSearching(true);
    setToast(null);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Recherche impossible" });
        return;
      }
      setResults(data.results ?? []);
      if (!data.results?.length) {
        setToast({ kind: "error", text: `Aucune métadonnée trouvée pour « ${q} ».` });
      }
    } catch {
      setToast({ kind: "error", text: "Erreur réseau pendant la recherche" });
    } finally {
      setSearching(false);
    }
  }

  async function applyResult(result: TitleSearchResult) {
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${series.id}/metadata`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: result.seriesTitle ?? result.title,
          author: result.authors.join(", ") || null,
          publisher: result.publisher ?? null,
          coverUrl: result.coverUrl ?? null,
          summary: result.description ?? null,
          totalVolumes: result.totalVolumes ?? null,
          source: result.source,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Application impossible" });
        return;
      }
      setToast({
        kind: "success",
        text: `Métadonnées appliquées à « ${data.series.title} » (source : ${result.source}).`,
      });
      setResults([]);
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  async function clearMetadata() {
    if (
      !window.confirm(
        `Effacer les métadonnées de « ${series.title} » (auteur, éditeur, couverture, résumé, nombre de tomes) ? Le titre et les tags sont conservés.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${series.id}/metadata`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Effacement impossible" });
        return;
      }
      setToast({ kind: "success", text: `Métadonnées effacées pour « ${data.series.title} ».` });
      setResults([]);
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h2>Métadonnées</h2>
      <p className="muted metadata-current">
        {[series.author, series.publisher].filter(Boolean).join(" · ") || "Aucune métadonnée"}
        {series.coverUrl ? " · couverture renseignée" : ""}
        {series.summary ? " · résumé renseigné" : ""}
        {series.totalVolumes ? ` · ${series.totalVolumes} tome(s) paru(s) en VF` : ""}
        {series.totalVolumesVo ? ` · ${series.totalVolumesVo} en VO` : ""}
      </p>
      <form onSubmit={saveTotals}>
        <div className="form-row">
          <div className="field">
            <label htmlFor={`total-vf-${series.id}`}>Tomes parus en VF</label>
            <input
              id={`total-vf-${series.id}`}
              className="input"
              type="number"
              min={1}
              value={totals.vf}
              onChange={(e) => setTotals({ ...totals, vf: e.target.value })}
              placeholder="ex. 42"
            />
          </div>
          <div className="field">
            <label htmlFor={`total-vo-${series.id}`}>Tomes parus en VO</label>
            <input
              id={`total-vo-${series.id}`}
              className="input"
              type="number"
              min={1}
              value={totals.vo}
              onChange={(e) => setTotals({ ...totals, vo: e.target.value })}
              placeholder="ex. 60"
            />
          </div>
        </div>
        <div className="form-actions">
          <button className="btn" type="submit" disabled={busy}>
            Enregistrer les totaux
          </button>
        </div>
      </form>
      <div className="form-row">
        <div className="field">
          <label htmlFor={`meta-search-${series.id}`}>Recherche par titre</label>
          <input
            id={`meta-search-${series.id}`}
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                search();
              }
            }}
          />
        </div>
      </div>
      <div className="form-actions">
        <button
          className="btn"
          type="button"
          onClick={search}
          disabled={searching || busy || query.trim().length < 2}
        >
          {searching ? "Recherche…" : "Rechercher"}
        </button>
        <button className="btn btn-danger" type="button" onClick={clearMetadata} disabled={busy}>
          Effacer les métadonnées
        </button>
      </div>
      {results.length > 0 && (
        <div className="search-results">
          {results.map((result, index) => (
            <button
              key={`${result.source}-${index}`}
              type="button"
              className="search-item"
              onClick={() => applyResult(result)}
              disabled={busy}
            >
              {result.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="search-cover" src={result.coverUrl} alt="" />
              ) : (
                <span className="search-cover search-cover-ph" aria-hidden="true" />
              )}
              <span className="search-item-text">
                <strong>
                  {result.seriesTitle ?? result.title}
                  {result.number ? ` — T${result.number}` : ""}
                </strong>
                <span className="muted">
                  {[
                    result.authors.join(", "),
                    result.publisher,
                    result.totalVolumes ? `${result.totalVolumes} tomes parus` : null,
                    result.source,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
