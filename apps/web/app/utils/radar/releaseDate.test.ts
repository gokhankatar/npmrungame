import assert from "node:assert/strict";
import { test } from "node:test";
import { igdbRelease, releaseChange, steamRelease } from "./releaseDate.ts";

const T = "2027-01-01";
const now = Date.parse(T);
const at = (d: string) => Date.parse(d) / 1000;

test("IGDB: ilk kesin gün; ay, çeyrek ve yıl yalnızca yıl olur; beta ve iptal sayılmaz", () => {
  const d = (date: string, date_format = 0, status = 6) => ({ date: at(date), date_format, status });
  assert.deepEqual(igdbRelease([d("2027-05-02"), d("2027-04-29")], undefined, now), { date: "2027-04-29", exact: true });
  assert.deepEqual(igdbRelease([d("2027-04-30", 1)], at("2027-04-30"), now), { date: "2027-12-31", exact: false });
  assert.deepEqual(igdbRelease([d("2026-11-01", 0, 2), d("2027-04-29")], undefined, now), { date: "2027-04-29", exact: true });
  assert.equal(igdbRelease([d("2027-04-29", 0, 5)], at("2027-04-29"), now), null);
  assert.deepEqual(igdbRelease(undefined, at("2012-05-15"), now), { date: "2012-05-15", exact: true });
  assert.equal(igdbRelease(undefined, at("2027-06-30"), now)!.exact, false);
});

test("Steam: yalnızca kesin gün okunur", () => {
  assert.equal(steamRelease("Apr 29, 2027")!.date, "2027-04-29");
  assert.equal(steamRelease("9 Apr, 2027")!.date, "2027-04-09");
  for (const s of ["Q2 2027", "April 2027", "Coming soon", "To be announced", ""]) assert.equal(steamRelease(s), null);
});

test("haber: tarih belli olunca ve değişince; çıkmış oyunda sessizce yazılır", () => {
  const day = (date: string) => ({ date, exact: true });
  assert.deepEqual(releaseChange(null, day("2027-04-29"), T), { date: "2027-04-29", news: "announced" });
  assert.equal(releaseChange("2027-12-31", day("2027-04-29"), T)!.news, "announced");
  assert.equal(releaseChange("2027-04-29", day("2027-06-10"), T)!.news, "moved");
  assert.equal(releaseChange("2027-04-29T00:00:00Z", day("2027-04-29"), T), null);
  assert.deepEqual(releaseChange(null, day("2012-05-15"), T), { date: "2012-05-15", news: null });
  assert.equal(releaseChange("2027-04-29", day("2020-01-01"), T), null);
  assert.equal(releaseChange("2027-04-29", { date: "2027-12-31", exact: false }, T), null);
  assert.deepEqual(releaseChange("2027-04-29", { date: "2028-12-31", exact: false }, T), { date: "2028-12-31", news: null });
  assert.equal(releaseChange("2027-04-29", null, T), null);
});
