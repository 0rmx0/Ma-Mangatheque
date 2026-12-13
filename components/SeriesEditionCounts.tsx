import type { Volume } from "@prisma/client";
import { countByEdition } from "@/lib/volumes";

export default function SeriesEditionCounts({
  volumes,
  totalVolumes,
  totalVolumesVo,
}: {
  volumes: Volume[];
  totalVolumes: number | null;
  totalVolumesVo: number | null;
}) {
  const { vf, vo } = countByEdition(volumes);
  return (
    <p className="muted">
      Possédés : {volumes.length} ({vf} VF{vo > 0 ? `, ${vo} VO` : ""}) · Parus :{" "}
      {totalVolumes != null ? `${totalVolumes} VF` : "VF inconnu"}
      {totalVolumesVo != null ? ` · ${totalVolumesVo} VO` : ""}
    </p>
  );
}
