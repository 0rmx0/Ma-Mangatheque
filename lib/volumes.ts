export type Edition = "VF" | "VO";

// Volumes created before the VF/VO split have no edition: treat them as VF.
export function editionOf(volume: { edition?: string | null }): Edition {
  return volume.edition === "VO" ? "VO" : "VF";
}

export function countByEdition(volumes: { edition?: string | null }[]): {
  vf: number;
  vo: number;
} {
  let vf = 0;
  let vo = 0;
  for (const volume of volumes) {
    if (editionOf(volume) === "VO") vo += 1;
    else vf += 1;
  }
  return { vf, vo };
}

export function volumesOfEdition<T extends { edition?: string | null }>(
  volumes: T[],
  edition: Edition,
): T[] {
  return volumes.filter((volume) => editionOf(volume) === edition);
}

type NumberedVolume = { number: number | null; edition?: string | null };

function ownedNumbers(volumes: NumberedVolume[]): Set<number> {
  return new Set(
    volumes
      .map((v) => v.number)
      .filter((n): n is number => n !== null && Number.isInteger(n) && n > 0),
  );
}

export function missingVolumeNumbers(
  volumes: NumberedVolume[],
  edition?: Edition,
): number[] {
  const list = edition ? volumesOfEdition(volumes, edition) : volumes;
  const set = ownedNumbers(list);
  if (set.size === 0) return [];
  const max = Math.max(...set);
  const missing: number[] = [];
  for (let n = 1; n <= max; n += 1) {
    if (!set.has(n)) missing.push(n);
  }
  return missing;
}

// A series is complete only when the published volume count is known and every
// volume from 1 to totalVolumes is owned (VF edition by default).
export function isSeriesComplete(
  volumes: NumberedVolume[],
  totalVolumes: number | null,
  edition?: Edition,
): boolean {
  if (!totalVolumes || totalVolumes <= 0) return false;
  const owned = ownedNumbers(edition ? volumesOfEdition(volumes, edition) : volumes);
  for (let n = 1; n <= totalVolumes; n += 1) {
    if (!owned.has(n)) return false;
  }
  return true;
}
