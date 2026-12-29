// Çeviri hafızası (yerel): bir replik bir kez çevrilir. OCR bir harfi yanlış okursa yakın kayıt bulunur.
const fs = require("fs");
const path = require("path");

const NEAR = 0.92;

function similarity(a, b) {
  const max = Math.max(a.length, b.length);
  if (!max) return 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[b.length] / max;
}

/** Sayılar farklıysa anlam farklıdır ("47 left" / "41 left"): yakın sayılmaz. */
const digits = (s) => (s.match(/\d+/g) || []).join(",");

/** C# TextKey ile aynı kural: küçük harf, yalnız harf/rakam, kesme işareti düşer */
const keyOf = (s) => s.toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** OCR büyük I ile küçük l'yi ayıramaz ("UI" → "Ul") */
const fold = (key) => key.replace(/i/g, "l");

/** "Rescue {0} Teensies" → sayı yerine her sayı gelebilir. Çeviride aynı yere konur. */
function template({ en, tr }) {
  const slots = [];
  const parts = en.replace(/\{\d+\?[^}]*\}/g, "").split(/\{(\d+)\}/);
  if (parts.length < 3 || keyOf(parts.filter((_, i) => i % 2 === 0).join(" ")).length < 4) return null;
  const re = parts.map((p, i) => (i % 2 ? (slots.push(p), "(\\d+(?: \\d{3})*)") : keyOf(p))).filter(Boolean).join(" ?");
  return { re: new RegExp(`^${re}$`, "u"), slots, tr };
}

class Memory {
  constructor(file) {
    this.file = file;
    this.lines = new Map();
    try {
      for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8")))) this.lines.set(k, v);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    this.folded = new Map([...this.lines].map(([k, v]) => [fold(k), v]));
    this.templates = [...this.lines.values()].filter((v) => /\{\d+\}/.test(v.en)).map(template).filter(Boolean);
  }

  /** { tr } ya da null. Kısa metinde yakın eşleşme aranmaz: "back" / "pack" karışmasın. */
  find(key) {
    const hit = this.lines.get(key) || this.folded.get(fold(key));
    if (hit) return hit;
    if (/\d/.test(key)) {
      for (const t of this.templates) {
        const m = t.re.exec(key);
        if (m) return { tr: t.tr.replace(/\{(\d+)(\?[^}]*)?\}/g, (_, n, plural) => (plural ? "" : (m[t.slots.indexOf(n) + 1] || "").replace(/ /g, "."))) };
      }
    }
    if (key.length < 8) return null;
    let best = null;
    let score = NEAR;
    for (const [k, v] of this.lines) {
      if (Math.abs(k.length - key.length) > Math.max(k.length, key.length) * (1 - NEAR) || digits(k) !== digits(key)) continue;
      const s = similarity(k, key);
      if (s >= score) [best, score] = [v, s];
    }
    return best;
  }

  set(key, en, tr) {
    this.lines.set(key, { en, tr });
    this.folded.set(fold(key), { en, tr });
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(Object.fromEntries(this.lines)));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}

module.exports = { Memory, similarity, keyOf };
