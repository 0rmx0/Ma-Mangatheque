import type { Series, Volume } from "@prisma/client";
import { isSeriesComplete, missingVolumeNumbers, volumesOfEdition } from "@/lib/volumes";

export default function SeriesBadges({
  status,
  volumes,
  totalVolumes,
  complete,
}: {
  status: Series["status"];
  volumes: Volume[];
  totalVolumes: Series["totalVolumes"];
  complete: boolean;
}) {
  // Gaps and completeness refer to the VF edition (totalVolumes counts VF volumes).
  const vfVolumes = volumesOfEdition(volumes, "VF");
  const missing = missingVolumeNumbers(vfVolumes);
  const isComplete = complete || isSeriesComplete(vfVolumes, totalVolumes);
  return (
    <span className="chips">
      {status === "CONTINU" && (
        <span className="chip chip-status chip-status-continu">À continuer</span>
      )}
      {status === "STOP" && <span className="chip chip-status chip-status-stop">Arrêtée</span>}
      {volumes.length > 0 && missing.length > 0 && (
        <span className="chip chip-gaps" title={`Tomes manquants : ${missing.join(", ")}`}>
          Trous ({missing.length})
        </span>
      )}
      {isComplete && <span className="chip chip-complete">Complète</span>}
    </span>
  );
}
