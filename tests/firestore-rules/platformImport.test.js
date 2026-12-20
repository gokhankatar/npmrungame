import { describe, it, expect } from "vitest";
import {
  parsePlatformImport,
  importTemplateCsv,
  importDocId,
  sanitizeCsvCell,
  exportRowsCsv,
  IMPORT_LIMITS,
} from "../../apps/web/app/utils/platforms/platformImport.ts";

describe("platformImport", () => {
  it("örnek şablonları geçerli parse eder", () => {
    for (const p of ["epic", "nintendo"]) {
      const r = parsePlatformImport(importTemplateCsv(p), p);
      expect(r.ok).toBe(true);
      expect(r.issues).toEqual([]);
      expect(r.rows.length).toBe(2);
    }
  });

  it("EPIC-01: 5400 saniye = 5400, dakika/saat doğru dönüşür", () => {
    const csv = "title,playtime_seconds\nA,5400\n";
    expect(parsePlatformImport(csv, "epic").rows[0].playtimeSeconds).toBe(5400);
    const min = "title,playtime_minutes\nA,90\n";
    expect(parsePlatformImport(min, "nintendo").rows[0].playtimeSeconds).toBe(5400);
    const h = "title,playtime_hours\nA,1.5\n";
    expect(parsePlatformImport(h, "epic").rows[0].playtimeSeconds).toBe(5400);
  });

  it("bilinmeyen süre null, bilinen sıfır 0 kalır", () => {
    const csv = "title,playtime_seconds\nA,\nB,0\n";
    const r = parsePlatformImport(csv, "epic");
    expect(r.rows[0].playtimeSeconds).toBeNull();
    expect(r.rows[1].playtimeSeconds).toBe(0);
  });

  it("geçersiz süre / tarih / sistem satırı atlanır, diğerleri korunur", () => {
    const csv = [
      "platform,title,system,playtime_seconds,last_played_date",
      "nintendo,Ok,switch,100,2026-12-01",
      "nintendo,BadTime,switch,-5,",
      "nintendo,BadDate,switch,10,2026-13-40",
      "nintendo,BadSys,wiiu,10,",
      "nintendo,,switch,10,",
    ].join("\n");
    const r = parsePlatformImport(csv, "nintendo");
    expect(r.rows.map((x) => x.title)).toEqual(["Ok"]);
    expect(r.issues.map((i) => i.code).sort()).toEqual(
      ["bad_date", "bad_playtime", "bad_system", "missing_title"].sort()
    );
  });

  it("yanlış platform satırı reddedilir", () => {
    const r = parsePlatformImport("platform,title\nepic,A\n", "nintendo");
    expect(r.ok).toBe(false);
    expect(r.issues[0].code).toBe("bad_platform");
  });

  it("tekrar eden oyun+sistem: sonuncusu kazanır, uyarı verir", () => {
    const csv = "platform,external_game_id,title,system,playtime_seconds\nnintendo,x,A,switch,10\nnintendo,x,A,switch,20\nnintendo,x,A,switch2,30\n";
    const r = parsePlatformImport(csv, "nintendo");
    expect(r.rows.length).toBe(2);
    expect(r.rows[0].playtimeSeconds).toBe(20);
    expect(r.issues.some((i) => i.code === "duplicate")).toBe(true);
  });

  it("aynı oyun Switch ve Switch 2'de ayrı kayıt olur (kimlik farklı)", () => {
    const a = importDocId({ platform: "nintendo", externalGameId: "x", system: "switch" });
    const b = importDocId({ platform: "nintendo", externalGameId: "x", system: "switch2" });
    expect(a).not.toBe(b);
  });

  it("JSON dizisi ve { games: [] } kabul edilir", () => {
    const arr = JSON.stringify([{ title: "A", playtime_seconds: 60 }]);
    expect(parsePlatformImport(arr, "epic").rows.length).toBe(1);
    const obj = JSON.stringify({ games: [{ title: "B", playtime_minutes: 2 }] });
    expect(parsePlatformImport(obj, "epic").rows[0].playtimeSeconds).toBe(120);
    expect(parsePlatformImport("{bozuk", "epic").ok).toBe(false);
  });

  it("IMPORT-01: büyük dosya, çok satır, boş dosya", () => {
    const big = "title\n" + "a".repeat(IMPORT_LIMITS.maxBytes + 10);
    expect(parsePlatformImport(big, "epic").ok).toBe(false);
    const many = "title\n" + Array.from({ length: IMPORT_LIMITS.maxRows + 1 }, (_, i) => `G${i}`).join("\n");
    expect(parsePlatformImport(many, "epic").ok).toBe(false);
    expect(parsePlatformImport("   ", "epic").ok).toBe(false);
  });

  it("CSV formül enjeksiyonu dışa aktarmada etkisizleşir", () => {
    expect(sanitizeCsvCell("=1+1")).toBe("'=1+1");
    expect(sanitizeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell("Normal")).toBe("Normal");
    const out = exportRowsCsv([
      { platform: "epic", externalGameId: "1", title: "=cmd|' /C calc'!A0", system: "", playtimeSeconds: 1, lastPlayedDate: null },
    ]);
    expect(out).toContain("'=cmd");
  });

  it("tırnaklı CSV alanları ve virgül", () => {
    const csv = 'title,playtime_seconds\n"Zelda, Breath ""Wild""",3600\n';
    const r = parsePlatformImport(csv, "nintendo");
    expect(r.rows[0].title).toBe('Zelda, Breath "Wild"');
  });
});
