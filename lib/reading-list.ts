import type { Reader, Series, Volume } from "@prisma/client";
import { isSeriesComplete, missingVolumeNumbers } from "./volumes.ts";

export type ReadingListSeries = {
  id: string;
  title: string;
  status: Series["status"];
  ownedCount: number;
  totalVolumes: number | null;
  missingNumbers: number[];
  complete: boolean;
};

export type ReaderReadingList = {
  id: string;
  name: string;
  seriesCount: number;
  missingTotal: number;
  series: ReadingListSeries[];
};

export type ReadingList = {
  readers: ReaderReadingList[];
  generatedAt: Date;
};

type SeriesWithRelations = Series & { volumes: Volume[]; readers: Reader[] };

// Series are sorted by descending gap count so the "what to catch up on" list
// comes first, then alphabetically.
export function buildReadingList(
  series: SeriesWithRelations[],
  readers: Reader[],
  readerIds: string[],
  generatedAt: Date = new Date(),
): ReadingList {
  const wanted = new Set(readerIds);
  const list = readers
    .filter((reader) => wanted.has(reader.id))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"))
    .map((reader) => {
      const entries: ReadingListSeries[] = series
        .filter((s) => s.readers.some((r) => r.id === reader.id))
        .map((s) => ({
          id: s.id,
          title: s.title,
          status: s.status,
          ownedCount: s.volumes.length,
          totalVolumes: s.totalVolumes,
          missingNumbers: missingVolumeNumbers(s.volumes),
          complete: s.complete || isSeriesComplete(s.volumes, s.totalVolumes),
        }))
        .sort(
          (a, b) =>
            b.missingNumbers.length - a.missingNumbers.length ||
            a.title.localeCompare(b.title, "fr"),
        );
      return {
        id: reader.id,
        name: reader.name,
        seriesCount: entries.length,
        missingTotal: entries.reduce((acc, s) => acc + s.missingNumbers.length, 0),
        series: entries,
      };
    });
  return { readers: list, generatedAt };
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function statusLabel(status: Series["status"]): string {
  if (status === "CONTINU") return "À continuer";
  if (status === "STOP") return "Arrêtée";
  return "Non précisé";
}

export function formatReadingListText(list: ReadingList): string {
  const names = list.readers.map((r) => r.name).join(", ");
  const lines: string[] = [];
  lines.push(`Liste de lecture — ${names}`);
  lines.push(`Générée le ${formatDate(list.generatedAt)}`);
  for (const reader of list.readers) {
    lines.push("");
    lines.push(`## ${reader.name} — ${reader.seriesCount} série(s), ${reader.missingTotal} tome(s) manquant(s)`);
    if (reader.series.length === 0) {
      lines.push("- Aucune série attribuée.");
      continue;
    }
    for (const s of reader.series) {
      const progress = s.totalVolumes ? `${s.ownedCount}/${s.totalVolumes}` : `${s.ownedCount} tome(s)`;
      const gaps = s.missingNumbers.length > 0 ? `, manquants : ${s.missingNumbers.join(", ")}` : "";
      lines.push(`- ${s.title} (${statusLabel(s.status)}) — possédés ${progress}${gaps}`);
    }
  }
  return lines.join("\n");
}
