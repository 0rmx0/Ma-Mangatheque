import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Prisma, type Volume, type Reader } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizeIsbn, lookupIsbn, probeIsbnCover } from "@/lib/isbn";
import { searchByTitle, type TitleSearchResult } from "@/lib/search";
import { extractTomeNumber, mergeDuplicateSeries, normalizeTags } from "@/lib/series";
import {
  countByEdition,
  isSeriesComplete,
  missingVolumeNumbers,
  volumesOfEdition,
} from "@/lib/volumes";
import { buildSeriesSummary, formatSeriesSummaryText } from "@/lib/summary";
import { buildReadingList, formatReadingListText } from "@/lib/reading-list";
import { scanIsbn } from "@/lib/scan";
import { getAppVersion } from "@/lib/version";
import { runImport } from "@/lib/import";
import { backupInputShape, buildBackup, restoreBackup } from "@/lib/backup";
import { refreshMetadata } from "@/lib/metadata";
import {
  REGISTRATION_OPEN_KEY,
  isRegistrationOpenValue,
  MCP_API_KEY_HASH_KEY,
  MCP_API_KEY_LAST4_KEY,
  generateApiKey,
} from "@/lib/settings";
import { hashToken } from "@/lib/oauth";

type SeriesWithRelations = Prisma.SeriesGetPayload<{
  include: { volumes: true; readers: true };
}>;

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function serializeSeries(series: SeriesWithRelations) {
  return {
    id: series.id,
    title: series.title,
    author: series.author,
    publisher: series.publisher,
    coverUrl: series.coverUrl,
    summary: series.summary,
    tags: series.tags,
    status: series.status,
    totalVolumes: series.totalVolumes,
    totalVolumesVo: series.totalVolumesVo,
    complete: isSeriesComplete(volumesOfEdition(series.volumes, "VF"), series.totalVolumes),
    ownedVolumes: series.volumes.length,
    ownedVolumesVf: countByEdition(series.volumes).vf,
    ownedVolumesVo: countByEdition(series.volumes).vo,
    missingNumbers: missingVolumeNumbers(volumesOfEdition(series.volumes, "VF")),
    readers: series.readers.map((reader) => reader.name),
  };
}

