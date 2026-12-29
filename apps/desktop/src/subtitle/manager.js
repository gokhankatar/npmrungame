"use strict";
/**
 * Türkçe çeviri: site paketi verir, burada saklanır; oyun açılınca katman kendiliğinden başlar, kapanınca durur.
 * Oyunu yalnızca program adından tanır. Ekrandan okunan yazı bilgisayardan çıkmaz; siteye yalnızca dakika gider.
 */
const fs = require("node:fs");
const path = require("node:path");

const POLL_MS = 8_000;
const MINUTE = 60_000;
const SLUG = /^[a-z0-9-]{1,120}$/;
const EXE = /^[\w .()'&+-]{1,120}$/;

/** Siteden gelen paket beklenen biçimde mi */
function validPack(p) {
  const text = (x) => typeof x === "string" && x.length > 0 && x.length <= 4000;
  return !!(
    p && SLUG.test(p.slug) && text(p.name) && Number.isInteger(p.version) &&
    Array.isArray(p.processes) && p.processes.length && p.processes.length <= 5 && p.processes.every((x) => typeof x === "string" && EXE.test(x)) &&
    Array.isArray(p.lines) && p.lines.length && p.lines.length <= 50_000 && p.lines.every((l) => l && text(l.key) && text(l.en) && text(l.tr))
  );
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
  fs.renameSync(`${file}.tmp`, file);
}

/**
 * dir: paketlerin klasörü · processNames(): çalışan programlar (küçük harf, .exe'li) ya da null
 * start({ game, file, onVisible, onError, onEnd }) → { stop() } · onUsage(slug, dakika) · onState()
 */
function createTranslator({ dir, processNames, start, onUsage, onState = () => {}, pollMs = POLL_MS }) {
  const indexFile = path.join(dir, "index.json");
  const packFile = (slug) => path.join(dir, `${slug}.json`);
  let games = {};
  try {
    games = JSON.parse(fs.readFileSync(indexFile, "utf8"));
  } catch {
    /* ilk kullanım ya da bozuk dosya: site paketi yeniden verir */
  }
  /** Açık katman: { slug, stop, visibleAt, usedMs } */
  let active = null;
  let problem = "";
  let busy = false;

  const list = () => Object.entries(games).map(([slug, g]) => ({ slug, version: g.version, on: g.on, running: active?.slug === slug, problem }));
  const save = () => {
    writeJson(indexFile, games);
    onState();
  };

  function count() {
    if (!active) return;
    const now = Date.now();
    if (active.visibleAt) {
      active.usedMs += now - active.visibleAt;
      active.visibleAt = now;
    }
    const minutes = Math.min(10, Math.floor(active.usedMs / MINUTE));
    if (!minutes) return;
    active.usedMs -= minutes * MINUTE;
    onUsage(active.slug, minutes);
  }

  function begin(slug) {
    const g = games[slug];
    const mine = { slug, visibleAt: 0, usedMs: 0, stop: () => {} };
    active = mine;
    const session = start({
      game: g,
      file: packFile(slug),
      onVisible: (v) => {
        count();
        mine.visibleAt = v ? Date.now() : 0;
      },
      onProblem: (code) => {
        problem = code;
        onState();
      },
      onEnd: () => {
        if (active !== mine) return;
        count();
        active = null;
        onState();
      },
    });
    mine.stop = session.stop;
    onState();
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      count();
      const on = Object.keys(games).filter((s) => games[s].on);
      // Okuma dili yoksa her turda yeniden denenmesin; kullanıcı düzeltip yeniden açar
      if (active || !on.length || problem === "ocr_language") return;
      const running = await processNames();
      if (!running || active) return;
      const slug = on.find((s) => games[s]?.on && games[s].processes.some((p) => running.has(`${p.toLowerCase()}.exe`)));
      if (slug) begin(slug);
    } finally {
      busy = false;
    }
  }

  const halt = (slug) => {
    if (active?.slug === slug) active.stop();
  };
  const timer = setInterval(() => void tick().catch(() => {}), pollMs);
  void tick().catch(() => {});

  return {
    list,
    tick,
    install(pack) {
      if (!validPack(pack)) return false;
      writeJson(packFile(pack.slug), Object.fromEntries(pack.lines.map((l) => [l.key, { en: l.en, tr: l.tr }])));
      games[pack.slug] = { name: pack.name, version: pack.version, processes: pack.processes, on: games[pack.slug]?.on ?? true };
      // Açık katman yeni metinle yeniden başlasın
      halt(pack.slug);
      save();
      return true;
    },
    setOn(slug, on) {
      if (!games[slug]) return false;
      games[slug].on = !!on;
      problem = "";
      if (!on) halt(slug);
      save();
      void tick().catch(() => {});
      return true;
    },
    stop() {
      clearInterval(timer);
      count();
      active?.stop();
    },
  };
}

module.exports = { createTranslator, validPack };
