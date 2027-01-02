/**
 * Oyun tamamlama değerlendirmesi (sunucu ve arayüz aynı dosyayı kullanır).
 *
 * Kural: oynama süresi tek başına bitirildiğini kanıtlamaz. Hikâye, tüm başarımlar, kullanıcı beyanı
 * ve süreye dayalı tahmin ayrı alanlardır; biri diğerini dışlamaz. Tahminler doğrulanmış bitirme
 * sayısına ve rekabetçi puanlara girmez.
 */

/** Ortalama süreler (saat). Kaynak: IGDB game_time_to_beats */
export type TtbTimes = {
  /** Ana hikâye (IGDB hastily) */
  main: number | null;
  /** Ana hikâye + yan içerik (IGDB normally) */
  extra: number | null;
  /** %100 (IGDB completely) */
  full: number | null;
  /** Kaç oyuncunun bildirimine dayanıyor */
  count: number;
  /** IGDB verisinin son güncellenmesi (ms) */
  updatedAt: number | null;
  /** Elle girilmiş süre (IGDB'de yok ya da bozuk) */
  manual?: boolean;
  /** Finali olmayan oyun: main/extra/full yerine solo / co-op / rekabetçi ortalama oynama süresi */
  modes?: boolean;
};

/** story: hikâyeli · endless: tek bir bitiş ölçütü olmayan (çok oyunculu, servis, sandbox) · unknown */
export type GameKind = "story" | "endless" | "unknown";

export type CompletionInput = {
  /** Platformdan gelen toplam oynama (dakika). null: bilinmiyor (sıfır değildir) */
  minutes: number | null;
  ttb: TtbTimes | null;
  kind: GameKind;
  /** Başarım / kupa: kazanılan ve toplam */
  ach?: { got: number; total: number } | null;
  /** Hikâye finalini kesin gösteren, kimlikle eşleşmiş başarım kazanılmış */
  finaleVerified?: boolean;
  /** Oyuncu kendisi bitirdi olarak işaretlemiş */
  declared?: boolean;
};

export type CompletionLabel =
  | "not_started"
  | "playing"
  | "likely"
  | "story"
  | "all_achievements"
  | "declared"
  | "endless"
  | "insufficient";

export type CompletionResult = {
  /** Ekranda gösterilecek tek etiket (aşağıdaki ayrı alanlardan türetilir) */
  label: CompletionLabel;
  /** verified: final kanıtı · likely: yalnızca süreye dayalı tahmin */
  story: "verified" | "likely" | null;
  allAchievements: boolean;
  declared: boolean;
  endless: boolean;
  /** Referans süre ya da oynama süresi eksik / güvenilmez */
  insufficient: boolean;
  /** Ortalama süreye göre oynama oranı (1 = ortalama kadar). Gerçek hikâye ilerlemesi DEĞİL */
  ratios: { main: number | null; extra: number | null; full: number | null };
  achPct: number | null;
  /** Oranlar az sayıda bildirime dayanıyor (gösterilir ama "muhtemelen bitti" tahmini yapılmaz) */
  lowSample: boolean;
};

/** Ortalama ancak bu kadar bildirimle güvenilir sayılır */
export const TTB_MIN_SAMPLES = 3;
/**
 * Final kanıtı yokken "muhtemelen tamamlandı" eşiği: ana hikâye süresinin katı.
 * Deneysel başlangıç değeri; gerçek oyuncu verisiyle iyileştirilecek.
 */
export const LIKELY_FACTOR = 1.2;

/** Hiçbir hikâye bu kadar sürmez: servis oyunu ya da şaka kaydı */
const MAX_STORY_HOURS = 150;
/**
 * IGDB süreleri oyuncu bildirimidir ve bozuk olabilir (ör. ana 837, yan 3678, tam 180 saat).
 * Ana hikâye tamamından uzunsa hiçbiri kullanılmaz; yalnızca yan/tam çelişiyorsa ana hikâye kalır.
 */
