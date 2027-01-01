/**
 * Epic / Nintendo için kullanıcı kaynaklı (manuel) içe aktarma.
 *
 * Resmi bir kütüphane / oynama süresi API'si olmadığı için veri;
 * kullanıcının kendi uygulamasındaki geçmişe bakarak hazırladığı CSV / JSON
 * dosyasından gelir. Kaynak her zaman `manual_import` olarak etiketlenir,
 * resmi platform verisi gibi gösterilmez.
 */

export type ImportPlatform = "epic" | "nintendo" | "ubisoft";

export const IMPORT_PLATFORMS: ImportPlatform[] = ["epic", "nintendo"];

export const NINTENDO_SYSTEMS = ["switch", "switch2", "unknown"] as const;
export type NintendoSystem = (typeof NINTENDO_SYSTEMS)[number];

/** Güvenlik / performans sınırları */
export const IMPORT_LIMITS = {
  maxBytes: 1_000_000,
  maxRows: 3_000,
  maxTitleLength: 160,
  maxIdLength: 120,
  /** 100.000 saat — daha fazlası hatalı veri sayılır */
  maxPlaytimeSeconds: 100_000 * 3600,
} as const;

export type ImportRow = {
  platform: ImportPlatform;
  externalGameId: string;
  title: string;
  /** Nintendo: switch | switch2 | unknown; Epic: "" */
  system: string;
  /** null = bilinmiyor (0 ile karıştırılmaz) */
  playtimeSeconds: number | null;
  /** YYYY-MM-DD (sadece gün; saat uydurulmaz) */
  lastPlayedDate: string | null;
};

export type ImportIssue = {
  /** 1 tabanlı satır numarası (başlık hariç, kullanıcı için) */
  row: number;
  code:
    | "missing_title"
    | "bad_platform"
    | "bad_system"
    | "bad_playtime"
    | "bad_date"
    | "too_long"
    | "duplicate";
  message: string;
};

export type ImportParseResult = {
  ok: boolean;
  rows: ImportRow[];
  issues: ImportIssue[];
  /** Dosya düzeyinde hata (boyut, biçim, başlık) */
  fatal: string | null;
  skipped: number;
};

const HEADER_ALIASES: Record<string, string> = {
  platform: "platform",
  external_game_id: "external_game_id",
  game_id: "external_game_id",
  id: "external_game_id",
  title: "title",
  name: "title",
  game: "title",
  system: "system",
  console: "system",
  playtime_seconds: "playtime_seconds",
  playtime_minutes: "playtime_minutes",
  playtime_hours: "playtime_hours",
  last_played_date: "last_played_date",
  last_played: "last_played_date",
};

/** Kaynak CSV: tırnaklı alan, çift tırnak kaçışı, CRLF/LF, UTF-8 BOM destekler */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cur);
      cur = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cur += ch;
    }
  }
  row.push(cur);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

