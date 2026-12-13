import type { Reader, Series, Volume } from "@prisma/client";
import { countByEdition, isSeriesComplete, missingVolumeNumbers, volumesOfEdition } from "./volumes.ts";

export type SeriesSummaryVolume = {
  number: number | null;
  title: string | null;
  isbn: string | null;
  source: Volume["source"];
  edition: Volume["edition"];
  acquiredAt: Date;
};

export type SeriesSummary = {
  id: string;
  title: string;
  author: string | null;
  publisher: string | null;
  status: Series["status"];
  tags: string[];
  readers: string[];
  totalVolumes: number | null;
  totalVolumesVo: number | null;
  ownedCount: number;
  ownedVf: number;
  ownedVo: number;
  missingNumbers: number[];
  complete: boolean;
  lastAcquiredAt: Date | null;
  volumes: SeriesSummaryVolume[];
  generatedAt: Date;
};

export function buildSeriesSummary(
  series: Series & { volumes: Volume[]; readers: Reader[] },
  generatedAt: Date = new Date(),
): SeriesSummary {
  const volumes = [...series.volumes].sort(
    (a, b) =>
      (a.number ?? Number.MAX_SAFE_INTEGER) - (b.number ?? Number.MAX_SAFE_INTEGER) ||
      a.acquiredAt.getTime() - b.acquiredAt.getTime(),
  );
  const lastAcquiredAt =
    volumes.length > 0
      ? volumes.reduce((max, v) => (v.acquiredAt > max ? v.acquiredAt : max), volumes[0].acquiredAt)
      : null;
  const vfVolumes = volumesOfEdition(volumes, "VF");
  const counts = countByEdition(volumes);
  return {
    id: series.id,
    title: series.title,
    author: series.author,
    publisher: series.publisher,
    status: series.status,
    tags: series.tags,
    readers: series.readers.map((reader) => reader.name),
    totalVolumes: series.totalVolumes,
    totalVolumesVo: series.totalVolumesVo ?? null,
    ownedCount: volumes.length,
    ownedVf: counts.vf,
    ownedVo: counts.vo,
    missingNumbers: missingVolumeNumbers(vfVolumes),
    complete: series.complete || isSeriesComplete(vfVolumes, series.totalVolumes),
    lastAcquiredAt,
    volumes: volumes.map((volume) => ({
      number: volume.number,
      title: volume.title,
      isbn: volume.isbn,
      source: volume.source,
      edition: volume.edition,
      acquiredAt: volume.acquiredAt,
    })),
    generatedAt,
  };
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function statusLabel(status: Series["status"]): string {
  if (status === "CONTINU") return "À continuer";
  if (status === "STOP") return "Arrêtée";
  return "Non précisé";
}

export function formatSeriesSummaryText(summary: SeriesSummary): string {
  const lines: string[] = [];
  lines.push(`Fiche récapitulative — ${summary.title}`);
  lines.push(`Générée le ${formatDate(summary.generatedAt)}`);
  lines.push("");
  lines.push(`Auteur : ${summary.author ?? "—"}`);
  lines.push(`Éditeur : ${summary.publisher ?? "—"}`);
  lines.push(`Statut : ${statusLabel(summary.status)}`);
  lines.push(`Tags : ${summary.tags.length > 0 ? summary.tags.join(", ") : "—"}`);
  lines.push(`Lecteurs : ${summary.readers.length > 0 ? summary.readers.join(", ") : "—"}`);
  lines.push("");
  lines.push("Collection :");
  lines.push(
    `- Tomes possédés : ${summary.ownedCount} (${summary.ownedVf} VF${summary.ownedVo > 0 ? `, ${summary.ownedVo} VO` : ""})`,
  );
  lines.push(
    `- Tomes publiés connus : ${summary.totalVolumes ? `${summary.totalVolumes} VF` : "VF non connu"}${summary.totalVolumesVo ? `, ${summary.totalVolumesVo} VO` : ""}`,
  );
  if (summary.totalVolumes) {
    const percent = Math.round((summary.ownedVf / summary.totalVolumes) * 100);
    lines.push(`- Progression VF : ${summary.ownedVf}/${summary.totalVolumes} (${percent} %)`);
  }
  lines.push(`- Série complète : ${summary.complete ? "oui" : "non"}`);
  lines.push(
    `- Tomes manquants (VF) : ${
      summary.missingNumbers.length > 0 ? summary.missingNumbers.join(", ") : "aucun"
    }`,
  );
  lines.push(
    `- Dernier tome acquis : ${summary.lastAcquiredAt ? formatDate(summary.lastAcquiredAt) : "—"}`,
  );
  if (summary.volumes.length > 0) {
    lines.push("");
    lines.push("Tomes possédés :");
    for (const volume of summary.volumes) {
      const label = volume.number != null ? `Tome ${volume.number}` : "Tome sans numéro";
      const edition = volume.edition === "VO" ? " · VO" : "";
      const title = volume.title ? ` — ${volume.title}` : "";
      const isbn = volume.isbn ? ` (ISBN ${volume.isbn})` : "";
      lines.push(`- ${label}${edition}${title}${isbn}, acquis le ${formatDate(volume.acquiredAt)}`);
    }
  }
  return lines.join("\n");
}
