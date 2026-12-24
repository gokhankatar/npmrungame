/**
 * Oyun rehberi: api (üretim, saklama) ve site (gösterme, yönetim) ortak kuralları. Plan: docs/oyun-rehberi.md
 */

export type GuideStatus = "draft" | "review" | "published" | "hidden";
export type GuideStage = "" | "sources" | "plan";
export const GUIDE_STATUSES: GuideStatus[] = ["draft", "review", "published", "hidden"];

/** planned: sırada · writing: yazılıyor · done: yazıldı · empty: kaynakta yeterli bilgi yok · failed: hata */
export type GuideSectionStatus = "planned" | "writing" | "done" | "empty" | "failed";

export type GuideSource = { title: string; url: string };
/** Bloğun videodaki yeri: rehberde "Videoda izle 12:34" bağlantısı */
export type GuideBlockVideo = { url: string; at: number };
export type GuideFact = { label: string; value: string };
/**
 * body: düz metin; boş satır paragraf, "- " madde, **kalın**.
 * Zengin öğeler (her biri kendi satırında): "1. " adım adım yol · "| a | b |" tablo (ilk satır başlık) · "!! " dikkat kutusu · ">> " bilgi kutusu
 */
export type GuideBlock = { heading: string; body: string; tips: string[]; video?: GuideBlockVideo };

export type GuideSection = {
  key: string;
  title: string;
  /** Plan: bu bölüm neyi anlatacak (yazım isteğine gider) */
  goal: string;
  /** Okunacak wiki sayfaları (plan, wikideki gerçek başlıklardan seçer) */
  pages: string[];
  status: GuideSectionStatus;
  spoiler: boolean;
  intro: string;
  blocks: GuideBlock[];
  /** Bölüm başındaki kısa bilgiler (ör. Zorluk: Orta, Süre: ~1 saat); en fazla 4 */
  facts?: GuideFact[];
  sources: GuideSource[];
  /** Kaynakta geçmeyen özel adlar: site sahibi onaylamadan önce bakar */
  unverified: string[];
  error: string;
  atMs: number;
  /** Site sahibi elle düzeltti */
  edited: boolean;
};

/** Bölüm türleri; plan yalnızca kaynakta karşılığı olanları seçer. Sıra rehberdeki sıradır */
export const GUIDE_KINDS = [
  { key: "start", title: "Başlarken", goal: "İlk saatler: ilk yapılacaklar, oyunun temposu, yeni başlayanın bilmesi gerekenler" },
  { key: "mechanics", title: "Temel mekanikler ve savaş", goal: "Savaş, gizlilik, hareket, hayatta kalma gibi temel sistemler nasıl işler, nasıl ustalaşılır" },
  { key: "progression", title: "Karakter gelişimi", goal: "Seviye, beceri, yetenek (perk) ağaçları: neyi ne zaman açmalı, nasıl hızlı gelişilir" },
  { key: "builds", title: "Önerilen karakter yapıları", goal: "Farklı oyun tarzları için beceri, yetenek ve ekipman birleşimleri" },
  { key: "gear", title: "Silahlar, zırhlar ve önemli eşyalar", goal: "Öne çıkan ekipman, nerede bulunur, neden işe yarar" },
  { key: "economy", title: "Para, ticaret ve üretim", goal: "Para kazanma, ticaret, üretim (crafting, simya, demircilik vb.)" },
  { key: "world", title: "Dünya, bölgeler ve keşif", goal: "Bölgeler, önemli yerler, hızlı seyahat, keşfe değer noktalar" },
  { key: "story", title: "Ana hikâye", goal: "Ana görevlerin bölüm bölüm özeti, önemli seçimler ve sonuçları", spoiler: true },
  { key: "side", title: "Yan görevler ve gizli içerikler", goal: "Kaçırılmaması gereken yan görevler, gizli içerikler, kaçırılabilir şeyler", spoiler: true },
  { key: "achievements", title: "Başarımlar", goal: "Başarımları açmak için ipuçları; kaçırılabilecek olanlar" },
  { key: "tips", title: "Sık yapılan hatalar ve ipuçları", goal: "Yeni oyuncuların sık yaptığı hatalar, zaman kazandıran ipuçları" },
] as const satisfies readonly { key: string; title: string; goal: string; spoiler?: boolean }[];
export type GuideKindKey = (typeof GUIDE_KINDS)[number]["key"];
export const guideKind = (key: string) => GUIDE_KINDS.find((k) => k.key === key);

/** Herkese açık liste kartı */
/** Rehber tam çözüm videolarıyla gelişmeye devam ediyorsa: izlenen / toplam video ve tahmini bitiş */
/** Rehberi okuyabilen rozet XP'si: seviye 5 (badges.ts: xpForLevel(l) = 25·l·(l−1)) */
export const GUIDE_READER_XP = 500;
export type GuideImproving = { done: number; total: number; untilMs: number };
export type GuideCard = { appId: number; slug: string; name: string; header: string; publishedAtMs: number; updatedAtMs: number; sections: number; improving?: GuideImproving };
/** Herkese açık rehber: yalnızca yazılmış bölümler */
export type GuidePublicSection = Pick<GuideSection, "key" | "title" | "spoiler" | "intro" | "blocks" | "sources" | "facts">;
/** shots: oyunun Steam ekran görüntüleri (site ekler; bölümlere sırayla dağıtılır) */
export type GuideView = GuideCard & { wiki: string; playlist: string; body: GuidePublicSection[]; shots?: string[] };

