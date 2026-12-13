import { test } from "node:test";
import assert from "node:assert/strict";

const { countByEdition, editionOf, missingVolumeNumbers, isSeriesComplete, volumesOfEdition } =
  await import("../lib/volumes.ts");

const vf = (number: number | null, extra: Record<string, unknown> = {}) => ({
  number,
  edition: "VF",
  ...extra,
});
const vo = (number: number | null) => ({ number, edition: "VO" });

test("editionOf defaults missing edition to VF", () => {
  assert.equal(editionOf({ edition: "VO" }), "VO");
  assert.equal(editionOf({ edition: "VF" }), "VF");
  assert.equal(editionOf({}), "VF");
  assert.equal(editionOf({ edition: null }), "VF");
});

test("countByEdition splits VF and VO", () => {
  assert.deepEqual(countByEdition([vf(1), vf(2), vo(1), vo(2), vo(3), { number: 4 }]), {
    vf: 3,
    vo: 3,
  });
  assert.deepEqual(countByEdition([]), { vf: 0, vo: 0 });
});

test("volumesOfEdition filters by edition", () => {
  const volumes = [vf(1), vo(1), vf(2)];
  assert.deepEqual(volumesOfEdition(volumes, "VF").map((v) => v.number), [1, 2]);
  assert.deepEqual(volumesOfEdition(volumes, "VO").map((v) => v.number), [1]);
});

test("missingVolumeNumbers can be scoped to one edition", () => {
  const volumes = [vf(1), vf(3), vo(2)];
  // All editions mixed: gap at 2 is "filled" by the VO volume.
  assert.deepEqual(missingVolumeNumbers(volumes), []);
  // VF only: 2 is missing.
  assert.deepEqual(missingVolumeNumbers(volumes, "VF"), [2]);
  // VO only: no owned VF-style numbering above 2 -> only 1 is missing.
  assert.deepEqual(missingVolumeNumbers(volumes, "VO"), [1]);
});

test("isSeriesComplete can be scoped to the VF edition", () => {
  const volumes = [vf(1), vf(2), vo(3)];
  // Legacy behavior without edition: every owned number counts, VO included.
  assert.equal(isSeriesComplete(volumes, 3), true);
  assert.equal(isSeriesComplete(volumes, 2), true);
  // Scoped to VF: the VO tome does not fill the VF gap.
  assert.equal(isSeriesComplete(volumes, 2, "VF"), true);
  assert.equal(isSeriesComplete(volumes, 3, "VF"), false);
});
