import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeTags } from "@/lib/series";

type RouteContext = { params: Promise<{ id: string }> };

const updateSeriesSchema = z.object({
  tags: z.array(z.string()).max(20).optional(),
  complete: z.boolean().optional(),
  status: z.enum(["CONTINU", "STOP"]).nullish(),
  totalVolumes: z.number().int().positive().nullish(),
  totalVolumesVo: z.number().int().positive().nullish(),
  readers: z.array(z.string().cuid()).max(50).optional(),
});

export async function GET(_req: Request, { params }: RouteContext) {
  const { id } = await params;
  const series = await prisma.series.findUnique({
    where: { id },
    include: {
      volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
      readers: { orderBy: { name: "asc" } },
    },
  });
  if (!series) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  return NextResponse.json({ series });
}

export async function PATCH(req: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = updateSeriesSchema.safeParse(body);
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
  const data: {
    tags?: string[];
    complete?: boolean;
    status?: "CONTINU" | "STOP" | null;
    totalVolumes?: number | null;
    totalVolumesVo?: number | null;
    readers?: { set: { id: string }[] };
  } = {};
  if (parsed.data.tags) data.tags = normalizeTags(parsed.data.tags);
  if (parsed.data.complete !== undefined) data.complete = parsed.data.complete;
  if (parsed.data.status !== undefined) data.status = parsed.data.status;
  if (parsed.data.totalVolumes !== undefined) data.totalVolumes = parsed.data.totalVolumes ?? null;
  if (parsed.data.totalVolumesVo !== undefined)
    data.totalVolumesVo = parsed.data.totalVolumesVo ?? null;
  if (parsed.data.readers !== undefined) {
    const readers = await prisma.reader.findMany({
      where: { id: { in: parsed.data.readers } },
      select: { id: true },
    });
    if (readers.length !== parsed.data.readers.length) {
      return NextResponse.json({ error: "Lecteur introuvable" }, { status: 400 });
    }
    data.readers = { set: readers.map((reader) => ({ id: reader.id })) };
  }
  const series = await prisma.series.update({
    where: { id },
    data,
    include: {
      volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
      readers: { orderBy: { name: "asc" } },
    },
  });
  if (parsed.data.status !== undefined) {
    console.log(`[status] series=${id} -> ${parsed.data.status ?? "null"}`);
  }
  return NextResponse.json({ series });
}

export async function DELETE(_req: Request, { params }: RouteContext) {
  const { id } = await params;
  const existing = await prisma.series.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  await prisma.series.delete({ where: { id } });
  return NextResponse.json({ deleted: id });
}
