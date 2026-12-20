# Keşfet başarım taraması (cron) — nasıl çalışır, nasıl kurulur

Keşfet → Akış'taki "X oyununda şu başarımı kazandı" kartları `registered_users/{uid}.recentAchievements`
alanından okunur (`/api/discover/home`, Redis 75 sn). Bu alanı üç yer doldurur:

| Kaynak | Platform | Ne zaman |
| --- | --- | --- |
| **Cron** `POST /api/cron/discover-achievements` | Steam, PSN, Xbox | QStash ile 5 dk'da bir |
| **Connector** gönderimi `POST /api/companion/snapshots` | Epic | Connector senkronu bitince (PC açıkken ~20 dk'da bir) |
| Panel (istemci) | hepsi | Oyuncu kendi panelini açınca (cooldown'lu) |

Hedef gecikme: Steam/PSN/Xbox **~5–10 dk**, Epic **Connector senkronundan hemen sonra**.

## Cron: "değişen önce" taraması

Kod: `apps/web/server/utils/modules/discover/discoverAchievementCron.ts`

Her çalıştırma (bütçe `DISCOVER_CRON_BUDGET_MS`, varsayılan 40 sn):

1. **Kilit** — `ops/discover_ach_cron.lockUntil` (Firestore ön koşullu yazım). Üst üste tetiklenirse ikincisi `skipped: "locked"` döner.
2. **Sıra** — platformu bağlı oyuncular, en uzun süredir yoklanmayan önce. Son 3 dk'da yoklanan atlanır.
3. **Ucuz yoklama** (oyuncu başına platform başına 1 istek, 4 oyuncu paralel):
   - Steam: `GetRecentlyPlayedGames` → oyun başı `playtime_forever`
   - PSN: `trophyTitles` (ilk 10) → başlık başı `lastUpdatedDateTime` (kupa kazanınca değişir)
   - Xbox: `titleHistory` (ilk 10) → başlık başı `başarım sayısı|lastPlayed`
4. **Derin tarama** yalnız parmak izi değişen başlıklarda (oyuncu+platform başına ≤ 6).
   - Steam'de **şu an oynanan oyun** her turda taranır (`GetPlayerSummaries`, 100 oyuncu/istek) — oynama süresi oturum bitene kadar güncellenmeyebilir.
   - **Yedek:** 6 saatte bir pencere (son 4 gün) içindeki tüm başlıklar zorla taranır.
5. Tek commit: `recentAchievements` + yenilenen token'lar + `discover_scan_state/{uid}`.
6. Yeni başarım yazıldıysa `discover:home:v1` cache'i silinir.

Durum ve hatalar:

- `ops/discover_ach_cron` → `lastRunAt`, `lastStats` (eligible, probed, **pending**, deepTitles, newAchievements, platformErrors, durationMs), `lastErrors`
- `discover_scan_state/{uid}` → `probeAt`, `deepAt`, `fp`, `errors` (ör. ölü PSN token'ı burada görünür). Bu koleksiyon güvenlik kurallarında tanımlı değil → istemciye kapalı.

**`lastStats.pending` sürekli > 0 ise** bütçe oyuncu sayısına yetmiyor demektir: QStash aralığını kısalt
(ör. 3 dk) veya Faz 2'ye (parçalı job) geç.

## Kurulum: Upstash QStash (Vercel Hobby için)

Vercel Hobby'de cron günde 1 kez çalışabildiği için zamanlayıcı QStash'tir (Upstash hesabı zaten var).
Uç nokta POST kabul eder ve `Authorization: Bearer <CRON_SECRET>` bekler.

1. Vercel → Project → Settings → Environment Variables: `CRON_SECRET` tanımlı olsun (uzun rastgele bir değer). Değiştirdiysen yeniden deploy et.
2. [console.upstash.com](https://console.upstash.com) → **QStash** → **Schedules** → **Create Schedule**
   - **Destination:** `https://www.npmrungame.com/api/cron/discover-achievements`
   - **Cron:** `*/5 * * * *`
   - **Method:** `POST`
   - **Headers:** `Upstash-Forward-Authorization: Bearer <CRON_SECRET>`
     (QStash `Upstash-Forward-` önekli başlığı önekini silip hedefe iletir → uç noktaya `Authorization` olarak gelir)
   - **Retries:** 0 veya 1 (kilit çift çalışmayı zaten engeller; bir sonraki tur 5 dk sonra)
   - **Timeout:** 60s
3. Schedule'ı oluşturduktan sonra QStash → **Logs**'ta ilk çağrının `200` döndüğünü gör.
4. Firestore → `ops/discover_ach_cron` → `lastRunAt` her 5 dk güncelleniyor olmalı.

Kota: 5 dk aralık = günde 288 mesaj (QStash ücretsiz katman yeter).

Elle tetikleme (test):

```bash
curl -X POST "https://www.npmrungame.com/api/cron/discover-achievements" \
  -H "Authorization: Bearer $CRON_SECRET"
```

## Sıralama puanı cron'u (v4, tüm zamanlar)

Kod: `apps/web/server/utils/modules/ranking/rankRecomputeCron.ts`, uç nokta `POST /api/cron/rank-recompute`.
Formül: `apps/web/app/utils/ranking/rankScore.ts` (platin 100 · saat 15×√saat · çeşitlilik), istemciyle aynı.

- Platform hesabı bağlı her oyuncunun puanı **2 saatte bir** (`RANK_EVERY_MS`) sunucuda yeniden hesaplanır — oyuncunun paneli açması gerekmez.
- Oyuncu kendi panelinden hesapladıysa (son 2 sa) atlanır. Kendi hesabı Keşfet'e en geç 75 sn'de (home cache) düşer.
- Steam başarımları oyun başına sorulduğu için oyun başı sonuç `rank_scan_state/{uid}.steam` içinde saklanır; yalnız oynama süresi değişen oyun yeniden sorulur.
- Epic/Nintendo: `platform_connections.generation` değişmedikçe oyun listesi yeniden okunmaz.
- Bir platforma ulaşılamazsa puan **yazılmaz** (eskisi kalır); hata `rank_scan_state/{uid}.errors` ve `ops/rank_cron.lastErrors`'ta.
- Durum: `ops/rank_cron` → `lastRunAt`, `lastStats` (eligible, due, computed, **pending**, incomplete).

QStash'te **ikinci** schedule:

- **Destination:** `https://www.npmrungame.com/api/cron/rank-recompute`
- **Cron:** `*/15 * * * *` · **Method:** `POST` · **Timeout:** 60s · **Retries:** 0
- **Headers:** `Upstash-Forward-Authorization: Bearer <CRON_SECRET>`

## Epic (Connector)

Kod: `apps/connector/src/core.js` (`syncEpic`), `apps/connector/src/pure.js` (`planEpicAchievementScan`),
sunucu: `apps/web/server/utils/modules/connector/companion.ts` (`publishEpicFeed`).

- Legendary her oyun için ayrı süreç açar (~3-4 sn/oyun). Eskiden her senkronda tüm kütüphane taranıyordu (230 oyun ≈ 15 dk).
- Şimdi: oynama süresi (tek istek) değişen / hiç taranmamış / süresi dolmuş oyunlar taranır, gerisi
  yerel önbellekten (`%APPDATA%/.../epic-ach-cache.json`). Tipik senkron: birkaç oyun, saniyeler.
- 12'den fazla oyun taranacaksa (ilk bağlantı) önce kütüphane gönderilir, başarımlar arkadan ikinci gönderimle.
- 3 paralel Legendary süreci; hatalar çoğalırsa hatalılar bir kez sırayla yeniden denenir.
- Değişiklik yoksa gönderim atlanır (Firestore yazma maliyeti), ama en az 6 saatte bir gönderilir.
- Sunucu, gönderimdeki son 4 gün içi açılan başarımları `recentAchievements`'a birleştirir.
  Epic `gameId` = kalıcı `externalGameId` (belge id'si her senkronda değişir).
- Epic oynama süresi oyun kapanınca güncellenir → oturum sırasında kazanılan başarım, oyun kapandıktan sonraki ilk senkronda gelir.
