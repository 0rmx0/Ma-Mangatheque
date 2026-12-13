import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { buildReadingList, formatReadingListText } from "@/lib/reading-list";

const querySchema = z.object({
  readers: z
    .string()
    .transform((value) =>
      value
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().cuid()).min(1).max(50)),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({ readers: url.searchParams.get("readers") ?? "" });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Paramètre « readers » requis (ids de lecteurs séparés par des virgules)." },
      { status: 400 },
    );
  }
  const readerIds = [...new Set(parsed.data.readers)];
  const [readers, series] = await Promise.all([
    prisma.reader.findMany({
      where: { id: { in: readerIds } },
      orderBy: { name: "asc" },
    }),
    prisma.series.findMany({
      where: { readers: { some: { id: { in: readerIds } } } },
      include: {
        volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
        readers: { orderBy: { name: "asc" } },
      },
      orderBy: { title: "asc" },
    }),
  ]);
  const foundIds = new Set(readers.map((reader) => reader.id));
  const unknown = readerIds.filter((id) => !foundIds.has(id));
  if (unknown.length > 0) {
    return NextResponse.json({ error: "Lecteur introuvable.", unknown }, { status: 404 });
  }
  const list = buildReadingList(series, readers, readerIds);
  return NextResponse.json({ list, text: formatReadingListText(list) });
}
