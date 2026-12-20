import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPairCode, redeemPairCode, authenticateDevice, ingest, CompanionError } from "../../apps/web/server/utils/modules/connector/companion.ts";
import { fsCommit, fsList } from "../../apps/web/server/utils/infra/firestoreAdmin.ts";

const run = promisify(execFile);
const cfg = { projectId: "demo-npmrun-cli", emulatorHost: process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8089" };
const CLI = fileURLToPath(new URL("../../companion/npmrungame-companion.mjs", import.meta.url));
const U = "cliUser1";

let server, base, home;

/** Gerçek endpoint'lerin yaptığı çağrıların aynısını yapan minik HTTP sarmalayıcı */
beforeAll(async () => {
  await fsCommit([{ type: "set", path: `registered_users/${U}`, data: { uid: U } }], cfg);
  server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
    const send = (status, obj) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    try {
      if (req.url === "/api/companion/redeem") return send(200, await redeemPairCode(body.code, body.deviceName, cfg));
      if (req.url === "/api/companion/snapshots") {
        const dev = await authenticateDevice(String(req.headers.authorization || ""), cfg);
        return send(200, await ingest(dev, body, String(req.headers["idempotency-key"] || ""), cfg));
      }
      send(404, {});
    } catch (e) {
      send(e instanceof CompanionError ? e.status : 500, { statusMessage: e.code || "server_error" });
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  home = await mkdtemp(join(tmpdir(), "cmp-"));
});
afterAll(() => server?.close());

const cli = (...a) => run(process.execPath, [CLI, ...a], { env: { ...process.env, NPMRUNGAME_COMPANION_HOME: home } });

describe("companion CLI uçtan uca (gerçek sunucu mantığı, emülatör)", () => {
  it("pair → sync nintendo --file; gizli başlık gönderilmez", async () => {
    const { code } = await createPairCode(U, "nintendo", cfg);
    const out = await cli("pair", "--server", base, "--code", code, "--name", "Test PC");
    expect(out.stdout).toContain("Eşleşti");

    const f = join(home, "history.json");
    await writeFile(
      f,
      JSON.stringify({
        playHistories: [{ titleId: "1", titleName: "Oyun", platform: "Nintendo Switch 2", totalPlayedMinutes: 65 }],
        hiddenTitleList: [{ titleId: "9", titleName: "GIZLI-BASLIK" }],
      })
    );
    const r = await cli("sync", "nintendo", "--file", f);
    expect(r.stdout).toContain("1 kayıt");
    const docs = await fsList(`user_platform_games/${U}/nintendo`, ["title", "playtimeSeconds", "system", "source"], cfg);
    expect(docs.length).toBe(1);
    expect(docs[0].data.playtimeSeconds).toBe(3900);
    expect(docs[0].data.system).toBe("switch2");
    expect(JSON.stringify(docs)).not.toContain("GIZLI-BASLIK");
  });

  it("yapılandırma dosyası belirteci içerir ama başka kimlik bilgisi yok; yanlış platform reddedilir", async () => {
    const saved = JSON.parse(await readFile(join(home, ".npmrungame-companion", "config.json"), "utf8"));
    expect(Object.keys(saved).sort()).toEqual(["deviceId", "platform", "server", "token"]);
    await expect(cli("sync", "epic", "--file", join(home, "history.json"))).rejects.toMatchObject({ stderr: expect.stringContaining("nintendo") });
  });

  it("http (localhost dışı) sunucu reddedilir", async () => {
    await expect(cli("pair", "--server", "http://example.com", "--code", "ABCDEFGH")).rejects.toMatchObject({ stderr: expect.stringContaining("https") });
  });

  it("forget yerel belirteci siler", async () => {
    await cli("forget");
    const s = await cli("status");
    expect(s.stdout).toContain("Eşleşmemiş");
  });
});
