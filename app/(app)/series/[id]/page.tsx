import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import SeriesReadersEditor from "@/components/SeriesReadersEditor";
import VolumeList from "@/components/VolumeList";
import AddVolumePanel from "@/components/AddVolumePanel";
import ToggleCompleteButton from "@/components/ToggleCompleteButton";
import SeriesSummaryButton from "@/components/SeriesSummaryButton";
import SeriesMetadataPanel from "@/components/SeriesMetadataPanel";
import SeriesStatusButtons from "@/components/SeriesStatusButtons";
import SeriesBadges from "@/components/SeriesBadges";
import SeriesEditionCounts from "@/components/SeriesEditionCounts";

export const dynamic = "force-dynamic";

export default async function SeriesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [series, allReaders] = await Promise.all([
    prisma.series.findUnique({
      where: { id },
      include: {
        volumes: { orderBy: [{ number: "asc" }, { acquiredAt: "asc" }] },
        readers: { orderBy: { name: "asc" } },
      },
    }),
    prisma.reader.findMany({ orderBy: { name: "asc" } }),
  ]);
  if (!series) notFound();

  return (
    <main className="container">
      <p>
        <Link href="/" className="muted">
          ← Accueil
        </Link>
      </p>
      <header className="series-header">
        {series.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="cover" src={series.coverUrl} alt={series.title} />
        ) : (
          <div className="cover cover-placeholder">{series.title}</div>
        )}
        <div>
          <h1>{series.title}</h1>
          {series.author && (
            <p className="muted">
              {series.author}
              {series.publisher ? ` · ${series.publisher}` : ""}
            </p>
          )}
          <SeriesBadges
            status={series.status}
            volumes={series.volumes}
            totalVolumes={series.totalVolumes}
            complete={series.complete}
          />
          <SeriesEditionCounts
            volumes={series.volumes}
            totalVolumes={series.totalVolumes}
            totalVolumesVo={series.totalVolumesVo}
          />
          <SeriesStatusButtons seriesId={series.id} title={series.title} status={series.status} />
          {series.summary && <p>{series.summary}</p>}
          {series.tags.length > 0 && (
            <div className="chips">
              {series.tags.map((t) => (
                <span key={t} className="chip chip-tag">
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
      </header>
      <AddVolumePanel seriesId={series.id} seriesTitle={series.title} />
      <ToggleCompleteButton seriesId={series.id} complete={series.complete} />
      <SeriesSummaryButton seriesId={series.id} />
      <SeriesReadersEditor
        seriesId={series.id}
        title={series.title}
        allReaders={allReaders}
        assigned={series.readers}
      />
      <SeriesMetadataPanel
        series={{
          id: series.id,
          title: series.title,
          author: series.author,
          publisher: series.publisher,
          coverUrl: series.coverUrl,
          summary: series.summary,
          totalVolumes: series.totalVolumes,
          totalVolumesVo: series.totalVolumesVo,
        }}
      />
      <VolumeList
        volumes={series.volumes}
        totalVolumes={series.totalVolumes}
        totalVolumesVo={series.totalVolumesVo}
      />
    </main>
  );
}