export function cleanTtb(t: TtbTimes | null): TtbTimes | null {
  if (!t) return t;
  if (!t.main) {
    if (t.extra && t.extra > MAX_STORY_HOURS) return null;
    return t.extra && t.full && t.extra > t.full * 1.1 ? { ...t, full: null } : t;
  }
  if (t.main > MAX_STORY_HOURS || (t.full && t.main > t.full * 1.1)) return null;
  if (t.extra && t.full && t.extra > t.full * 1.1) return { ...t, extra: null, full: null };
  return t.extra && t.main > t.extra * 1.1 ? { ...t, extra: null } : t;
}

export const ttbReliable = (t: TtbTimes | null | undefined): t is TtbTimes =>
  !!t && (t.main || 0) > 0 && t.count >= TTB_MIN_SAMPLES;
/**
 * Gösterilebilir: en az bir bildirim ve ana hikâye ya da yan içerik süresi var (az örnekliyse uyarıyla).
 * Ana hikâye süresi yoksa yalnızca yan içerik / eksiksiz gösterilir; bitirme tahmini yapılmaz.
 */
export const ttbUsable = (t: TtbTimes | null | undefined): t is TtbTimes =>
  !!t && ((t.main || 0) > 0 || (t.extra || 0) > 0) && t.count >= 1;

/**
 * Ekranda gösterilecek oranlar. Finali olmayan oyunlarda yalnızca elle girilmiş oynama biçimi süreleri varsa gösterilir.
 * result.ratios süresiz oyunda BİLEREK boş kalır: otomatik "Bitirdiklerim" ekleme onu kullanıyor,
 * çok oynanan servis oyunları bitmiş sayılmasın.
 */
export function displayRatios(
  r: CompletionResult,
  ttb: TtbTimes | null,
  minutes: number | null
): CompletionResult["ratios"] | null {
  if (!ttbUsable(ttb)) return null;
  if (!r.endless) return r.ratios;
  if (!ttb.manual || minutes == null) return null;
  const of = (ref: number | null) => (ref ? minutes / 60 / ref : null);
  return { main: of(ttb.main), extra: of(ttb.extra), full: of(ttb.full) };
}

export function evaluateCompletion(i: CompletionInput): CompletionResult {
  const hours = i.minutes == null ? null : Math.max(0, i.minutes) / 60;
  // Elle hikâye süresi girilmişse oyunun bir finali vardır (ör. Path of Exile 2); `modes` ise finali olmayan oyundur
  const endless = i.kind === "endless" && !(i.ttb?.manual && !i.ttb.modes);
  const reliable = !endless && ttbReliable(i.ttb);
  const usable = !endless && ttbUsable(i.ttb);
  const ratio = (ref: number | null | undefined) => (usable && hours != null && ref && ref > 0 ? hours / ref : null);
  const ratios = { main: ratio(i.ttb?.main), extra: ratio(i.ttb?.extra), full: ratio(i.ttb?.full) };

  const achPct = i.ach && i.ach.total > 0 ? Math.min(1, i.ach.got / i.ach.total) : null;
  const allAchievements = !!i.ach && i.ach.total > 0 && i.ach.got >= i.ach.total;
  const declared = !!i.declared;

  let story: CompletionResult["story"] = null;
  if (i.finaleVerified) story = "verified";
  else if (reliable && hours != null && hours >= i.ttb!.main! * LIKELY_FACTOR) story = "likely";

  // Az örnekli süre de oran göstermeye yeter; tahmin (likely) yalnızca güvenilir veriyle
  const insufficient = hours == null || (!endless && !usable);

  let label: CompletionLabel;
  if (story === "verified") label = "story";
  else if (allAchievements) label = "all_achievements";
  else if (declared) label = "declared";
  else if (endless) label = "endless";
  else if (hours === 0 && !(i.ach && i.ach.got > 0)) label = "not_started";
  else if (insufficient) label = "insufficient";
  else if (story === "likely") label = "likely";
  else label = "playing";

  return { label, story, allAchievements, declared, endless, insufficient, ratios, achPct, lowSample: usable && !reliable };
}