/** Excel formül enjeksiyonu: =, +, -, @, TAB, CR ile başlayan hücreler */
export function sanitizeCsvCell(value: string): string {
  const v = String(value ?? "");
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function csvEscape(value: unknown): string {
  const s = sanitizeCsvCell(String(value ?? ""));
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function isValidDate(s: string): boolean {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = +m[1]!;
  const mo = +m[2]!;
  const d = +m[3]!;
  if (y < 2000 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  );
}

function toSeconds(
  raw: string,
  unit: "seconds" | "minutes" | "hours"
): number | "bad" | null {
  const s = raw.trim().replace(",", ".");
  if (s === "") return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return "bad";
  const n = Number(s);
  if (!Number.isFinite(n)) return "bad";
  const mult = unit === "hours" ? 3600 : unit === "minutes" ? 60 : 1;
  const sec = Math.round(n * mult);
  if (!Number.isSafeInteger(sec) || sec < 0) return "bad";
  if (sec > IMPORT_LIMITS.maxPlaytimeSeconds) return "bad";
  return sec;
}

/** Kararlı doküman kimliği: platform + oyun + sistem (Firestore id güvenli) */
export function importDocId(row: Pick<ImportRow, "platform" | "externalGameId" | "system">) {
  const raw = `${row.platform}__${row.externalGameId}__${row.system || "-"}`;
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 180);
}

function slugId(title: string) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

type RawRecord = Record<string, string>;

function recordsFromCsv(text: string): { recs: RawRecord[]; fatal: string | null } {
  const table = parseCsv(text);
  if (table.length < 2) {
    return { recs: [], fatal: tt("Dosyada başlık satırı ve en az bir veri satırı olmalı.") };
  }
  const header = table[0]!.map((h) =>
    HEADER_ALIASES[h.trim().toLowerCase().replace(/\s+/g, "_")] ||
    h.trim().toLowerCase()
  );
  if (!header.includes("title")) {
    return { recs: [], fatal: tt("Başlıkta `title` sütunu yok.") };
  }
  const recs = table.slice(1).map((cells) => {
    const r: RawRecord = {};
    header.forEach((h, i) => {
      r[h] = (cells[i] ?? "").trim();
    });
    return r;
  });
  return { recs, fatal: null };
}

function recordsFromJson(text: string): { recs: RawRecord[]; fatal: string | null } {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { recs: [], fatal: tt("JSON okunamadı (geçersiz biçim).") };
  }
  const list = Array.isArray(data)
    ? data
    : Array.isArray((data as any)?.games)
      ? (data as any).games
      : null;
  if (!list) {
    return { recs: [], fatal: tt("JSON bir dizi olmalı (veya { \"games\": [...] }).") };
  }
  const recs = list.map((item: any) => {
    const r: RawRecord = {};
    if (item && typeof item === "object") {
      for (const [k, v] of Object.entries(item)) {
        const key = HEADER_ALIASES[k.trim().toLowerCase()] || k.trim().toLowerCase();
        if (v == null) r[key] = "";
        else if (typeof v === "object") r[key] = "";
        else r[key] = String(v).trim();
      }
    }
    return r;
  });
  return { recs, fatal: null };
}

/**
 * CSV veya JSON metnini doğrular ve normalize eder.
 * Hatalı satırlar atlanır ve `issues` içinde gösterilir; geçerli satırlar korunur.
 */
