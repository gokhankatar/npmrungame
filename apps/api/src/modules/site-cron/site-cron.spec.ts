import "reflect-metadata";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import type { AddressInfo } from "node:net";
import type { Job, Queue } from "bullmq";
import type { Env } from "../../config/env.js";
import { SITE_CRONS, SiteCronProcessor } from "./site-cron.processor.js";

let site: Server;
let url = "";
let status = 200;
const hits: string[] = [];
const KEY = "k".repeat(40);

/** Kuyruğun zamanlama kısmının taklidi */
function setup(over: Partial<Env>, existing: string[] = []) {
  const keys = new Set(existing);
  const queue = {
    getJobSchedulers: async () => [...keys].map((key) => ({ key })),
    removeJobScheduler: async (k: string) => keys.delete(k),
    upsertJobScheduler: async (k: string) => keys.add(k),
  } as unknown as Queue;
  const p = new SiteCronProcessor({ SCHEDULER: "on", SITE_URL: url, INTERNAL_API_KEY: KEY, ...over } as Env, queue);
  return { p, keys };
}
const job = (name: string) => ({ name }) as Job;

before(async () => {
  site = createServer((q, s) => {
    hits.push(`${q.method} ${q.url} ${q.headers["x-internal-key"]}`);
    s.writeHead(status, { "content-type": "application/json" }).end('{"ok":true}');
  }).listen(0, "127.0.0.1");
  await new Promise((r) => site.once("listening", r));
  url = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
after(() => site.close());

test("açıkken bütün görevler zamanlanır, listeden çıkan silinir", async () => {
  const { p, keys } = setup({}, ["eski-gorev"]);
  await p.onApplicationBootstrap();
  assert.deepEqual([...keys].sort(), Object.keys(SITE_CRONS).sort());
});

test("kapalıyken zamanlamalar silinir ve kalan iş siteye gitmez", async () => {
  const { p, keys } = setup({ SCHEDULER: "off" }, ["rank-recompute"]);
  await p.onApplicationBootstrap();
  assert.equal(keys.size, 0);
  assert.deepEqual(await p.process(job("rank-recompute")), { skipped: "off" });
  assert.equal(hits.length, 0);
});

test("eksik ayarla açılmaz", async () => {
  await assert.rejects(setup({ INTERNAL_API_KEY: "" }).p.onApplicationBootstrap(), /INTERNAL_API_KEY/);
});

test("görev siteyi iç anahtarla çağırır; hata işi başarısız sayar", async () => {
  const { p } = setup({});
  assert.deepEqual(await p.process(job("rank-recompute")), { ok: true });
  assert.deepEqual(hits, [`POST /api/cron/rank-recompute ${KEY}`]);
  status = 500;
  await assert.rejects(p.process(job("rank-recompute")), /500/);
});
