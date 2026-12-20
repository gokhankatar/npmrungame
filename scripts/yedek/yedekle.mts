// Firestore'un tam yedeği (yalnızca okur): ~/npmrungame-yedek/, AES-256-GCM ile şifreli, sonunda geri açılıp sayılır.
// Kökte: node --env-file=.env scripts/yedek/yedekle.mts — anahtar ~/.npmrungame/yedek.key (kaybolursa yedek açılamaz)
import { gzipSync, gunzipSync } from "node:zlib";
import { call, count, enc, ROOT, subs } from "./fs.mts";
import { seal } from "./kasa.mts";
const readTime = new Date(Math.floor(Date.now() / 1000) * 1000 - 5000).toISOString();
const t0 = Date.now(), docs: any[] = [], per = new Map<string, number>(); let missing = 0;
// Aynı anda en fazla 12 istek
let active = 0; const q: (() => void)[] = [];
const lim = async <T,>(f: () => Promise<T>): Promise<T> => { if (active >= 12) await new Promise<void>((r) => q.push(r)); active++; try { return await f(); } finally { active--; q.shift()?.(); } };
async function coll(path: string): Promise<void> {
  const id = path.split("/").pop()!; let pageToken = ""; const kids: Promise<void>[] = [];
  do {
    const p = new URLSearchParams({ pageSize: "300", showMissing: "true", readTime }); if (pageToken) p.set("pageToken", pageToken);
    const r = await lim(() => call(`${ROOT}/${enc(path)}?${p}`));
    for (const d of r.documents || []) {
      const rel = d.name.slice(ROOT.length + 1);
      if (d.createTime) { docs.push({ path: rel, fields: d.fields || {}, createTime: d.createTime, updateTime: d.updateTime }); per.set(id, (per.get(id) || 0) + 1); } else missing++;
      kids.push((async () => { for (const s of await lim(() => subs(rel, readTime))) await coll(`${rel}/${s}`); })());
    }
    pageToken = r.nextPageToken || "";
  } while (pageToken);
  await Promise.all(kids);
}
await Promise.all((await subs("", readTime)).map((c) => coll(c)));
docs.sort((a, b) => (a.path < b.path ? -1 : 1));
if (new Set(docs.map((d) => d.path)).size !== docs.length) throw new Error("aynı yol iki kez");
const plain = Buffer.from(JSON.stringify({ format: 1, readTime, count: docs.length, docs }));
// Diskteki dosya geri açılıp karşılaştırılır
const { back: raw, bytes } = seal(`firestore-${readTime.replace(/[:.]/g, "-")}.json.gz.enc`, gzipSync(plain));
const opened = gunzipSync(raw), same = opened.equals(plain), back = JSON.parse(opened.toString());
let bad = 0; const lines: string[] = [];
const got = new Map<string, number>(); for (const x of back.docs) { const s = x.path.split("/"), id = s[s.length - 2]; got.set(id, (got.get(id) || 0) + 1); }
await Promise.all([...got].map(([id, n]) => lim(async () => { const live = await count(id, true, readTime); if (live !== n) bad++; lines.push(`${live === n ? "ok  " : "FARK"} ${id}: yedek ${n}, firebase ${live}`); })));
console.log(lines.sort((a, b) => a.slice(5) < b.slice(5) ? -1 : 1).join("\n"));
console.log(`toplam ${back.docs.length} kayıt, ${got.size} tür, kayıtsız üst klasör ${missing}, dosya ${(bytes / 1024).toFixed(0)} KB, geri açma ${same ? "ok" : "HATA"}, farklı ${bad}, ${((Date.now() - t0) / 1000).toFixed(0)} sn, an ${readTime}`);
if (bad || !same) process.exit(1);
