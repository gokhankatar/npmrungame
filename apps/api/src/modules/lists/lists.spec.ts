import "reflect-metadata";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { GameList } from "@npmrungame/db";
import type { Env } from "../../config/env.js";
import { PrismaService } from "../../infra/prisma/prisma.service.js";
import { addBody, internalAddBody, listsQuery, patchBody } from "./lists.dto.js";
import { ListsService } from "./lists.service.js";

const url = process.env.TEST_DATABASE_URL ?? "";
const on = /\/[a-z]+_test$/.test(url);
const dbTest = (name: string, fn: () => Promise<void>) => test(name, { skip: on ? false : "TEST_DATABASE_URL yok" }, fn);
const ALL = Object.values(GameList);
const code = (c: string) => (e: Error) => e.message === c;

let prisma: PrismaService;
let lists: ListsService;
before(() => {
  if (!on) return;
  prisma = new PrismaService({ DATABASE_URL: url } as Env);
  lists = new ListsService(prisma);
});
after(() => prisma?.$disconnect());
beforeEach(async () => {
  if (on) await prisma.$executeRaw`TRUNCATE users CASCADE`;
});

test("gelen veri: bilinmeyen liste ve adsız oyun geçmez, istemcinin tarihi atılır", () => {
  assert.deepEqual(listsQuery.parse(undefined), ALL);
  assert.deepEqual(listsQuery.parse("current_games"), ["current_games"]);
  assert.ok(!listsQuery.safeParse("current_games,users").success);
  assert.ok(!addBody.safeParse({ game: { name: " " } }).success);
  assert.ok(!addBody.safeParse({ itemId: "a/b", game: { name: "x" } }).success);
  assert.deepEqual(addBody.parse({ game: { name: "x", createdAt: 1 } }), { game: { name: "x" } });
  assert.ok(!patchBody.safeParse({ name: "" }).success);
});

test("iç uç: geçmiş tarih kabul, gelecek ve çok eski reddedilir; tarayıcı ucu tarih almaz", () => {
  const at = Date.UTC(2024, 4, 1);
  assert.equal(internalAddBody.parse({ game: { name: "x" }, at }).at, at);
  assert.equal(internalAddBody.parse({ game: { name: "x" } }).at, undefined);
  assert.ok(!internalAddBody.safeParse({ game: { name: "x" }, at: Date.now() + 86_400_000 }).success);
  assert.ok(!internalAddBody.safeParse({ game: { name: "x" }, at: Date.UTC(1999, 0, 1) }).success);
  assert.ok(!("at" in addBody.parse({ game: { name: "x" }, at } as any)));
});

dbTest("geçmişe dönük ekleme: liste sırası verilen tarihe göre", async () => {
  await lists.add("u", { list: "completed_games", itemId: "yeni", game: { name: "Yeni" } });
  await lists.add("u", { list: "completed_games", itemId: "eski", game: { name: "Eski" } }, Date.UTC(2024, 0, 1));
  const r = await lists.read("u", ["completed_games"], true);
  const items = (r as any).completed_games;
  assert.deepEqual(items.map((i: any) => i.itemId), ["yeni", "eski"]);
  assert.equal(items[1].createdAtMs, Date.UTC(2024, 0, 1));
});

dbTest("aynı oyun aynı anda eklense de listede bir kez olur; başka listede olabilir", async () => {
  const entry = { list: "current_games" as const, itemId: "auto_s_1", game: { name: "Elden Ring" } };
  const all = await Promise.all(Array.from({ length: 6 }, () => lists.add("u", entry)));
  assert.equal(all.filter((r) => r.added).length, 1);
  assert.equal((await lists.add("u", { ...entry, list: "upcoming_games" })).added, true);
  const r = await lists.read("u", ALL, true);
  assert.deepEqual([r.current_games!.length, r.upcoming_games!.length, r.completed_games!.length], [1, 1, 0]);
});

