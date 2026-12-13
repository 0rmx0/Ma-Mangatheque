import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeIsbn } from "@/lib/isbn";
import { normalizeTags } from "@/lib/series";

export const backupVolumeSchema = z.object({
  number: z.number().int().positive().nullish(),
  title: z.string().nullish(),
  isbn: z.string().nullish(),
  coverUrl: z.string().nullish(),
  source: z.enum(["MANUAL", "SCAN", "IMPORT"]).nullish(),
  edition: z.enum(["VF", "VO"]).nullish(),
  acquiredAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), "date invalide")
    .nullish(),
});

export const backupSeriesSchema = z.object({
  title: z.string().min(1),
  author: z.string().nullish(),
  publisher: z.string().nullish(),
  coverUrl: z.string().nullish(),
  summary: z.string().nullish(),
  tags: z.array(z.string()).max(20).nullish(),
  status: z.enum(["CONTINU", "STOP"]).nullish(),
  totalVolumes: z.number().int().positive().nullish(),
  totalVolumesVo: z.number().int().positive().nullish(),
  complete: z.boolean().nullish(),
  volumes: z.array(backupVolumeSchema).nullish(),
});

// Raw shape so the MCP tool inputSchema can reuse it directly.
export const backupInputShape = { series: z.array(backupSeriesSchema) };

export const backupSchema = z.object(backupInputShape);

export type BackupData = z.infer<typeof backupSchema>;

// Shared by GET /api/backup and the MCP export_backup tool.
export async function buildBackup() {
  const series = await prisma.series.findMany({
    include: { volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] } },
    orderBy: { title: "asc" },
  });
  return {
    app: "ma-magatheque",
    version: 1,
    exportedAt: new Date().toISOString(),
    series: series.map((s) => ({
      title: s.title,
      author: s.author,
      publisher: s.publisher,
      coverUrl: s.coverUrl,
      summary: s.summary,
      tags: s.tags,
      status: s.status,
      totalVolumes: s.totalVolumes,
      totalVolumesVo: s.totalVolumesVo,
      complete: s.complete,
      volumes: s.volumes.map((v) => ({
        number: v.number,
        title: v.title,
        isbn: v.isbn,
        coverUrl: v.coverUrl,
        source: v.source,
        edition: v.edition,
        acquiredAt: v.acquiredAt.toISOString(),
      })),
    })),
  };
}

// Shared by POST /api/backup and the MCP restore_backup tool. Destructive:
// wipes volumes and series before recreating them from the backup.
export async function restoreBackup(data: BackupData): Promise<{ series: number; volumes: number }> {
  const seenIsbns = new Set<string>();
  let volumeCount = 0;
  for (const series of data.series) {
    for (const volume of series.volumes ?? []) {
      volumeCount += 1;
      if (!volume.isbn) continue;
      const isbn = normalizeIsbn(volume.isbn);
      if (!isbn) {
        throw new Error(`ISBN invalide dans la sauvegarde : ${volume.isbn}`);
      }
      if (seenIsbns.has(isbn)) {
        throw new Error(`ISBN en double dans la sauvegarde : ${isbn}`);
      }
      seenIsbns.add(isbn);
      volume.isbn = isbn;
    }
  }

  return prisma.$transaction(async (tx) => {
    await tx.volume.deleteMany({});
    await tx.series.deleteMany({});
    for (const series of data.series) {
      await tx.series.create({
        data: {
          title: series.title.trim(),
          author: series.author || null,
          publisher: series.publisher || null,
          coverUrl: series.coverUrl || null,
          summary: series.summary || null,
          tags: normalizeTags(series.tags ?? []),
          status: series.status ?? null,
          totalVolumes: series.totalVolumes ?? null,
          totalVolumesVo: series.totalVolumesVo ?? null,
          complete: series.complete ?? false,
          volumes: {
            create: (series.volumes ?? []).map((v) => ({
              number: v.number ?? null,
              title: v.title || null,
              isbn: v.isbn || null,
              coverUrl: v.coverUrl || null,
              source: v.source ?? "MANUAL",
              edition: v.edition ?? "VF",
              acquiredAt: v.acquiredAt ? new Date(v.acquiredAt) : undefined,
            })),
          },
        },
      });
    }
    return { series: data.series.length, volumes: volumeCount };
  });
}
