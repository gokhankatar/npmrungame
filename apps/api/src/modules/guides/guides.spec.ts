import assert from "node:assert/strict";
import { test } from "node:test";
import { guideSettled, guideSlug, guideVideoOf, guideVideos, type GuideSection } from "@npmrungame/shared/guide";
import { htmlText } from "../../integrations/fandom.js";
import { cleanPlan, cleanSection, unverifiedNames } from "./generate/guide-validate.js";
import { applyEdits, cleanEdits } from "./generate/guide-video.js";

const src = [{ title: "Wiki: Perks/KCD2", url: "https://x.fandom.com/wiki/Perks", text: "Henry can unlock the Lethean Water perk reset. Kuttenberg has many blacksmiths. Master Strike is a combat perk." }];

test("slug: Türkçe ve özel karakterler", () => {
  assert.equal(guideSlug("Kingdom Come: Deliverance II"), "kingdom-come-deliverance-ii");
  assert.equal(guideSlug("Baldur's Gate 3"), "baldurs-gate-3");
  assert.equal(guideSlug("Işık Çağı™"), "isik-cagi");
});

test("plan: bilinmeyen tür ve uydurma sayfa atılır, sıra rehber sırası, başarım eklenir", () => {
  const plan = cleanPlan(
    { sections: [{ key: "tips", goal: "İpuçları", pages: ["Loading Screen"] }, { key: "progression", goal: "Perkler", pages: ["Perks/KCD2", "Uydurma"] }, { key: "lol", goal: "x", pages: [] }, { key: "progression", goal: "tekrar", pages: [] }] },
    { progression: ["Perks/KCD2"], tips: ["Loading Screen"] },
    true
  );
  assert.deepEqual(plan.map((p) => p.key), ["progression", "achievements", "tips"]);
  assert.deepEqual(plan[0]!.pages, ["Perks/KCD2"]);
});

test("bölüm: boş ve kısa bloklar atılır, kaynak numarası süzülür, uydurma ad işaretlenir", () => {
  const out = cleanSection(
    {
      empty: false,
      intro: "Giriş.",
      blocks: [
        { heading: "## Perkler", body: "**Master Strike** perkini erken aç. Kuttenberg demircilerine uğra ve Golden Sword of Zizka ara.", tips: ["", "Lethean Water ile sıfırla"] },
        { heading: "Kısa", body: "az", tips: [] },
      ],
      sources: [0, 5],
    },
    src
  );
  assert.equal(out.empty, false);
  assert.equal(out.blocks.length, 1);
  assert.equal(out.blocks[0]!.heading, "Perkler");
  assert.deepEqual(out.blocks[0]!.tips, ["Lethean Water ile sıfırla"]);
  assert.equal(out.sources.length, 1);
  assert.ok(out.unverified.includes("Golden Sword of Zizka"));
  assert.ok(!out.unverified.includes("Master Strike"));
  assert.ok(!out.unverified.includes("Kuttenberg"));
  assert.equal(cleanSection({ empty: true, intro: "", blocks: [], sources: [] }, src).empty, true);
});

test("ad denetimi cümle başını özel ad saymaz", () => {
  assert.deepEqual(unverifiedNames("Bunu yap. Ayrıca Kuttenberg'e git.", src), []);
});

