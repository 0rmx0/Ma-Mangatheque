"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import BarcodeScanner from "./BarcodeScanner";
import FeedbackToast, { type Toast } from "./FeedbackToast";
import type { TitleSearchResult } from "@/lib/search";

type Mode = "manual" | "scan";

export default function AddVolumePanel({
  seriesId,
  seriesTitle,
  prefill,
}: {
  seriesId: string;
  seriesTitle: string;
  prefill?: { number: number; nonce: number } | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("manual");
  const [form, setForm] = useState({ number: "", isbn: "", title: "", edition: "VF" });
  const [coverUrl, setCoverUrl] = useState("");
  const [results, setResults] = useState<TitleSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [toast, setToast] = useState<Toast>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (prefill && prefill.number > 0) {
      setOpen(true);
      setMode("manual");
      setForm((f) => ({ ...f, number: String(prefill.number) }));
    }
  }, [prefill]);

  async function searchMetadata() {
    const query = (form.title || seriesTitle).trim();
    if (query.length < 2) return;
    setSearching(true);
    setToast(null);
    setResults([]);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Recherche impossible" });
        return;
      }
      setResults(data.results ?? []);
      if (!data.results?.length) {
        setToast({ kind: "error", text: `Aucune métadonnée trouvée pour « ${query} ».` });
      }
    } catch {
      setToast({ kind: "error", text: "Erreur réseau pendant la recherche" });
    } finally {
      setSearching(false);
    }
  }

  function applyResult(result: TitleSearchResult) {
    setForm({
      number: result.number ? String(result.number) : form.number,
      isbn: form.isbn,
      title: result.title,
      edition: form.edition,
    });
    setCoverUrl(result.coverUrl ?? "");
    setResults([]);
  }

  async function submitManual(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${seriesId}/volumes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          number: form.number ? Number(form.number) : undefined,
          isbn: form.isbn || undefined,
          title: form.title || undefined,
          coverUrl: coverUrl || undefined,
          edition: form.edition,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Erreur lors de l'ajout du tome" });
        return;
      }
      setToast({
        kind: "success",
        text: `Tome ajouté à « ${seriesTitle} »${data.volume?.number ? ` (T${data.volume.number})` : ""}.`,
      });
      setForm({ number: "", isbn: "", title: "", edition: "VF" });
      setCoverUrl("");
      setResults([]);
      router.refresh();
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  async function handleScan(code: string) {
    setToast(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isbn: code, seriesId }),
      });
      const data = await res.json();
      if (res.ok) {
        const v = data.volume;
        setToast({
          kind: "success",
          text: `Ajouté à « ${data.series.title} » : tome ${v.number ?? "?"}${
            v.title ? ` — ${v.title}` : ""
          } (ISBN ${v.isbn}).`,
        });
        router.refresh();
      } else {
        setToast({ kind: "error", text: data.error ?? "Scan impossible" });
      }
    } catch {
      setToast({ kind: "error", text: "Erreur réseau pendant le scan" });
    }
  }

  return (
    <div className="add-volume">
      <button type="button" className="btn" onClick={() => setOpen((o) => !o)}>
        {open ? "Fermer" : "Ajouter un tome"}
      </button>
      {open && (
        <div className="panel">
          <div className="mode-switch" role="group" aria-label="Mode d'ajout">
            <button
              type="button"
              className={mode === "manual" ? "btn btn-primary" : "btn"}
              onClick={() => setMode("manual")}
            >
              Saisie manuelle
            </button>
            <button
              type="button"
              className={mode === "scan" ? "btn btn-primary" : "btn"}
              onClick={() => setMode("scan")}
            >
              Scanner un code-barres
            </button>
          </div>
          {mode === "manual" ? (
            <form onSubmit={submitManual}>
              <div className="form-row">
                <div className="field">
                  <label htmlFor={`number-${seriesId}`}>N° tome</label>
                  <input
                    id={`number-${seriesId}`}
                    className="input"
                    type="number"
                    min={1}
                    value={form.number}
                    onChange={(e) => setForm({ ...form, number: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`isbn-${seriesId}`}>ISBN</label>
                  <input
                    id={`isbn-${seriesId}`}
                    className="input"
                    value={form.isbn}
                    onChange={(e) => setForm({ ...form, isbn: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`title-${seriesId}`}>Titre</label>
                  <input
                    id={`title-${seriesId}`}
                    className="input"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder={seriesTitle}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`edition-${seriesId}`}>Édition</label>
                  <select
                    id={`edition-${seriesId}`}
                    className="input"
                    value={form.edition}
                    onChange={(e) => setForm({ ...form, edition: e.target.value })}
                  >
                    <option value="VF">VF</option>
                    <option value="VO">VO</option>
                  </select>
                </div>
              </div>
              <div className="form-actions">
                <button
                  className="btn"
                  type="button"
                  onClick={searchMetadata}
                  disabled={searching || (form.title || seriesTitle).trim().length < 2}
                >
                  {searching ? "Recherche…" : "Rechercher les métadonnées"}
                </button>
                <button className="btn btn-primary" type="submit" disabled={busy}>
                  Ajouter ce tome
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
                    >
                      {result.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="search-cover" src={result.coverUrl} alt="" />
                      ) : (
                        <span className="search-cover search-cover-ph" aria-hidden="true" />
                      )}
                      <span className="search-item-text">
                        <strong>
                          {result.title}
                          {result.number ? ` — T${result.number}` : ""}
                        </strong>
                        <span className="muted">
                          {[result.authors.join(", "), result.publisher, result.source]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </form>
          ) : (
            <BarcodeScanner onScanned={handleScan} />
          )}
        </div>
      )}
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
