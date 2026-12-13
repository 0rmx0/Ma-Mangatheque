import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeIsbn } from "@/lib/isbn";
import { searchByTitle, type TitleSearchResult } from "@/lib/search";
import { extractTomeNumber } from "@/lib/series";

type RouteContext = { params: Promise<{ id: string }> };

const addVolumeSchema = z.object({
  number: z.coerce.number().int().positive().optional(),
  title: z.string().optional(),
  isbn: z.string().optional(),
  coverUrl: z.string().url().optional().or(z.literal("")),
  edition: z.enum(["VF", "VO"]).optional(),
});

export async function POST(req: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = addVolumeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const series = await prisma.series.findUnique({ where: { id } });
  if (!series) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }

  let isbn: string | null = null;
  if (parsed.data.isbn) {
    isbn = normalizeIsbn(parsed.data.isbn);
    if (!isbn) {
      return NextResponse.json({ error: "ISBN invalide" }, { status: 400 });
    }
    const duplicate = await prisma.volume.findUnique({ where: { isbn } });
    if (duplicate) {
      return NextResponse.json(
        { error: "Un tome avec cet ISBN existe déjà dans la bibliothèque" },
        { status: 409 },
      );
    }
  }

  // No ISBN: fall back to a title search so the volume still gets metadata
  // (number, title, cover) and the series gets any missing fields.
  let matched: TitleSearchResult | null = null;
  if (!isbn && parsed.data.title) {
    const results = await searchByTitle(parsed.data.title);
    matched = results[0] ?? null;
    console.log(
      `[volume] title-search "${parsed.data.title}" -> ${matched ? `match (${matched.source})` : "no match"}`,
    );
  }

  const volume = await prisma.volume.create({
    data: {
      seriesId: id,
      number:
        parsed.data.number ??
        matched?.number ??
        (parsed.data.title ? extractTomeNumber(parsed.data.title) : null),
      title: parsed.data.title || matched?.title || null,
      isbn,
      coverUrl: parsed.data.coverUrl || matched?.coverUrl || null,
      source: "MANUAL",
      edition: parsed.data.edition ?? "VF",
    },
  });

  if (matched) {
    await prisma.series.update({
      where: { id },
      data: {
        author: series.author ?? (matched.authors.join(", ") || null),
        publisher: series.publisher ?? matched.publisher,
        coverUrl: series.coverUrl ?? matched.coverUrl,
        summary: series.summary ?? matched.description,
        totalVolumes: series.totalVolumes ?? matched.totalVolumes ?? null,
      },
    });
  }

  return NextResponse.json({ volume }, { status: 201 });
}
