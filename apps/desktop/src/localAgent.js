"use strict";
/**
 * Site → Connector yerel köprü (yalnızca 127.0.0.1).
 * Epic / Nintendo / Ubisoft sayfası açılınca sessizce «şimdi senkronla» tetikler.
 * Derin bağlantı penceresi / OS diyaloğu yok.
 */
const http = require("node:http");

const { PLATFORMS } = require("./pure.js");

const PORT = 17432;
const HOST = "127.0.0.1";
/** Aynı platform için sayfa tetiklemeleri arası minimum süre */
const PAGE_SYNC_MIN_MS = 5 * 60 * 1000;

const ALLOW_ORIGINS = new Set([
  "https://www.npmrungame.com",
  "https://npmrungame.com",
  "http://localhost:4000",
  "http://localhost:4100",
  "http://127.0.0.1:4000",
]);

function cors(req, res) {
  const origin = String(req.headers.origin || "");
  if (ALLOW_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    // Chrome Private Network Access (https → 127.0.0.1)
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Access-Control-Request-Private-Network");
  res.setHeader("Access-Control-Max-Age", "600");
}

function readJson(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let n = 0;
    req.on("data", (c) => {
      n += c.length;
      if (n > 4096) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve(null);
      }
    });
    req.on("error", () => resolve(null));
  });
}

function send(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(raw),
  });
  res.end(raw);
}

/**
 * @param {{
 *   getSnapshot: () => Promise<object>,
 *   runSync: (platform?: string) => Promise<void>,
 *   runSyncAll?: () => Promise<void>,
 *   isBusy: () => boolean,
 *   requestUpdate?: () => { ok: boolean, state: string },
 *   checkUpdate?: () => { ok: boolean, state: string, version: string, percent: number, error: string },
 *   getUpdateState?: () => { state: string, version: string, percent?: number, error?: string },
 * }} api
 */
function startLocalAgent(api) {
  const lastPageSyncAt = Object.create(null);

  const server = http.createServer(async (req, res) => {
    cors(req, res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    const path = url.pathname;

    try {
      if (req.method === "GET" && path === "/health") {
        const snap = await api.getSnapshot();
        send(res, 200, {
          ok: true,
          version: snap.version || "",
          platforms: snap.platforms || [],
          // 1.2.0+: bu sürümün bağlayabildiği platformlar (site eski sürümde güncelleme ister)
          supports: PLATFORMS,
          epicLoggedIn: !!snap.epicLoggedIn,
          nintendoLoggedIn: !!snap.nintendoLoggedIn,
          busy: !!snap.busy,
          lastSyncAtMs: snap.lastSyncAtMs || 0,
          // Panel bu alanı görünce "Güncelle" butonunu tek tıkla çalıştırır
          canUpdate: !!api.requestUpdate,
          // 1.0.1+: "Güncellemeleri kontrol et" (yalnızca bakar, kurmaz)
          canCheckUpdate: !!api.checkUpdate,
          canSyncAll: !!api.runSyncAll,
          update: api.getUpdateState ? api.getUpdateState() : null,
        });
        return;
      }

      if (req.method === "POST" && path === "/sync") {
        const body = (await readJson(req)) || {};
        // "all": bağlı tüm platformlar sırayla (0.2.3+)
        const wantsAll = body.platform === "all" && !!api.runSyncAll;
        const platform = PLATFORMS.includes(body.platform)
          ? body.platform
          : undefined;
        const key = wantsAll ? "_every" : platform || "_all";
        const now = Date.now();
        const prev = lastPageSyncAt[key] || 0;
        if (now - prev < PAGE_SYNC_MIN_MS) {
          send(res, 200, {
            ok: true,
            skipped: true,
            reason: "recent",
            retryAfterMs: PAGE_SYNC_MIN_MS - (now - prev),
          });
          return;
        }
        if (api.isBusy()) {
          send(res, 200, { ok: true, skipped: true, reason: "busy" });
          return;
        }
        lastPageSyncAt[key] = now;
        // Hemen dön; senkron arka planda (Epic uzun sürebilir)
        setImmediate(() => {
          void (wantsAll ? api.runSyncAll() : api.runSync(platform)).catch(() => {});
        });
        send(res, 202, {
          ok: true,
          started: true,
          platform: wantsAll ? "all" : platform || null,
        });
        return;
      }

      if (req.method === "POST" && path === "/update/check") {
        const origin = String(req.headers.origin || "");
        if (!ALLOW_ORIGINS.has(origin) || !api.checkUpdate) {
          send(res, 403, { ok: false, error: "forbidden" });
          return;
        }
        send(res, 200, api.checkUpdate());
        return;
      }

      if (req.method === "POST" && path === "/update") {
        // Yalnızca izinli sitelerden (CORS ile tarayıcı zaten kısıtlar)
        const origin = String(req.headers.origin || "");
        if (!ALLOW_ORIGINS.has(origin) || !api.requestUpdate) {
          send(res, 403, { ok: false, error: "forbidden" });
          return;
        }
        send(res, 202, api.requestUpdate());
        return;
      }

      send(res, 404, { ok: false, error: "not_found" });
    } catch (e) {
      send(res, 500, {
        ok: false,
        error: String((e && e.message) || e).slice(0, 120),
      });
    }
  });

  server.on("error", (e) => {
    console.warn("[connector-local]", e && e.message ? e.message : e);
  });

  server.listen(PORT, HOST, () => {
    console.log(`[connector-local] http://${HOST}:${PORT}`);
  });

  return {
    port: PORT,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
      }),
  };
}

module.exports = { startLocalAgent, PORT, PAGE_SYNC_MIN_MS };
