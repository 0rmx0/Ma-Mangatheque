import { test } from "node:test";
import assert from "node:assert/strict";

const { buildReadingList, formatReadingListText } = await import("../lib/reading-list.ts");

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
    tags: [],
    status: "CONTINU",
    totalVolumes: 5,
    complete: false,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-01T00:00:00Z"),
    volumes: [makeVolume({ id: "v1", number: 1 }), makeVolume({ id: "v3", number: 3 })],
    readers: [{ id: "r1", name: "Alice", createdAt: new Date() }],
    ...overrides,
  };
}

const readers = [
  { id: "r1", name: "Alice", createdAt: new Date() },
  { id: "r2", name: "Bob", createdAt: new Date() },
];

test("buildReadingList keeps only the series of the selected readers", () => {
  const other = makeSeries({
    id: "s2",
    title: "Naruto",
    readers: [{ id: "r2", name: "Bob", createdAt: new Date() }],
    volumes: [makeVolume({ id: "v10", seriesId: "s2", number: 1 })],
  });
  const list = buildReadingList([makeSeries() as never, other as never], readers as never, ["r1"]);
  assert.equal(list.readers.length, 1);
  assert.equal(list.readers[0].name, "Alice");
  assert.equal(list.readers[0].seriesCount, 1);
  assert.equal(list.readers[0].series[0].title, "One Piece");
  assert.deepEqual(list.readers[0].series[0].missingNumbers, [2]);
  assert.equal(list.readers[0].missingTotal, 1);
});

test("buildReadingList supports several readers and sorts series by gap count", () => {
  const full = makeSeries({
    id: "s3",
    title: "Bleach",
    volumes: [1, 2, 3, 4, 5].map((n) => makeVolume({ id: `v${n}`, seriesId: "s3", number: n })),
  });
  const shared = makeSeries({
    id: "s1",
    title: "One Piece",
    readers: readers as never,
  });
  const list = buildReadingList(
    [shared as never, full as never],
    readers as never,
    ["r1", "r2"],
    new Date("2024-06-01T00:00:00Z"),
  );
  assert.equal(list.readers.length, 2);
  const alice = list.readers.find((r) => r.id === "r1")!;
  // One Piece (1 manquant) before Bleach (0 manquant)
  assert.deepEqual(alice.series.map((s) => s.title), ["One Piece", "Bleach"]);
  assert.equal(alice.missingTotal, 1);
  const bob = list.readers.find((r) => r.id === "r2")!;
  assert.equal(bob.seriesCount, 1);
  assert.equal(bob.missingTotal, 1);
  assert.equal(list.generatedAt.toISOString(), "2024-06-01T00:00:00.000Z");
});

test("buildReadingList marks complete series and handles readers without series", () => {
  const done = makeSeries({
    id: "s9",
    title: "Solo Leveling",
    totalVolumes: 2,
    volumes: [1, 2].map((n) => makeVolume({ id: `v${n}`, seriesId: "s9", number: n })),
  });
  const list = buildReadingList([done as never], readers as never, ["r1", "r2"]);
  const alice = list.readers.find((r) => r.id === "r1")!;
  assert.equal(alice.series[0].complete, true);
  assert.deepEqual(alice.series[0].missingNumbers, []);
  const bob = list.readers.find((r) => r.id === "r2")!;
  assert.equal(bob.seriesCount, 0);
  assert.equal(bob.missingTotal, 0);
  assert.deepEqual(bob.series, []);
});

test("formatReadingListText renders a French list per reader", () => {
  const other = makeSeries({
    id: "s2",
    title: "Naruto",
    status: "STOP",
    totalVolumes: null,
    volumes: [makeVolume({ id: "v10", seriesId: "s2", number: 1 })],
    readers: [{ id: "r2", name: "Bob", createdAt: new Date() }],
  });
  const list = buildReadingList(
    [makeSeries() as never, other as never],
    readers as never,
    ["r1", "r2"],
    new Date("2024-06-01T00:00:00Z"),
  );
  const text = formatReadingListText(list);
  assert.match(text, /^Liste de lecture — Alice, Bob/);
  assert.match(text, /Générée le 1 juin 2024/);
  assert.match(text, /## Alice — 1 série\(s\), 1 tome\(s\) manquant\(s\)/);
  assert.match(text, /- One Piece \(À continuer\) — possédés 2\/5, manquants : 2/);
  assert.match(text, /## Bob — 1 série\(s\), 0 tome\(s\) manquant\(s\)/);
  assert.match(text, /- Naruto \(Arrêtée\) — possédés 1 tome\(s\)/);
});

test("formatReadingListText notes readers without any series", () => {
  const list = buildReadingList([], readers as never, ["r2"], new Date("2024-06-01T00:00:00Z"));
  const text = formatReadingListText(list);
  assert.match(text, /## Bob — 0 série\(s\), 0 tome\(s\) manquant\(s\)/);
  assert.match(text, /- Aucune série attribuée\./);
});
