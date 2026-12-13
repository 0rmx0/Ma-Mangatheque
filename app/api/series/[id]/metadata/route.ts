import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

// Apply metadata picked from a manual title search. Null/empty values clear
// the corresponding field; absent keys are left untouched.
const applyMetadataSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  author: z.string().trim().max(200).nullish(),
  publisher: z.string().trim().max(200).nullish(),
  coverUrl: z.string().url().max(500).nullish().or(z.literal("")),
  summary: z.string().max(5000).nullish(),
  totalVolumes: z.number().int().positive().nullish(),
  totalVolumesVo: z.number().int().positive().nullish(),
  source: z.string().max(40).optional(),
});

export async function POST(req: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = applyMetadataSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const existing = await prisma.series.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  const data: Record<string, unknown> = {};
  if (parsed.data.title !== undefined) data.title = parsed.data.title;
  for (const key of ["author", "publisher", "summary"] as const) {
    if (parsed.data[key] !== undefined) data[key] = parsed.data[key] || null;
  }
  if (parsed.data.coverUrl !== undefined) data.coverUrl = parsed.data.coverUrl || null;
  if (parsed.data.totalVolumes !== undefined) data.totalVolumes = parsed.data.totalVolumes ?? null;
  if (parsed.data.totalVolumesVo !== undefined)
    data.totalVolumesVo = parsed.data.totalVolumesVo ?? null;
  const series = await prisma.series.update({ where: { id }, data });
  console.log(
    `[metadata] series=${id} applied keys=${Object.keys(data).join(",") || "-"} source=${parsed.data.source ?? "manual"}`,
  );
  return NextResponse.json({ series });
}

// Clear the metadata (author, publisher, cover, summary, volume count) but
// keep the title and tags, so a fresh manual search can be done afterwards.
export async function DELETE(_req: Request, { params }: RouteContext) {
  const { id } = await params;
  const existing = await prisma.series.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  const series = await prisma.series.update({
    where: { id },
    data: {
      author: null,
      publisher: null,
      coverUrl: null,
      summary: null,
      totalVolumes: null,
      totalVolumesVo: null,
    },
  });
  console.log(`[metadata] series=${id} cleared`);
  return NextResponse.json({ series });
}