export function parsePlatformImport(
  text: string,
  platform: ImportPlatform,
  opts?: { byteLength?: number }
): ImportParseResult {
  const empty = (fatal: string): ImportParseResult => ({
    ok: false,
    rows: [],
    issues: [],
    fatal,
    skipped: 0,
  });

  const bytes = opts?.byteLength ?? new TextEncoder().encode(text).length;
  if (bytes > IMPORT_LIMITS.maxBytes) {
    return empty(tt(`Dosya çok büyük (en fazla {0} KB).`, [Math.round(IMPORT_LIMITS.maxBytes / 1000)]));
  }
  const trimmed = text.trim();
  if (!trimmed) return empty(tt("Dosya boş."));

  const parsed =
    trimmed.startsWith("[") || trimmed.startsWith("{")
      ? recordsFromJson(trimmed)
      : recordsFromCsv(text);
  if (parsed.fatal) return empty(parsed.fatal);
  if (parsed.recs.length > IMPORT_LIMITS.maxRows) {
    return empty(tt(`En fazla {0} satır içe aktarılabilir.`, [IMPORT_LIMITS.maxRows]));
  }
  if (!parsed.recs.length) return empty(tt("İçe aktarılacak satır yok."));

  const issues: ImportIssue[] = [];
  const rows: ImportRow[] = [];
  const seen = new Map<string, number>();
  let skipped = 0;

  parsed.recs.forEach((r, idx) => {
    const line = idx + 1;
    const fail = (code: ImportIssue["code"], message: string) => {
      issues.push({ row: line, code, message });
      skipped++;
    };

    const title = (r.title || "").trim();
    if (!title) return fail("missing_title", "Oyun adı boş.");
    if (title.length > IMPORT_LIMITS.maxTitleLength) {
      return fail("too_long", "Oyun adı çok uzun.");
    }

    const rowPlatform = (r.platform || platform).trim().toLowerCase();
    if (rowPlatform !== platform) {
      return fail("bad_platform", `Bu sayfa sadece "${platform}" satırlarını alır (bulundu: "${rowPlatform}").`);
    }

    let system = (r.system || "").trim().toLowerCase();
    if (platform === "nintendo") {
      if (!system) system = "unknown";
      if (!(NINTENDO_SYSTEMS as readonly string[]).includes(system)) {
        return fail("bad_system", `Geçersiz sistem: "${system}" (switch, switch2 veya boş).`);
      }
    } else {
      system = "";
    }

    let externalGameId = (r.external_game_id || "").trim();
    if (externalGameId.length > IMPORT_LIMITS.maxIdLength) {
      return fail("too_long", "Oyun kimliği çok uzun.");
    }
    if (!externalGameId) externalGameId = `t-${slugId(title)}`;

    let playtime: number | "bad" | null = null;
    if (r.playtime_seconds) playtime = toSeconds(r.playtime_seconds, "seconds");
    else if (r.playtime_minutes) playtime = toSeconds(r.playtime_minutes, "minutes");
    else if (r.playtime_hours) playtime = toSeconds(r.playtime_hours, "hours");
    if (playtime === "bad") {
      return fail("bad_playtime", "Oynama süresi geçersiz (sayı olmalı, negatif/çok büyük olamaz).");
    }

    let lastPlayedDate: string | null = null;
    const d = (r.last_played_date || "").trim();
    if (d) {
      if (!isValidDate(d)) {
        return fail("bad_date", `Tarih geçersiz: "${d}" (YYYY-AA-GG olmalı).`);
      }
      lastPlayedDate = d;
    }

    const row: ImportRow = {
      platform,
      externalGameId,
      title,
      system,
      playtimeSeconds: playtime,
      lastPlayedDate,
    };

    const key = importDocId(row);
    const prev = seen.get(key);
    if (prev != null) {
      // Aynı oyun+sistem tekrar: sonuncusu kazanır, kullanıcıya bildir
      issues.push({
        row: line,
        code: "duplicate",
        message: tt(`Satır {0} ile aynı oyun/sistem; sonraki satır kullanıldı.`, [prev]),
      });
      rows[prev - 1] = row;
      seen.set(key, prev);
      skipped++;
      return;
    }
    rows.push(row);
    seen.set(key, rows.length);
  });

  return {
    ok: rows.length > 0,
    rows,
    issues,
    fatal: rows.length ? null : tt("Geçerli satır bulunamadı."),
    skipped,
  };
}

/** İndirilebilir örnek dosya (sentetik veri) */
export function importTemplateCsv(platform: ImportPlatform): string {
  const head =
    "platform,external_game_id,title,system,playtime_seconds,last_played_date";
  const lines =
    platform === "nintendo"
      ? [
          "nintendo,demo-n1,Örnek Nintendo Oyunu,switch2,3600,2026-12-01",
          "nintendo,demo-n2,Başka Bir Oyun,switch,5400,",
        ]
      : [
          "epic,demo-e1,Örnek Epic Oyunu,,7200,2026-11-20",
          "epic,demo-e2,Başka Bir Oyun,,,",
        ];
  return [head, ...lines].join("\n") + "\n";
}

export function exportRowsCsv(rows: ImportRow[]): string {
  const head = ["platform", "external_game_id", "title", "system", "playtime_seconds", "last_played_date"];
  const body = rows.map((r) =>
    [r.platform, r.externalGameId, r.title, r.system, r.playtimeSeconds ?? "", r.lastPlayedDate ?? ""]
      .map(csvEscape)
      .join(",")
  );
  return [head.join(","), ...body].join("\n") + "\n";
}

export function secondsToHours(sec: number | null | undefined): number | null {
  if (sec == null || !Number.isFinite(sec)) return null;
  return Math.round((sec / 3600) * 10) / 10;
}