test("wiki HTML düz metne döner, gezinti kutusu atılır", () => {
  const t = htmlText('<h2>Perks</h2><p>A &amp; B</p><table class="navbox"><tr><td>nav</td></tr></table><ul><li>One</li></ul>');
  assert.match(t, /## Perks/);
  assert.match(t, /A & B/);
  assert.doesNotMatch(t, /nav/);
  assert.match(t, /- One/);
});

test("taslak: bütün bölümler bitince onaya hazır", () => {
  assert.equal(guideSettled([{ status: "done" }, { status: "writing" }]), false);
  assert.equal(guideSettled([{ status: "done" }, { status: "empty" }, { status: "failed" }]), true);
  assert.equal(guideSettled([]), false);
});

const sec = (key: string, body: string): GuideSection => ({
  key, title: key, goal: "", pages: [], status: "done", spoiler: false, intro: "Giriş metni burada.", blocks: [{ heading: "Savaş", body, tips: [] }], sources: [], unverified: [], error: "", atMs: 0, edited: false,
});
const V = "https://www.youtube.com/watch?v=AbCdEfGhIj1";

test("video: liste linki (v + list) liste sayılır, karışık liste (RD) video", () => {
  assert.equal(guideVideoOf("https://www.youtube.com/watch?v=Pbgi5xsnwfE&list=PLuN6p63-AhvwHJ6AP4a1SEJIB4wQTdcJU")?.kind, "list");
  assert.deepEqual(guideVideoOf("https://youtu.be/Pbgi5xsnwfE?t=10"), { kind: "video", id: "Pbgi5xsnwfE", url: "https://www.youtube.com/watch?v=Pbgi5xsnwfE" });
  assert.equal(guideVideoOf("https://www.youtube.com/watch?v=Pbgi5xsnwfE&list=RDPbgi5xsnwfE")?.kind, "video");
  assert.equal(guideVideoOf("https://evil.example/watch?v=Pbgi5xsnwfE"), null);
  assert.equal(guideVideos("https://youtu.be/Pbgi5xsnwfE\nçöp\nhttps://www.youtube.com/watch?v=Pbgi5xsnwfE").length, 1);
});

test("video düzeltmesi: bilinmeyen bölüm ve kısa metin atılır, fix'te eski cümle şart", () => {
  const sections = [sec("mechanics", "Blok yapmak için sağ tık.")];
  const { edits } = cleanEdits(
    { usable: true, edits: [
      { section: "mechanics", op: "fix", heading: "Savaş", old: "Blok yapmak için sağ tık.", text: "Blok yapmak için sol tıkı basılı tut, zamanlamayla mükemmel blok olur.", tips: [], at: 75, reason: "videoda" },
      { section: "lol", op: "add", heading: "x", old: "", text: "Bu bölüm yok o yüzden atılmalı tamamen.", tips: [], at: 1, reason: "" },
      { section: "mechanics", op: "fix", heading: "Savaş", old: "", text: "Eski cümlesi olmayan düzeltme atılmalı.", tips: [], at: 1, reason: "" },
      { section: "mechanics", op: "add", heading: "Kısa", old: "", text: "kısa", tips: [], at: 1, reason: "" },
    ] },
    sections,
    V
  );
  assert.equal(edits.length, 1);
  assert.equal(edits[0]!.at, 75);
});

test("video düzeltmesi uygulanır: cümle bulunursa değişir, bulunmazsa atlanır, aynı başlığa eklenir", () => {
  const sections = [sec("mechanics", "Blok yapmak için   sağ tık.\n\nKaçmak için boşluk.")];
  const base = { section: "mechanics", tips: [], at: 30, reason: "", videoUrl: V };
  const res = applyEdits(sections, [
    { ...base, op: "fix", heading: "Savaş", old: "Blok yapmak için sağ tık.", text: "Blok için sol tıkı basılı tut." },
    { ...base, op: "fix", heading: "Savaş", old: "Rehberde olmayan uydurma cümle.", text: "Uygulanmamalı." },
    { ...base, op: "add", heading: "savaş", old: "", text: "Boss'a karşı kalkanı kaldır.", tips: ["Kalkan"] },
    { ...base, op: "add", heading: "Gizli yerler", old: "", text: "Kilisenin arkasında gizli bir sandık var." },
  ]);
  const b = res.sections[0]!.blocks;
  assert.equal(res.applied.length, 3);
  assert.equal(res.skipped.length, 1);
  assert.match(b[0]!.body, /^Blok için sol tıkı basılı tut\./);
  assert.match(b[0]!.body, /Boss'a karşı kalkanı kaldır\.$/);
  assert.deepEqual(b[0]!.tips, ["Kalkan"]);
  assert.deepEqual(b[0]!.video, { url: V, at: 30 });
  assert.equal(b[1]!.heading, "Gizli yerler");
  assert.equal(sections[0]!.blocks.length, 1, "girdi değişmez");
  assert.equal(res.sections[0]!.sources.length, 0, "video kaynak olarak gösterilmez");
});