export const COMPLETION_LABELS: Record<CompletionLabel, [string, string]> = {
  not_started: ["Başlanmadı", "Not started"],
  playing: ["Oynanıyor", "In progress"],
  likely: ["Muhtemelen tamamlandı", "Probably finished"],
  story: ["Hikâye tamamlandı", "Story completed"],
  all_achievements: ["Tüm başarımlar", "All achievements"],
  declared: ["Bitirdim dedin", "Marked as finished"],
  endless: ["Süresiz oyun", "No set ending"],
  insufficient: ["Yetersiz veri", "Not enough data"],
};

/** "38 saat" / "45 dk" */
export const hoursLong = (h: number | null | undefined, en = false) => hoursText(h, en).replace(/ sa$/, " saat");

/** "38 sa" / "45 dk" */
export function hoursText(h: number | null | undefined, en = false) {
  if (h == null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} ${en ? "min" : "dk"}`;
  const n = h < 10 ? Math.round(h * 10) / 10 : Math.round(h);
  return `${n.toLocaleString(en ? "en-US" : "tr-TR")} ${en ? "h" : "sa"}`;
}

/**
 * Ad karşılaştırması (PlayStation/Xbox'ta kimlik yok): yalnızca birebir aynı ad eşleşir.
 * Ticari işaretler, sondaki platform ekleri ve noktalama atılır; "Remastered", "Definitive Edition"
 * gibi sürüm adları KORUNUR (ana oyunla karışmasın).
 */
export function normName(s: string) {
  return String(s || "")
    .replace(/[™®©℠]/g, "") // NFKD ™'yi "TM" harflerine çevirir: önce sil
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s*[-–:(]?\s*\b(ps4|ps5|playstation\s*[45]|xbox( series x\|s| one)?|pc)\b\s*(edition|version)?\)?\s*$/i, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Bu kadar gün oynanmayan "şu an oynadıklarım" oyunu soluk gösterilir ve "bıraktın mı?" diye sorulur. */
export const IDLE_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * Oyuna en son ne zaman dokunulduğuna göre geçen gün.
 * Son dokunuş = son oynama (platform), listeye eklenme ve "hâlâ oynuyorum" onayının en yenisi;
 * böylece eskiden oynanıp listeye yeni eklenen oyun hemen soluklaşmaz.
 * Platform son oynama zamanı bildirmiyorsa null döner (tahmin yapılmaz).
 */
export function idleDays(opts: {
  lastPlayedAt: number | null | undefined;
  addedAt?: number | null;
  keptAt?: number | null;
  now?: number;
}): number | null {
  if (!opts.lastPlayedAt) return null;
  const touched = Math.max(opts.lastPlayedAt, opts.addedAt || 0, opts.keptAt || 0);
  return Math.max(0, Math.floor(((opts.now ?? Date.now()) - touched) / DAY_MS));
}

/**
 * Oyuncunun hangi hedefte olduğu (ortalama sürelere göre):
 * main: ana hikâye sürüyor · extra: ana hikâye ortalaması geçildi, yan içerikler sürüyor
 * full: yan içerik ortalaması da geçildi, %100 yolunda · done: %100 ortalaması da geçildi.
 * Oran yoksa (süre / ortalama bilinmiyor) null.
 */
export type ProgressPhase = "main" | "extra" | "full" | "done";
export function progressPhase(r: Pick<CompletionResult, "ratios">): ProgressPhase | null {
  const { main, extra, full } = r.ratios;
  if (main == null) return null;
  if (main < 1) return "main";
  if (extra == null || extra < 1) return "extra";
  if (full == null || full < 1) return "full";
  return "done";
}
