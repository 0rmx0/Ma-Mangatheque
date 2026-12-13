"use client";

import { useState } from "react";
import CopyButton from "./CopyButton";
import FeedbackToast, { type Toast } from "./FeedbackToast";
import type { SeriesSummary, SeriesSummaryVolume } from "@/lib/summary";

type SummaryVolumeDto = Omit<SeriesSummaryVolume, "acquiredAt"> & { acquiredAt: string };
type SummaryDto = Omit<SeriesSummary, "generatedAt" | "lastAcquiredAt" | "volumes"> & {
  generatedAt: string;
  lastAcquiredAt: string | null;
  volumes: SummaryVolumeDto[];
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function SeriesSummaryButton({ seriesId }: { seriesId: string }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<SummaryDto | null>(null);
  const [text, setText] = useState("");
  const [toast, setToast] = useState<Toast>(null);

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/series/${seriesId}/summary`);
      const data = await res.json();
      if (!res.ok) {
        setToast({ kind: "error", text: data.error ?? "Fiche indisponible" });
        return;
      }
      setSummary(data.summary);
      setText(data.text);
      setOpen(true);
    } catch {
      setToast({ kind: "error", text: "Erreur réseau" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn" onClick={toggle} disabled={busy}>
        {open ? "Masquer la fiche récapitulative" : "Générer la fiche récapitulative"}
      </button>
      {open && summary && (
        <section className="panel">
          <h2>Fiche récapitulative — {summary.title}</h2>
          <p className="muted">Générée le {formatDate(summary.generatedAt)}</p>
          <dl>
            <dt>Auteur</dt>
            <dd>{summary.author ?? "—"}</dd>
            <dt>Éditeur</dt>
            <dd>{summary.publisher ?? "—"}</dd>
            <dt>Statut</dt>
            <dd>
              {summary.status === "CONTINU"
                ? "À continuer"
                : summary.status === "STOP"
                  ? "Arrêtée"
                  : "Non précisé"}
            </dd>
            <dt>Tags</dt>
            <dd>{summary.tags.length > 0 ? summary.tags.join(", ") : "—"}</dd>
            <dt>Lecteurs</dt>
            <dd>{summary.readers.length > 0 ? summary.readers.join(", ") : "—"}</dd>
          </dl>
          <h3>Collection</h3>
          <ul>
            <li>Tomes possédés : {summary.ownedCount}</li>
            <li>Tomes publiés connus : {summary.totalVolumes ?? "non connu"}</li>
            {summary.totalVolumes != null && (
              <li>
                Progression : {summary.ownedCount}/{summary.totalVolumes} (
                {Math.round((summary.ownedCount / summary.totalVolumes) * 100)} %)
              </li>
            )}
            <li>Série complète : {summary.complete ? "oui" : "non"}</li>
            <li>
              Tomes manquants :{" "}
              {summary.missingNumbers.length > 0 ? summary.missingNumbers.join(", ") : "aucun"}
            </li>
            <li>
              Dernier tome acquis : {summary.lastAcquiredAt ? formatDate(summary.lastAcquiredAt) : "—"}
            </li>
          </ul>
          {summary.volumes.length > 0 && (
            <>
              <h3>Tomes possédés</h3>
              <ul>
                {summary.volumes.map((volume, index) => (
                  <li key={index}>
                    {volume.number != null ? `Tome ${volume.number}` : "Tome sans numéro"}
                    {volume.title ? ` — ${volume.title}` : ""}
                    {volume.isbn ? ` (ISBN ${volume.isbn})` : ""},{" "}
                    acquis le {formatDate(volume.acquiredAt)}
                  </li>
                ))}
              </ul>
            </>
          )}
          <CopyButton text={text} />
        </section>
      )}
      <FeedbackToast toast={toast} onDone={() => setToast(null)} />
    </>
  );
}
