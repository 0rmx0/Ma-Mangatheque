import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { buildSeriesSummary, formatSeriesSummaryText } from "@/lib/summary";

const paramsSchema = z.object({ id: z.string().cuid() });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = paramsSchema.safeParse(await params);
  if (!parsed.success) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  const series = await prisma.series.findUnique({
    where: { id: parsed.data.id },
    include: {
      volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
      readers: { orderBy: { name: "asc" } },
    },
  });
  if (!series) {
    return NextResponse.json({ error: "Série introuvable" }, { status: 404 });
  }
  const summary = buildSeriesSummary(series);
  return NextResponse.json({ summary, text: formatSeriesSummaryText(summary) });
}
