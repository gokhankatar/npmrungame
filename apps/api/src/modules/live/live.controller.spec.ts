import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { LiveController, sendBody } from "./live.controller.js";
import type { LiveEvent, LiveService } from "./live.service.js";

test("belirli üyelere haber: alıcılar tekilleşir, yalnızca tür ve kimlik gider", async () => {
  const sent: [string[], LiveEvent][] = [];
  const c = new LiveController({ publish: async (u: string[], e: LiveEvent) => void sent.push([u, e]) } as unknown as LiveService);
  const body = new ZodPipe(sendBody).transform({ uids: ["ali", "veli", "ali"], type: "pixel.duel", id: "abc123", extra: "atılır" });
  await c.send(body);
  assert.deepEqual(sent, [[["ali", "veli"], { type: "pixel.duel", id: "abc123" }]]);
});

test("belirli üyelere haber: bilinmeyen tür, boş ya da kalabalık alıcı reddedilir", () => {
  const pipe = new ZodPipe(sendBody);
  for (const bad of [
    { uids: ["ali"], type: "chat.message", id: "x1" },
    { uids: [], type: "pixel.duel", id: "x1" },
    { uids: Array.from({ length: 11 }, (_, i) => `u${i}`), type: "pixel.duel", id: "x1" },
    { uids: ["a b"], type: "pixel.duel", id: "x1" },
    { uids: ["ali"], type: "pixel.duel", id: "../x" },
  ]) assert.throws(() => pipe.transform(bad));
});