function serializeVolume(volume: Volume) {
  return {
    id: volume.id,
    seriesId: volume.seriesId,
    number: volume.number,
    title: volume.title,
    isbn: volume.isbn,
    coverUrl: volume.coverUrl,
    source: volume.source,
    edition: volume.edition,
    acquiredAt: volume.acquiredAt,
  };
}

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "ma-magatheque",
    version: getAppVersion(),
  });

  server.registerTool(
    "list_series",
    {
      title: "Lister les séries",
      description:
        "Liste les séries de la bibliothèque, avec pour chaque série le nombre de tomes possédés et les numéros manquants. Filtres optionnels : texte (titre/auteur/éditeur), tag, statut.",
      inputSchema: {
        query: z.string().optional(),
        tag: z.string().optional(),
        status: z.enum(["CONTINU", "STOP"]).optional(),
        limit: z.number().int().min(1).max(200).default(50),
      },
    },
    async ({ query, tag, status, limit }) => {
      const series = await prisma.series.findMany({
        where: {
          ...(query
            ? {
                OR: [
                  { title: { contains: query, mode: "insensitive" } },
                  { author: { contains: query, mode: "insensitive" } },
                  { publisher: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
          ...(tag ? { tags: { has: tag } } : {}),
          ...(status ? { status } : {}),
        },
        include: {
          volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
          readers: { orderBy: { name: "asc" } },
        },
        orderBy: { title: "asc" },
        take: limit,
      });
      return json({ count: series.length, series: series.map(serializeSeries) });
    },
  );

  server.registerTool(
    "get_series",
    {
      title: "Détail d'une série",
      description:
        "Détail d'une série (par id ou par titre) avec la liste de ses tomes possédés, les numéros manquants et les lecteurs.",
      inputSchema: {
        id: z.string().cuid().optional(),
        title: z.string().optional(),
      },
    },
    async ({ id, title }) => {
      if (!id && !title) return failure("Indiquez « id » ou « title ».");
      const series = id
        ? await prisma.series.findUnique({
            where: { id },
            include: {
              volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
              readers: { orderBy: { name: "asc" } },
            },
          })
        : await prisma.series.findFirst({
            where: { title: { equals: title, mode: "insensitive" } },
            include: {
              volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
              readers: { orderBy: { name: "asc" } },
            },
          });
      if (!series) return failure("Série introuvable.");
      return json({
        ...serializeSeries(series),
        volumes: series.volumes.map(serializeVolume),
      });
    },
  );

  server.registerTool(
    "series_summary",
    {
      title: "Fiche récapitulative d'une série",
      description:
        "Génère la fiche récapitulative d'une série (par « id » ou « title ») : métadonnées, statut, lecteurs, progression, tomes manquants et liste des tomes possédés, plus une version texte copiable (champ « text »).",
      inputSchema: {
        id: z.string().cuid().optional(),
        title: z.string().optional(),
      },
    },
    async ({ id, title }) => {
      if (!id && !title) return failure("Indiquez « id » ou « title ».");
      const series = id
        ? await prisma.series.findUnique({
            where: { id },
            include: {
              volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
              readers: { orderBy: { name: "asc" } },
            },
          })
        : await prisma.series.findFirst({
            where: { title: { equals: title, mode: "insensitive" } },
            include: {
              volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
              readers: { orderBy: { name: "asc" } },
            },
          });
      if (!series) return failure("Série introuvable.");
      const summary = buildSeriesSummary(series);
      console.log(`[mcp] series_summary "${series.title}" (${series.id})`);
      return json({ summary, text: formatSeriesSummaryText(summary) });
    },
  );

  server.registerTool(
    "list_readers",
    {
      title: "Lister les lecteurs",
      description: "Liste les lecteurs et le nombre de séries qui leur sont affectées.",
      inputSchema: {},
    },
    async () => {
      const readers = await prisma.reader.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { series: true } } },
      });
      return json({
        readers: readers.map((reader: Reader & { _count: { series: number } }) => ({
          id: reader.id,
          name: reader.name,
          seriesCount: reader._count.series,
        })),
      });
    },
  );

  server.registerTool(
    "reading_list",
    {
      title: "Liste de lecture d'un ou plusieurs lecteurs",
      description:
        "Génère la liste de lecture pour un ou plusieurs lecteurs (tableau d'id, voir list_readers) : séries attribuées, progression, tomes manquants, triées par nombre de tomes manquants décroissant, plus une version texte copiable (champ « text »).",
      inputSchema: {
        readers: z.array(z.string().cuid()).min(1).max(50),
      },
    },
    async ({ readers: readerIds }) => {
      const uniqueIds = [...new Set(readerIds)];
      const [readers, series] = await Promise.all([
        prisma.reader.findMany({
          where: { id: { in: uniqueIds } },
          orderBy: { name: "asc" },
        }),
        prisma.series.findMany({
          where: { readers: { some: { id: { in: uniqueIds } } } },
          include: {
            volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
            readers: { orderBy: { name: "asc" } },
          },
          orderBy: { title: "asc" },
        }),
      ]);
      const foundIds = new Set(readers.map((reader) => reader.id));
      const unknown = uniqueIds.filter((id) => !foundIds.has(id));
      if (unknown.length > 0) return failure(`Lecteur introuvable : ${unknown.join(", ")}`);
      const list = buildReadingList(series, readers, uniqueIds);
      console.log(
        `[mcp] reading_list readers=${uniqueIds.join(",")} series=${series.length} missing=${list.readers.reduce((acc, r) => acc + r.missingTotal, 0)}`,
      );
      return json({ list, text: formatReadingListText(list) });
    },
  );

  server.registerTool(
    "search_isbn",
    {
      title: "Métadonnées d'un ISBN",
      description:
        "Recherche les métadonnées d'un tome par ISBN (BnF, Sudoc, Google Books, OpenLibrary) sans rien ajouter à la bibliothèque. Indique aussi si le tome est déjà possédé.",
      inputSchema: {
        isbn: z.string().min(8).max(17),
      },
    },
    async ({ isbn: rawIsbn }) => {
      const isbn = normalizeIsbn(rawIsbn);
      if (!isbn) return failure("ISBN invalide (somme de contrôle).");
      const owned = await prisma.volume.findUnique({
        where: { isbn },
        include: { series: true },
      });
      const metadata = await lookupIsbn(isbn);
      const cover = (await probeIsbnCover(isbn)) ?? metadata?.coverUrl ?? null;
      if (!metadata) return failure(`Aucune métadonnée trouvée pour l'ISBN ${isbn}.`);
      return json({
        isbn,
        alreadyOwned: owned ? { seriesId: owned.seriesId, seriesTitle: owned.series.title } : false,
        metadata: { ...metadata, coverUrl: cover },
      });
    },
  );

  server.registerTool(
    "add_volume",
    {
      title: "Ajouter un tome manuellement",
      description:
        "Ajoute un tome à une série existante (par id ou par titre de série). L'ISBN est facultatif ; sans ISBN, une recherche par titre tente de retrouver les métadonnées du tome. « edition » vaut VF (défaut) ou VO.",
      inputSchema: {
        seriesId: z.string().cuid().optional(),
        seriesTitle: z.string().optional(),
        number: z.number().int().positive().optional(),
        title: z.string().optional(),
        isbn: z.string().optional(),
        edition: z.enum(["VF", "VO"]).optional(),
      },
    },
    async ({ seriesId, seriesTitle, number, title, isbn: rawIsbn, edition }) => {
      if (!seriesId && !seriesTitle) {
        return failure("Indiquez « seriesId » ou « seriesTitle ».");
      }
      const series = seriesId
        ? await prisma.series.findUnique({ where: { id: seriesId } })
        : await prisma.series.findFirst({
            where: { title: { equals: seriesTitle, mode: "insensitive" } },
          });
      if (!series) return failure("Série introuvable.");

      let isbn: string | null = null;
      if (rawIsbn) {
        isbn = normalizeIsbn(rawIsbn);
        if (!isbn) return failure("ISBN invalide.");
        const duplicate = await prisma.volume.findUnique({ where: { isbn } });
        if (duplicate) {
          return failure("Un tome avec cet ISBN existe déjà dans la bibliothèque.");
        }
      }

      // No ISBN: fall back to a title search so the volume still gets metadata
      // (number, title, cover) and the series gets any missing fields.
      let matched: TitleSearchResult | null = null;
      if (!isbn && title) {
        const results = await searchByTitle(title);
        matched = results[0] ?? null;
        console.log(
          `[mcp] add_volume title-search "${title}" -> ${matched ? `match (${matched.source})` : "no match"}`,
        );
      }

      const volume = await prisma.volume.create({
        data: {
          seriesId: series.id,
          number:
            number ??
            matched?.number ??
            (title ? extractTomeNumber(title) : null),
          title: title || matched?.title || null,
          isbn,
          coverUrl: matched?.coverUrl || null,
          source: "MANUAL",
          edition: edition ?? "VF",
        },
      });

      if (matched) {
        await prisma.series.update({
          where: { id: series.id },
          data: {
            author: series.author ?? (matched.authors.join(", ") || null),
            publisher: series.publisher ?? matched.publisher,
            coverUrl: series.coverUrl ?? matched.coverUrl,
            summary: series.summary ?? matched.description,
            totalVolumes: series.totalVolumes ?? matched.totalVolumes ?? null,
          },
        });
      }

      return json({ volume: serializeVolume(volume), seriesTitle: series.title });
    },
  );

  server.registerTool(
    "add_volume_by_isbn",
    {
      title: "Ajouter un tome par ISBN (scan)",
      description:
        "Ajoute un tome à partir de son ISBN (EAN-13 du code-barres) : métadonnées récupérées automatiquement (BnF/Sudoc/Google Books/OpenLibrary), série créée ou complétée, tome rattaché à « seriesId » si fourni.",
      inputSchema: {
        isbn: z.string().min(8).max(17),
        seriesId: z.string().cuid().optional(),
      },
    },
    async ({ isbn, seriesId }) => {
      const result = await scanIsbn(isbn, seriesId);
      if (!result.ok) return failure(result.error);
      return json({
        series: { id: result.series.id, title: result.series.title },
        volume: serializeVolume(result.volume),
      });
    },
  );

  server.registerTool(
    "delete_volume",
    {
      title: "Supprimer un tome",
      description:
        "Supprime un tome de la bibliothèque : par « id » du tome, par « isbn », ou par « number » dans une série indiquée par « seriesId » ou « seriesTitle ».",
      inputSchema: {
        id: z.string().cuid().optional(),
        isbn: z.string().optional(),
        seriesId: z.string().cuid().optional(),
        seriesTitle: z.string().optional(),
        number: z.number().int().positive().optional(),
      },
    },
    async ({ id, isbn: rawIsbn, seriesId, seriesTitle, number }) => {
      let volume: (Volume & { series: { id: string; title: string } }) | null = null;

      if (id) {
        volume = await prisma.volume.findUnique({
          where: { id },
          include: { series: { select: { id: true, title: true } } },
        });
      } else if (rawIsbn) {
        const isbn = normalizeIsbn(rawIsbn);
        if (!isbn) return failure("ISBN invalide (somme de contrôle).");
        volume = await prisma.volume.findUnique({
          where: { isbn },
          include: { series: { select: { id: true, title: true } } },
        });
      } else if (number && (seriesId || seriesTitle)) {
        const series = seriesId
          ? await prisma.series.findUnique({ where: { id: seriesId } })
          : await prisma.series.findFirst({
              where: { title: { equals: seriesTitle, mode: "insensitive" } },
            });
        if (!series) return failure("Série introuvable.");
        volume = await prisma.volume.findFirst({
          where: { seriesId: series.id, number },
          include: { series: { select: { id: true, title: true } } },
        });
      } else {
        return failure("Indiquez « id », ou « isbn », ou « number » avec « seriesId »/« seriesTitle ».");
      }

      if (!volume) return failure("Tome introuvable.");

      await prisma.volume.delete({ where: { id: volume.id } });
      console.log(
        `[mcp] delete_volume id=${volume.id} series=${volume.seriesId} number=${volume.number ?? "?"}`,
      );
      return json({
        deleted: serializeVolume(volume),
        series: { id: volume.series.id, title: volume.series.title },
      });
    },
  );

  server.registerTool(
    "create_series",
    {
      title: "Créer une série",
      description:
        "Crée une série vide (sans tome) avec titre obligatoire et métadonnées facultatives (auteur, éditeur, couverture, résumé, tags, nombre total de tomes).",
      inputSchema: {
        title: z.string().min(1),
        author: z.string().optional(),
        publisher: z.string().optional(),
        coverUrl: z.string().url().optional().or(z.literal("")),
        summary: z.string().optional(),
        tags: z.array(z.string()).max(20).optional(),
        totalVolumes: z.number().int().positive().nullish(),
        totalVolumesVo: z.number().int().positive().nullish(),
      },
    },
    async ({ title, author, publisher, coverUrl, summary, tags, totalVolumes, totalVolumesVo }) => {
      const series = await prisma.series.create({
        data: {
          title: title.trim(),
          author: author || null,
          publisher: publisher || null,
          coverUrl: coverUrl || null,
          summary: summary || null,
          tags: normalizeTags(tags ?? []),
          totalVolumes: totalVolumes ?? null,
          totalVolumesVo: totalVolumesVo ?? null,
        },
        include: { volumes: true, readers: true },
      });
      console.log(`[mcp] create_series "${series.title}" (${series.id})`);
      return json({ series: serializeSeries(series) });
    },
  );

  server.registerTool(
    "update_series",
    {
      title: "Modifier une série",
      description:
        "Modifie une série (par « id » ou « seriesTitle ») : titre, métadonnées (author/publisher/coverUrl/summary/totalVolumes/totalVolumesVo — null efface le champ), tags (remplacés), statut CONTINU/STOP (null efface), complete, lecteurs (tableau d'id, voir list_readers). Les champs absents sont laissés tels quels.",
      inputSchema: {
        id: z.string().cuid().optional(),
        seriesTitle: z.string().optional(),
        title: z.string().trim().min(1).max(200).optional(),
        author: z.string().trim().max(200).nullish(),
        publisher: z.string().trim().max(200).nullish(),
        coverUrl: z.string().url().max(500).nullish().or(z.literal("")),
        summary: z.string().max(5000).nullish(),
        tags: z.array(z.string()).max(20).optional(),
        status: z.enum(["CONTINU", "STOP"]).nullish(),
        complete: z.boolean().optional(),
        totalVolumes: z.number().int().positive().nullish(),
        totalVolumesVo: z.number().int().positive().nullish(),
        readers: z.array(z.string().cuid()).max(50).optional(),
      },
    },
    async (input) => {
      const { id, seriesTitle, readers, ...fields } = input;
      if (!id && !seriesTitle) {
        return failure("Indiquez « id » ou « seriesTitle ».");
      }
      const existing = id
        ? await prisma.series.findUnique({ where: { id } })
        : await prisma.series.findFirst({
            where: { title: { equals: seriesTitle, mode: "insensitive" } },
          });
      if (!existing) return failure("Série introuvable.");

      const data: Record<string, unknown> = {};
      if (fields.title !== undefined) data.title = fields.title;
      for (const key of ["author", "publisher", "coverUrl", "summary"] as const) {
        if (fields[key] !== undefined) data[key] = fields[key] || null;
      }
      if (fields.totalVolumes !== undefined) data.totalVolumes = fields.totalVolumes ?? null;
      if (fields.totalVolumesVo !== undefined) data.totalVolumesVo = fields.totalVolumesVo ?? null;
      if (fields.tags !== undefined) data.tags = normalizeTags(fields.tags);
      if (fields.status !== undefined) data.status = fields.status;
      if (fields.complete !== undefined) data.complete = fields.complete;
      if (readers !== undefined) {
        const found = await prisma.reader.findMany({
          where: { id: { in: readers } },
          select: { id: true },
        });
        if (found.length !== readers.length) return failure("Lecteur introuvable.");
        data.readers = { set: found.map((reader) => ({ id: reader.id })) };
      }

      const series = await prisma.series.update({
        where: { id: existing.id },
        data,
        include: {
          volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
          readers: { orderBy: { name: "asc" } },
        },
      });
      console.log(`[mcp] update_series ${existing.id} keys=${Object.keys(data).join(",") || "-"}`);
      return json({ series: serializeSeries(series) });
    },
  );

  server.registerTool(
    "delete_series",
    {
      title: "Supprimer une série",
      description:
        "Supprime une série (par « id » ou « title ») et tous ses tomes (cascade). Destructif.",
      inputSchema: {
        id: z.string().cuid().optional(),
        title: z.string().optional(),
      },
    },
    async ({ id, title }) => {
      if (!id && !title) return failure("Indiquez « id » ou « title ».");
      const series = id
        ? await prisma.series.findUnique({
            where: { id },
            include: { _count: { select: { volumes: true } } },
          })
        : await prisma.series.findFirst({
            where: { title: { equals: title, mode: "insensitive" } },
            include: { _count: { select: { volumes: true } } },
          });
      if (!series) return failure("Série introuvable.");
      await prisma.series.delete({ where: { id: series.id } });
      console.log(
        `[mcp] delete_series "${series.title}" (${series.id}) volumes=${series._count.volumes}`,
      );
      return json({
        deleted: { id: series.id, title: series.title, volumes: series._count.volumes },
      });
    },
  );

  server.registerTool(
    "add_reader",
    {
      title: "Ajouter un lecteur",
      description: "Crée un lecteur (nom unique).",
      inputSchema: {
        name: z.string().trim().min(1).max(40),
      },
    },
    async ({ name }) => {
      try {
        const reader = await prisma.reader.create({ data: { name } });
        console.log(`[mcp] add_reader "${reader.name}" (${reader.id})`);
        return json({ reader });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          return failure("Ce lecteur existe déjà.");
        }
        throw err;
      }
    },
  );

  server.registerTool(
    "rename_reader",
    {
      title: "Renommer un lecteur",
      description: "Renomme un lecteur (par « id »).",
      inputSchema: {
        id: z.string().cuid(),
        name: z.string().trim().min(1).max(40),
      },
    },
    async ({ id, name }) => {
      try {
        const reader = await prisma.reader.update({ where: { id }, data: { name } });
        console.log(`[mcp] rename_reader ${id} -> "${reader.name}"`);
        return json({ reader });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError) {
          if (err.code === "P2025") return failure("Lecteur introuvable.");
          if (err.code === "P2002") return failure("Ce lecteur existe déjà.");
        }
        throw err;
      }
    },
  );

  server.registerTool(
    "delete_reader",
    {
      title: "Supprimer un lecteur",
      description: "Supprime un lecteur (par « id »). Les séries associées ne sont pas supprimées.",
      inputSchema: {
        id: z.string().cuid(),
      },
    },
    async ({ id }) => {
      try {
        const reader = await prisma.reader.delete({ where: { id } });
        console.log(`[mcp] delete_reader "${reader.name}" (${id})`);
        return json({ deleted: { id, name: reader.name } });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
          return failure("Lecteur introuvable.");
        }
        throw err;
      }
    },
  );

  server.registerTool(
    "search_catalog",
    {
      title: "Rechercher dans les catalogues",
      description:
        "Recherche des métadonnées de manga par titre (BnF, Sudoc, Google Books, OpenLibrary, Nautiljon, Manga-News) sans rien ajouter à la bibliothèque.",
      inputSchema: {
        query: z.string().trim().min(2).max(120),
        maxResults: z.number().int().min(1).max(50).default(10),
      },
    },
    async ({ query, maxResults }) => {
      const results = await searchByTitle(query, maxResults);
      console.log(`[mcp] search_catalog "${query}" -> ${results.length} result(s)`);
      return json({ count: results.length, results });
    },
  );

  server.registerTool(
    "import_volumes",
    {
      title: "Importer des tomes (CSV, JSON ou XLSX)",
      description:
        "Importe des tomes en masse : « format » csv/json/xlsx et « content » brut (CSV en texte, JSON en texte, XLSX encodé en base64). Même logique que POST /api/import.",
      inputSchema: {
        format: z.enum(["csv", "json", "xlsx"]),
        content: z.string().min(1),
      },
    },
    async ({ format, content }) => {
      try {
        const result = await runImport(format, content);
        console.log(
          `[mcp] import_volumes format=${format} created=${result.created} skipped=${result.skipped}`,
        );
        return json({ format, ...result });
      } catch {
        return failure("Impossible de parser le contenu fourni.");
      }
    },
  );

  server.registerTool(
    "export_backup",
    {
      title: "Exporter la bibliothèque (backup JSON)",
      description:
        "Retourne la bibliothèque complète en JSON (mêmes données que GET /api/backup) : séries, métadonnées et tomes.",
      inputSchema: {},
    },
    async () => {
      const backup = await buildBackup();
      return json(backup);
    },
  );

  server.registerTool(
    "restore_backup",
    {
      title: "Restaurer une sauvegarde",
      description:
        "Remplace toute la bibliothèque par le contenu d'une sauvegarde (même schéma que POST /api/backup). Destructif : tous les tomes et séries actuels sont supprimés.",
      inputSchema: backupInputShape,
    },
    async ({ series }) => {
      const parsed = z.object(backupInputShape).safeParse({ series });
      if (!parsed.success) {
        return failure("Fichier de sauvegarde invalide.");
      }
      try {
        const result = await restoreBackup(parsed.data);
        console.log(`[mcp] restore_backup series=${result.series} volumes=${result.volumes}`);
        return json({ ok: true, ...result });
      } catch (err) {
        return failure(err instanceof Error ? err.message : "Restauration impossible.");
      }
    },
  );

  server.registerTool(
    "delete_library",
    {
      title: "Vider la bibliothèque",
      description:
        "Supprime toutes les séries et tous les tomes. Destructif et irréversible : exige « confirm » = \"SUPPRIMER\".",
      inputSchema: {
        confirm: z.literal("SUPPRIMER"),
      },
    },
    async () => {
      const [volumes, series] = await prisma.$transaction([
        prisma.volume.deleteMany({}),
        prisma.series.deleteMany({}),
      ]);
      console.log(`[mcp] delete_library wiped: series=${series.count} volumes=${volumes.count}`);
      return json({ deleted: { series: series.count, volumes: volumes.count } });
    },
  );

  server.registerTool(
    "dedupe_series",
    {
      title: "Dédoublonner les séries",
      description:
        "Fusionne les séries qui partagent le même titre (insensible à la casse) : tomes déplacés, champs fusionnés, doublons supprimés.",
      inputSchema: {},
    },
    async () => {
      const result = await mergeDuplicateSeries();
      console.log(`[mcp] dedupe_series done: groups=${result.groups} merged=${result.merged}`);
      return json(result);
    },
  );

  server.registerTool(
    "refresh_metadata",
    {
      title: "Rafraîchir les métadonnées",
      description:
        "Re-télécharge les métadonnées (titre, numéro, couverture, auteur, éditeur, résumé, total de tomes) des tomes possédés, par ISBN ou par titre, puis dédoublonne les séries. « seriesId » facultatif pour ne cibler qu'une série.",
      inputSchema: {
        seriesId: z.string().cuid().optional(),
      },
    },
    async ({ seriesId }) => {
      const result = await refreshMetadata(seriesId);
      return json(result);
    },
  );

  server.registerTool(
    "set_registration_open",
    {
      title: "Autoriser / bloquer la création de compte",
      description:
        "Active ou bloque la création de nouveaux comptes depuis /login (équivalent du réglage « Sécurité » de la page Paramètres). Quand bloqué, POST /api/auth/register renvoie 403 et l'onglet « Créer un compte » disparaît.",
      inputSchema: {
        open: z.boolean(),
      },
    },
    async ({ open }) => {
      await prisma.appSetting.upsert({
        where: { key: REGISTRATION_OPEN_KEY },
        update: { value: String(open) },
        create: { key: REGISTRATION_OPEN_KEY, value: String(open) },
      });
      console.log(`[mcp] set_registration_open open=${open}`);
      return json({ registrationOpen: open });
    },
  );

  server.registerTool(
    "get_registration_open",
    {
      title: "État de la création de compte",
      description:
        "Indique si la création de nouveaux comptes est actuellement autorisée sur /login.",
      inputSchema: {},
    },
    async () => {
      const setting = await prisma.appSetting.findUnique({
        where: { key: REGISTRATION_OPEN_KEY },
      });
      return json({ registrationOpen: isRegistrationOpenValue(setting?.value) });
    },
  );

  server.registerTool(
    "generate_mcp_api_key",
    {
      title: "Générer une clé Bearer pour /api/mcp",
      description:
        "Génère (ou régénère) la clé statique Bearer acceptée sur /api/mcp, pour les clients MCP qui ne gèrent pas OAuth (équivalent du bouton « Générer une clé Bearer » de la page Paramètres). L'ancienne clé est révoquée. La clé en clair n'est renvoyée qu'une fois, ici : stockez-la.",
      inputSchema: {},
    },
    async () => {
      const apiKey = generateApiKey();
      const last4 = apiKey.slice(-4);
      await prisma.$transaction([
        prisma.appSetting.upsert({
          where: { key: MCP_API_KEY_HASH_KEY },
          update: { value: hashToken(apiKey) },
          create: { key: MCP_API_KEY_HASH_KEY, value: hashToken(apiKey) },
        }),
        prisma.appSetting.upsert({
          where: { key: MCP_API_KEY_LAST4_KEY },
          update: { value: last4 },
          create: { key: MCP_API_KEY_LAST4_KEY, value: last4 },
        }),
      ]);
      console.log(`[mcp] generate_mcp_api_key last4=${last4}`);
      return json({ apiKey, last4, note: "Clé affichée une seule fois ; seul son hash est stocké." });
    },
  );

  server.registerTool(
    "get_mcp_api_key_status",
    {
      title: "État de la clé Bearer /api/mcp",
      description:
        "Indique si une clé Bearer est définie (via les paramètres ou la variable MCP_API_KEY), avec ses 4 derniers caractères. La clé elle-même n'est jamais renvoyée.",
      inputSchema: {},
    },
    async () => {
      const [hash, last4] = await Promise.all([
        prisma.appSetting.findUnique({ where: { key: MCP_API_KEY_HASH_KEY } }),
        prisma.appSetting.findUnique({ where: { key: MCP_API_KEY_LAST4_KEY } }),
      ]);
      return json({
        hasKey: Boolean(hash),
        last4: last4?.value ?? null,
        hasEnvKey: Boolean(process.env.MCP_API_KEY),
      });
    },
  );

  server.registerTool(
    "revoke_mcp_api_key",
    {
      title: "Révoquer la clé Bearer /api/mcp",
      description:
        "Supprime la clé Bearer générée depuis les paramètres (celle du .env, MCP_API_KEY, n'est pas touchée). Les clients qui l'utilisent reçoivent 401.",
      inputSchema: {},
    },
    async () => {
      await prisma.$transaction([
        prisma.appSetting.deleteMany({ where: { key: MCP_API_KEY_HASH_KEY } }),
        prisma.appSetting.deleteMany({ where: { key: MCP_API_KEY_LAST4_KEY } }),
      ]);
      console.log("[mcp] revoke_mcp_api_key done");
      return json({ hasKey: false, hasEnvKey: Boolean(process.env.MCP_API_KEY) });
    },
  );

  return server;
}
