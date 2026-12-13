import { test } from "node:test";
import assert from "node:assert/strict";

const { buildSeriesSummary, formatSeriesSummaryText } = await import("../lib/summary.ts");

function makeVolume(overrides: Record<string, unknown>) {
  return {
    id: "v1",
    seriesId: "s1",
    number: 1,
    title: null,
    isbn: null,
    coverUrl: null,
    source: "MANUAL",
    acquiredAt: new Date("2024-01-10T00:00:00Z"),
    ...overrides,
  };
}

function makeSeries(overrides: Record<string, unknown> = {}) {
  return {
    id: "s1",
    title: "One Piece",
    author: "Eiichiro Oda",
    publisher: "Glénat",
    coverUrl: null,
    summary: null,
    tags: ["shonen"],
    status: "CONTINU",
    totalVolumes: 5,
    complete: false,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-01T00:00:00Z"),
    volumes: [
      makeVolume({ id: "v1", number: 1 }),
      makeVolume({ id: "v2", number: 3, acquiredAt: new Date("2024-03-15T00:00:00Z") }),
      makeVolume({ id: "v3", number: 5 }),
    ],
    readers: [{ id: "r1", name: "Alice", createdAt: new Date() }],
    ...overrides,
  };
}

test("buildSeriesSummary computes ownership, gaps and completeness", () => {
  const summary = buildSeriesSummary(makeSeries() as never, new Date("2024-06-01T00:00:00Z"));
  assert.equal(summary.title, "One Piece");
  assert.equal(summary.ownedCount, 3);
  assert.equal(summary.ownedVf, 3);
  assert.equal(summary.ownedVo, 0);
  assert.deepEqual(summary.missingNumbers, [2, 4]);
  assert.equal(summary.complete, false);
  assert.deepEqual(summary.readers, ["Alice"]);
  assert.equal(summary.lastAcquiredAt?.toISOString(), "2024-03-15T00:00:00.000Z");
  assert.equal(summary.volumes[0].number, 1);
  assert.equal(summary.generatedAt.toISOString(), "2024-06-01T00:00:00.000Z");
});

test("buildSeriesSummary splits VF/VO ownership and ignores VO for VF gaps", () => {
  const series = makeSeries({
    totalVolumesVo: 8,
    volumes: [
      makeVolume({ id: "v1", number: 1 }),
      makeVolume({ id: "v3", number: 3 }),
      makeVolume({ id: "vo2", number: 2, edition: "VO" }),
    ],
  });
  const summary = buildSeriesSummary(series as never);
  assert.equal(summary.ownedCount, 3);
  assert.equal(summary.ownedVf, 2);
  assert.equal(summary.ownedVo, 1);
  assert.equal(summary.totalVolumesVo, 8);
  assert.deepEqual(summary.missingNumbers, [2]); // VF gap, the VO tome does not fill it
  assert.equal(summary.volumes.find((v) => v.number === 2)?.edition, "VO");
});

test("buildSeriesSummary flags a complete series when all published volumes are owned", () => {
  const series = makeSeries({
    volumes: [1, 2, 3, 4, 5].map((n) => makeVolume({ id: `v${n}`, number: n })),
  });
  const summary = buildSeriesSummary(series as never);
  assert.equal(summary.complete, true);
  assert.deepEqual(summary.missingNumbers, []);
});

test("buildSeriesSummary honors the manual complete flag without totalVolumes", () => {
  const series = makeSeries({ totalVolumes: null, complete: true, volumes: [makeVolume({})] });
  const summary = buildSeriesSummary(series as never);
  assert.equal(summary.complete, true);
  assert.equal(summary.totalVolumes, null);
});

test("buildSeriesSummary handles an empty series", () => {
  const series = makeSeries({ volumes: [], readers: [] });
  const summary = buildSeriesSummary(series as never);
  assert.equal(summary.ownedCount, 0);
  assert.deepEqual(summary.missingNumbers, []);
  assert.equal(summary.complete, false);
  assert.equal(summary.lastAcquiredAt, null);
});

test("formatSeriesSummaryText renders a French fiche with progression and gaps", () => {
  const summary = buildSeriesSummary(makeSeries() as never, new Date("2024-06-01T00:00:00Z"));
  const text = formatSeriesSummaryText(summary);
  assert.match(text, /^Fiche récapitulative — One Piece/);
  assert.match(text, /Auteur : Eiichiro Oda/);
  assert.match(text, /Statut : À continuer/);
  assert.match(text, /Lecteurs : Alice/);
  assert.match(text, /Tomes possédés : 3 \(3 VF\)/);
  assert.match(text, /Tomes publiés connus : 5 VF/);
  assert.match(text, /Progression VF : 3\/5 \(60 %\)/);
  assert.match(text, /Série complète : non/);
  assert.match(text, /Tomes manquants \(VF\) : 2, 4/);
  assert.match(text, /Tome 1/);
  assert.match(text, /Tome 5/);
});

test("formatSeriesSummaryText adapts when the published count is unknown", () => {
  const series = makeSeries({ totalVolumes: null, status: "STOP", tags: [], readers: [] });
  const summary = buildSeriesSummary(series as never);
  const text = formatSeriesSummaryText(summary);
  assert.match(text, /Tomes publiés connus : VF non connu/);
  assert.doesNotMatch(text, /Progression VF :/);
  assert.match(text, /Statut : Arrêtée/);
  assert.match(text, /Tags : —/);
  assert.match(text, /Tomes manquants \(VF\) : 2, 4/);
});

test("formatSeriesSummaryText shows VO counts when present", () => {
  const series = makeSeries({
    totalVolumesVo: 8,
    volumes: [makeVolume({ id: "v1", number: 1 }), makeVolume({ id: "vo1", number: 1, edition: "VO" })],
  });
  const summary = buildSeriesSummary(series as never);
  const text = formatSeriesSummaryText(summary);
  assert.match(text, /Tomes possédés : 2 \(1 VF, 1 VO\)/);
  assert.match(text, /Tomes publiés connus : 5 VF, 8 VO/);
  assert.match(text, /- Tome 1 · VO/);
});
