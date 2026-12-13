"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Reader } from "@prisma/client";
import CopyButton from "./CopyButton";
import type { ReadingList } from "@/lib/reading-list";

type Props = {
  readers: Reader[];
  selectedIds: string[];
};

export default function ReadingListPanel({ readers, selectedIds }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{ list: ReadingList; text: string } | null>(null);

  const selectedKey = selectedIds.join(",");
  const disabled = selectedIds.length === 0;
  const selectedNames = readers
    .filter((r) => selectedIds.includes(r.id))
    .map((r) => r.name)
    .join(", ");

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!open || disabled) return;
    setLoading(true);
    setError(null);
    setData(null);
    fetch(`/api/reading-list?readers=${encodeURIComponent(selectedKey)}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? "Génération impossible");
        setData(body);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [open, selectedKey, disabled]);

  return (
    <>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => setOpen(true)}
        disabled={disabled}
        title={
          disabled
            ? "Sélectionnez d'abord un ou plusieurs lecteurs dans les filtres"
            : `Générer la liste de lecture pour ${selectedNames}`
        }
      >
        Liste de lecture
      </button>
      {open && (
        <div className="modal-overlay" onClick={() => setOpen(false)}>
          <div
            className="modal panel"
            role="dialog"
            aria-modal="true"
            aria-label="Liste de lecture"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-head">
              <h2>Liste de lecture{selectedNames ? ` — ${selectedNames}` : ""}</h2>
              <button
                type="button"
                className="chip-remove modal-close"
                onClick={() => setOpen(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            {loading && <p className="muted">Génération…</p>}
            {error && <p className="message error">{error}</p>}
            {data && (
              <>
                <div className="modal-body">
                  {data.list.readers.map((reader) => (
                    <section key={reader.id}>
                      <h3 className="reading-list-reader">
                        {reader.name} — {reader.seriesCount} série(s) · {reader.missingTotal}{" "}
                        tome(s) manquant(s)
                      </h3>
                      {reader.series.length === 0 ? (
                        <p className="muted">Aucune série attribuée.</p>
                      ) : (
                        <ul className="reading-list">
                          {reader.series.map((s) => (
                            <li key={s.id}>
                              <Link href={`/series/${s.id}`} onClick={() => setOpen(false)}>
                                {s.title}
                              </Link>
                              <span className="muted">
                                {s.ownedCount}
                                {s.totalVolumes ? `/${s.totalVolumes}` : ""} tome(s)
                              </span>
                              {s.missingNumbers.length > 0 && (
                                <span className="chips">
                                  {s.missingNumbers.map((n) => (
                                    <span key={n} className="chip chip-volume-missing">
                                      T{n}
                                    </span>
                                  ))}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
                <pre className="reading-list-text">{data.text}</pre>
                <div className="form-actions">
                  <CopyButton text={data.text} />
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
