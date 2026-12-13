import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeTags } from "@/lib/series";

const createSeriesSchema = z.object({
  title: z.string().min(1),
  author: z.string().optional(),
  publisher: z.string().optional(),
  coverUrl: z.string().url().optional().or(z.literal("")),
  summary: z.string().optional(),
  tags: z.array(z.string()).max(20).optional(),
  totalVolumes: z.number().int().positive().nullish(),
  totalVolumesVo: z.number().int().positive().nullish(),
});

export async function GET() {
  const series = await prisma.series.findMany({
    include: {
      volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
      readers: { orderBy: { name: "asc" } },
    },
    orderBy: { title: "asc" },
  });
  return NextResponse.json({ series });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = createSeriesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const series = await prisma.series.create({
    data: {
      title: parsed.data.title.trim(),
      author: parsed.data.author || null,
      publisher: parsed.data.publisher || null,
      coverUrl: parsed.data.coverUrl || null,
      summary: parsed.data.summary || null,
      tags: normalizeTags(parsed.data.tags ?? []),
      totalVolumes: parsed.data.totalVolumes ?? null,
      totalVolumesVo: parsed.data.totalVolumesVo ?? null,
    },
    include: { volumes: true },
  });
  return NextResponse.json({ series }, { status: 201 });
}
