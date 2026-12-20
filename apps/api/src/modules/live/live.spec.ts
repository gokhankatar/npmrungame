import "reflect-metadata";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { HttpAdapterHost } from "@nestjs/core";
import { WebSocket } from "ws";
import type { AccessTokenService } from "../../common/auth/access-token.service.js";
import { LiveGateway } from "./live.gateway.js";
import type { LiveEvent, LiveService } from "./live.service.js";

let server: Server, gateway: LiveGateway, url = "";
let publish: (uids: string[], event: LiveEvent) => void;
const heard: unknown[] = [];
before(async () => {
  server = createServer();
  const tokens = { verify: async (t: string) => (t.startsWith("iyi:") ? { uid: t.slice(4), sid: `s-${t.slice(4)}` } : null) } as unknown as AccessTokenService;
  const live = { listen: (fn: typeof publish) => (publish = fn) } as unknown as LiveService;
  gateway = new LiveGateway({ httpAdapter: { getHttpServer: () => server } } as unknown as HttpAdapterHost, tokens, live);
  gateway.on("typing", (uid, m) => void heard.push([uid, m["to"]]));
  gateway.onApplicationBootstrap();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  gateway.beforeApplicationShutdown();
  server.close();
});

const next = (ws: WebSocket) => new Promise<any>((r) => ws.once("message", (m) => r(JSON.parse(m.toString()))));
const closed = (ws: WebSocket) => new Promise<number>((r) => ws.once("close", r));
const open = async (first?: unknown) => {
  const ws = new WebSocket(`${url}/ws`);
  await new Promise((ok, no) => ws.once("open", ok).once("error", no));
  if (first !== undefined) ws.send(typeof first === "string" ? first : JSON.stringify(first));
  return ws;
};
const join = async (uid: string) => {
  const ws = await open({ type: "auth", token: `iyi:${uid}` });
  assert.deepEqual(await next(ws), { type: "ready" });
  return ws;
};

test("haber yalnızca ilgili üyenin bütün açık sayfalarına gider", async () => {
  const [a1, a2, b] = await Promise.all([join("ali"), join("ali"), join("veli")]);
  const other: unknown[] = [];
  b!.on("message", (m) => other.push(m));
  const got = Promise.all([next(a1!), next(a2!)]);
  publish(["ali"], { type: "x", n: 1 });
  assert.deepEqual(await got, [{ type: "x", n: 1 }, { type: "x", n: 1 }]);
  b!.send('{"type":"typing","to":"ali"}');
  b!.send('{"type":"bilinmeyen"}');
  const bye = closed(b!);
  b!.close();
  await bye;
  assert.deepEqual([heard, other.length], [[["veli", "ali"]], 0]);
  a1!.close();
  a2!.close();
});

test("geçersiz oturum, oturumsuz mesaj ve bozuk veri kapatılır; başka adres açılmaz", async () => {
  assert.equal(await closed(await open({ type: "auth", token: "kotu" })), 4003);
  assert.equal(await closed(await open({ type: "typing", to: "ali" })), 4003);
  assert.equal(await closed(await open("bozuk")), 1008);
  assert.equal(await closed(await open("x".repeat(5000))), 1009);
  const from = (origin: string) => new Promise((ok, no) => new WebSocket(`${url}/ws`, { origin }).once("open", function (this: WebSocket) { ok(this.close()); }).once("error", no));
  await assert.rejects(from("https://baska.example"));
  await from("http://127.0.0.1:4000");
  await assert.rejects(new Promise((ok, no) => new WebSocket(`${url}/baska`).once("open", ok).once("error", no)));
});

test("çıkış yapılan oturumun bağlantısı hemen kapanır, ötekiler kalır", async () => {
  const [a, b] = await Promise.all([join("ali"), join("veli")]);
  const gone = closed(a!);
  publish(["ali", "veli"], { type: "session.closed", sids: ["s-ali"] });
  assert.equal(await gone, 4003);
  const still = next(b!);
  publish(["veli"], { type: "x" });
  assert.deepEqual(await still, { type: "x" });
  b!.close();
});

test("mesaj yağdıran kapatılır; 11. sayfa en eskisini kapatır", async () => {
  const flood = await join("seri");
  const done = closed(flood);
  for (let i = 0; i < 40; i++) flood.send('{"type":"typing"}');
  assert.equal(await done, 1008);
  const first = await join("cok");
  const gone = closed(first);
  const rest = await Promise.all(Array.from({ length: 10 }, () => join("cok")));
  assert.equal(await gone, 1008);
  rest.forEach((w) => w.close());
});
