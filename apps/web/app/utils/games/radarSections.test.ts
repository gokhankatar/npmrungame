// Çalıştır: node --test apps/web/app/utils/games/radarSections.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupRadar, radarSection, sortRadar } from "./radarSections.ts";

const now = new Date(2026, 11, 23, 15, 0); // 23 Aralık 2026 15:00
const iso = (g: { d: string | null }) => g.d;

test("bugün çıkan yaklaşanlarda, dün çıkan çıkanlarda", () => {
  assert.equal(radarSection("2026-12-23", now), "upcoming");
  assert.equal(radarSection("2026-12-22", now), "released");
  assert.equal(radarSection("2027-02-04", now), "upcoming");
  assert.equal(radarSection(null, now), "tba");
  assert.equal(radarSection("TBA", now), "tba");
  assert.equal(radarSection("2027-02-04T00:00:00.000Z", now), "upcoming");
});

test("sıra: yaklaşan (en yakın üstte) → çıkan (en yeni üstte) → tarihsiz", () => {
  const list = [
    { n: "tba1", d: null },
    { n: "eski", d: "2020-01-01" },
    { n: "uzak", d: "2027-03-18" },
    { n: "yeni-cikti", d: "2026-12-01" },
    { n: "yakin", d: "2027-02-04" },
    { n: "tba2", d: "TBA" },
  ];
  assert.deepEqual(sortRadar(list, iso, now).map((g) => g.n), ["yakin", "uzak", "yeni-cikti", "eski", "tba1", "tba2"]);
});

test("gruplama sırayı korur ve boş bölüm üretmez", () => {
  const sorted = sortRadar([{ n: "a", d: "2027-01-01" }, { n: "b", d: null }], iso, now);
  const groups = groupRadar(sorted, iso, now);
  assert.deepEqual(groups.map((g) => [g.key, g.items.map((x) => x.n)]), [["upcoming", ["a"]], ["tba", ["b"]]]);
});