/** Yönetim listesi */
export type GuideAdminRow = {
  appId: number;
  slug: string;
  name: string;
  header: string;
  status: GuideStatus;
  /** Plan aşaması: sources (kaynaklar taranıyor) · plan (bölüm planı yazılıyor) · boş */
  stage: GuideStage;
  /** Video analizi sürüyor (sırada ya da izleniyor) */
  videoBusy: number;
  /** Onay bekleyen video önerileri */
  pendingSuggestions: number;
  wiki: string;
  playlist: string;
  lastError: string;
  done: number;
  total: number;
  writing: number;
  unverified: number;
  generatedAtMs: number;
  publishedAtMs: number;
  updatedAtMs: number;
};
export type GuideAdminView = GuideAdminRow & { sections: GuideSection[]; videoRuns: GuideVideoRun[]; suggestions: GuideSuggestion[] };

/** Video analizi: her video ayrı iş. queued: sırada · running: izleniyor · done · failed */
export type GuideVideoRunStatus = "queued" | "running" | "done" | "failed";
export type GuideVideoRun = {
  id: string;
  url: string;
  title: string;
  /** Video süresi (YouTube); günlük izleme sınırı için */
  seconds: number;
  status: GuideVideoRunStatus;
  /** Sırada ise izlenmeye başlayacağı an (günlük sınır yüzünden ertesi güne kalabilir) */
  dueAtMs: number;
  atMs: number;
  error: string;
  applied: number;
  suggested: number;
  skipped: number;
  /** Yayındayken de düzeltmeler öneri beklemeden uygulanır (sahip analizi başlatırken seçer) */
  direct?: boolean;
};
/** Analize giden video (site, oynatma listelerini YouTube'dan açıp süreleriyle gönderir) */
export type GuideAnalyzeVideo = { id: string; title: string; seconds: number };
/** Bir analizde en fazla bu kadar video; günde en fazla bu kadar saniye izlenir (Gemini ücretsiz katman: 8 saat) */
export const GUIDE_ANALYZE_MAX = 60;

/**
 * Steam'de olmayan oyunlar (PlayStation, Nintendo…): rehber numarası GUIDE_IGDB_BASE + IGDB oyun numarası.
 * Steam numaralarının çok üstünde, quiz'in film/dizi aralığının (1e9+) altında kalır.
 */
export const GUIDE_IGDB_BASE = 900_000_000;
export const guideIgdbId = (appId: number) => (appId > GUIDE_IGDB_BASE && appId < 1_000_000_000 ? appId - GUIDE_IGDB_BASE : 0);
export const guideAppIdOfIgdb = (igdbId: number) => GUIDE_IGDB_BASE + igdbId;
export const GUIDE_VIDEO_DAY_S = 7 * 3600;
/** Videodan çıkan değişiklik: add (yeni bilgi) · fix (rehberdeki cümleyi düzelt) */
export type GuideEdit = { section: string; op: "add" | "fix"; heading: string; old: string; text: string; tips: string[]; at: number; reason: string; videoUrl: string };
/** Yayındaki rehberde değişiklik önce öneri olarak bekler; site sahibi onaylarsa uygulanır */
export type GuideSuggestion = GuideEdit & { id: string; createdAtMs: number };

/** 754 → "12:34", 3723 → "1:02:03" */
export function guideTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** "Kingdom Come: Deliverance II" → "kingdom-come-deliverance-ii" */
export function guideSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/ı/g, "i")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[™®©']/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100) || "oyun"
  );
}

/** Taslağın bölümleri bitti mi (onaya hazır) */
export const guideSettled = (sections: Pick<GuideSection, "status">[]) => sections.length > 0 && sections.every((s) => s.status !== "planned" && s.status !== "writing");

/** Rehberin videoları: playlist alanında satır satır YouTube adresleri (tek video ya da oynatma listesi) */
export const GUIDE_VIDEO_MAX = 10;
export type GuideVideo = { kind: "video" | "list"; id: string; url: string };
/** Tek adres → video / liste; YouTube değilse null */
export function guideVideoOf(raw: string): GuideVideo | null {
  const url = raw.trim();
  if (!/^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(url)) return null;
  // Liste içindeki bir videonun adresi (watch?v=…&list=…) bütün liste demek; YouTube'un otomatik karışık listeleri (RD…) hariç
  const list = url.match(/[?&]list=([\w-]{10,64})/)?.[1];
  if (list && !list.startsWith("RD")) return { kind: "list", id: list, url: `https://www.youtube.com/playlist?list=${list}` };
  const v =
    url.match(/[?&]v=([\w-]{11})(?![\w-])/)?.[1] ??
    url.match(/youtu\.be\/([\w-]{11})(?![\w-])/)?.[1] ??
    url.match(/youtube\.com\/(?:shorts|live|embed)\/([\w-]{11})(?![\w-])/)?.[1];
  return v ? { kind: "video", id: v, url: `https://www.youtube.com/watch?v=${v}` } : null;
}
/** Kayıtlı metinden videolar (geçersiz satırlar atlanır, aynısı bir kez) */
export function guideVideos(stored: string): GuideVideo[] {
  const out: GuideVideo[] = [];
  for (const line of String(stored || "").split(/\r?\n/)) {
    const v = guideVideoOf(line);
    if (v && !out.some((x) => x.kind === v.kind && x.id === v.id)) out.push(v);
    if (out.length >= GUIDE_VIDEO_MAX) break;
  }
  return out;
}
