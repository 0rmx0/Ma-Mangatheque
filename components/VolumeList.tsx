"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Volume } from "@prisma/client";
import ViewToggle, { type ViewMode } from "./ViewToggle";
import { countByEdition } from "@/lib/volumes";

function DeleteVolumeButton({ volume, onDeleted }: { volume: Volume; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const label = `le tome ${volume.number ?? "?"}${volume.title ? ` « ${volume.title} »` : ""}`;

  async function remove() {
    if (!confirming) {
      setConfirming(true);
      setTimeout(() => setConfirming(false), 3000);
      return;
    }
    setConfirming(false);
    setBusy(true);
    try {
      const res = await fetch(`/api/volumes/${volume.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        window.alert(data?.error ?? "Suppression impossible");
        return;
      }
      onDeleted();
    } catch {
      window.alert("Erreur réseau");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`btn btn-danger btn-sm${confirming ? " confirming" : ""}`}
      onClick={remove}
      disabled={busy}
      title={confirming ? `Cliquer encore pour supprimer ${label}` : `Supprimer ${label}`}
    >
      {busy ? "…" : confirming ? "Confirmer ?" : "Supprimer"}
    </button>
  );
}

export default function VolumeList({
  volumes,
  totalVolumes,
  totalVolumesVo,
}: {
  volumes: Volume[];
  totalVolumes?: number | null;
  totalVolumesVo?: number | null;
}) {
  const [view, setView] = useState<ViewMode>("grid");
  const router = useRouter();
  const counts = countByEdition(volumes);
  const title = `Tomes (${counts.vf}/${totalVolumes ?? "?"} VF${
    counts.vo > 0 || totalVolumesVo ? ` · ${counts.vo}/${totalVolumesVo ?? "?"} VO` : ""
  })`;

  function handleDeleted() {
    router.refresh();
  }

  useEffect(() => {
    const saved = localStorage.getItem("volumes-view");
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);

  function change(next: ViewMode) {
    setView(next);
    localStorage.setItem("volumes-view", next);
  }

  if (volumes.length === 0) {
    return <p className="muted">Aucun tome pour l&apos;instant.</p>;
  }

  return (
    <section>
      <div className="toolbar">
        <h2>{title}</h2>
        <ViewToggle value={view} onChange={change} />
      </div>
      {view === "grid" ? (
        <div className="grid vol-grid">
          {volumes.map((v) => (
            <div key={v.id} className="card vol-card">
              {v.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="cover" src={v.coverUrl} alt={v.title ?? `Tome ${v.number ?? "?"}`} />
              ) : (
                <div className="cover cover-placeholder">{v.number ? `T${v.number}` : "T?"}</div>
              )}
              <strong>{v.number ? `Tome ${v.number}` : "Tome ?"}</strong>
              <span className="chips">
                <span className={`chip chip-edition${v.edition === "VO" ? " chip-edition-vo" : ""}`}>
                  {v.edition}
                </span>
              </span>
              {v.title && <p className="muted">{v.title}</p>}
              {v.isbn && <p className="muted">ISBN {v.isbn}</p>}
              <DeleteVolumeButton volume={v} onDeleted={handleDeleted} />
            </div>
          ))}
        </div>
      ) : (
        <div className="list-rows">
          {volumes.map((v) => (
            <div key={v.id} className="row">
              {v.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="thumb" src={v.coverUrl} alt="" />
              ) : (
                <div className="thumb cover-placeholder">{v.number ?? "?"}</div>
              )}
              <div className="row-main">
                <strong>{v.number ? `Tome ${v.number}` : "Tome ?"}</strong>
                <span className="chips">
                  <span className={`chip chip-edition${v.edition === "VO" ? " chip-edition-vo" : ""}`}>
                    {v.edition}
                  </span>
                </span>
                {v.title && <span className="muted">{v.title}</span>}
              </div>
              {v.isbn && <span className="muted">ISBN {v.isbn}</span>}
              <DeleteVolumeButton volume={v} onDeleted={handleDeleted} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