dbTest("notları yalnızca sahibi görür; düzenleme öteki alanlara dokunmaz", async () => {
  const { itemId } = await lists.add("u", { list: "current_games", game: { name: "Hades", id: 5, playNotes: [{ text: "gizli" }] } });
  await lists.patch("u", "current_games", itemId, { cover_image: "c.jpg", metacritic: null });
  const mine = (await lists.read("u", ["current_games"], true)).current_games![0]!;
  assert.deepEqual(mine.game, { name: "Hades", id: 5, playNotes: [{ text: "gizli" }], cover_image: "c.jpg", metacritic: null });
  const other = (await lists.read("u", ["current_games"], false)).current_games![0]!;
  assert.ok(!("playNotes" in other.game) && other.game["id"] === 5);
});

dbTest("bitirme: oyun taşınır; kaynakta yoksa hiçbir şey eklenmez", async () => {
  await lists.add("u", { list: "current_games", itemId: "a", game: { name: "Hades" } });
  await lists.add("u", { list: "completed_games", itemId: "a", game: { name: "Hades", eski: true } });
  const body = { from: { list: "current_games" as const, itemId: "a" }, to: (["completed_games", "target_2026_games"] as const).map((list) => ({ list, itemId: "a", game: { name: "Hades" } })) };
  assert.deepEqual((await lists.move("u", body)).map((r) => r.added), [false, true]);
  const r = await lists.read("u", ALL, true);
  assert.deepEqual([r.current_games!.length, r.completed_games![0]!.game["eski"], r.target_2026_games!.length], [0, true, 1]);
  await assert.rejects(lists.move("baska", body), code("no_item"));
  assert.equal(await prisma.listItem.count({ where: { userId: "baska" } }), 0);
});

dbTest("başkasının kaydı silinemez ve değiştirilemez", async () => {
  await lists.add("u", { list: "upcoming_games", itemId: "a", game: { name: "GTA VI" } });
  await assert.rejects(lists.remove("baska", "upcoming_games", "a"), code("no_item"));
  await assert.rejects(lists.patch("baska", "upcoming_games", "a", { name: "x" }), code("no_item"));
  await lists.remove("u", "upcoming_games", "a");
  assert.equal(await prisma.listItem.count(), 0);
});

dbTest("sayılar: her liste için, boş olan sıfır", async () => {
  await lists.add("u", { list: "upcoming_games", game: { name: "a" } });
  await lists.add("u", { list: "upcoming_games", game: { name: "b" } });
  await lists.add("baska", { list: "current_games", game: { name: "c" } });
  assert.deepEqual(await lists.counts("u"), { current_games: 0, completed_games: 0, target_2026_games: 0, upcoming_games: 2, to_play_games: 0 });
});

dbTest("bu yıl sayısı önceki yılları saymaz, kayıtlar durur", async () => {
  await lists.add("u", { list: "target_2026_games", game: { name: "yeni" } });
  await lists.add("u", { list: "target_2026_games", game: { name: "eski" } }, Date.now() - 370 * 86_400_000);
  assert.equal((await lists.counts("u")).target_2026_games, 1);
  assert.equal((await lists.read("u", ALL, true)).target_2026_games!.length, 2);
});

dbTest("Radar taraması eşleştirme alanlarını ve tarihi verir", async () => {
  await lists.add("u", { list: "upcoming_games", itemId: "a", game: { name: "A", id: "steam_10", released: "2027-04-29" } });
  await lists.add("u", { list: "upcoming_games", itemId: "b", game: { name: "B", id: "auto_7", igdbId: 7, releaseDate: "", released: "TBA" } });
  const rows = (await lists.allOf("upcoming_games")).sort((x, y) => x.id.localeCompare(y.id));
  assert.deepEqual(rows, [
    { uid: "u", id: "a", name: "A", steamAppId: 10, igdbId: null, releaseDate: "2027-04-29" },
    { uid: "u", id: "b", name: "B", steamAppId: null, igdbId: 7, releaseDate: null },
  ]);
});

dbTest("hesap silinince yalnızca onun listeleri gider", async () => {
  for (const list of ALL) await lists.add("u", { list, game: { name: "a" } });
  await lists.add("baska", { list: "current_games", game: { name: "c" } });
  await lists.clear("u");
  assert.deepEqual((await prisma.listItem.findMany()).map((r) => r.userId), ["baska"]);
});
