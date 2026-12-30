/** Dış servis hataları: sunucu ve Sunucu durumu sayfası aynı tipi kullanır */
export type ApiErrorGroup = {
  svc: string;
  /** "GET api.steampowered.com/ISteamUser/…" (sorgu ve kullanıcı bilgisi yok) */
  call: string;
  /** HTTP kodu ya da "net" */
  code: string;
  reason: string;
  today: number;
  week: number;
  lastMs: number;
  /** Aynı istek hatadan sonra çalıştıysa zamanı */
  fixedMs: number | null;
};

type Advice = { title: [string, string]; todo: [string, string] };
/** Hatanın düz anlatımı ve ne yapılacağı */
export function apiErrorAdvice(e: Pick<ApiErrorGroup, "code" | "reason">): Advice {
  if (e.code === "429") {
    if (/PerDay|dailyLimit|quotaExceeded/i.test(e.reason))
      return { title: ["Günlük kota doldu", "Daily quota used up"], todo: ["Kota yenilenene kadar tekrar denemek işe yaramaz. Her gün oluyorsa çağrı sayısı düşürülmeli ya da kota artırılmalı.", "Retrying won't help until the quota resets. If it happens daily, make fewer calls or raise the quota."] };
    return { title: ["Kısa sürede çok fazla istek gitti", "Too many requests in a short time"], todo: ["Bir süre sonra kendiliğinden açılır. Sık oluyorsa istekler aralıklı gönderilmeli.", "Clears by itself after a while. If frequent, requests should be spread out."] };
  }
  if (e.code === "net") {
    if (e.reason === "timeout") return { title: ["Servis zamanında cevap vermedi", "The service didn't answer in time"], todo: ["Ara sıra olması normal. Hep aynı istekte oluyorsa bekleme süresi uzatılmalı.", "Normal now and then. If it's always the same request, allow more time."] };
    if (/ENOTFOUND|EAI_AGAIN/.test(e.reason)) return { title: ["Servisin adresi bulunamadı", "The service address wasn't found"], todo: ["Kısa süreli internet ya da DNS sorunu. Sürüyorsa servisin adresi değişmiş olabilir.", "A brief network or DNS problem. If it lasts, the address may have changed."] };
    return { title: ["Bağlantı koptu", "The connection dropped"], todo: ["Ara sıra olması normal. Sürüyorsa sunucunun internet bağlantısına bakılmalı.", "Normal now and then. If it lasts, check the server's connection."] };
  }
  if (e.code === "503") return { title: ["Servis o an çok yoğundu", "The service was overloaded"], todo: ["Sorun karşı tarafta. Hep aynı saatte oluyorsa o saatteki toplu iş başka saate alınmalı.", "The problem is on their side. If it's always the same hour, move that batch job."] };
  if (e.code === "502" || e.code === "504") return { title: ["Servisin sunucusu cevap veremedi", "The service's server couldn't answer"], todo: ["Sorun karşı tarafta ve genelde kısa sürer.", "The problem is on their side and is usually brief."] };
  return { title: ["Servis kendi içinde hata verdi", "The service had an internal error"], todo: ["Hep aynı istekte oluyorsa gönderdiğimiz bilgi hatayı tetikliyor olabilir; o istek incelenmeli.", "If it's always the same request, what we send may trigger it; check that request."] };
}
