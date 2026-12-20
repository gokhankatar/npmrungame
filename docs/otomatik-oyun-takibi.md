# Otomatik oyun takibi

**Durum:** Canlıda · 2026-12-18

"Şu an oynadıklarım", "Bitirdiklerim" ve "Bu yıl bitirdiklerim" listeleri bağlı platformlardan otomatik dolar. Radar elle kalır.

## Nasıl çalışır

Ayrı bir zamanlayıcı yok. Takip, Keşfet başarım cron'unun (QStash, ~5 dk) içinde çalışır; ayrıntı için [discover-cron.md](./discover-cron.md).

Her oyuncuya en fazla 15 dakikada bir bakılır (`TRACK_EVERY_MS`):

1. **Süreler toplanır.** Cron'un zaten yaptığı isteklerden gelir: Steam son oynananlar, Xbox başlık geçmişi. PlayStation'da +1 istek atılır (oynananlar). Epic ve Nintendo için Firestore'da son 3 günde oynananlar sorgulanır.
2. **Önceki ölçümle karşılaştırılır.** Süresi en az 10 dakika artan oyun "aktif" sayılır. İlk ölçümde yalnızca son 48 saatte oynananlar ya da o an Steam'de açık olan oyun aktif sayılır.
3. **Ekleme.** Aktif oyun Şu an oynadıklarım'da ve Bitirdiklerim'de yoksa eklenir. Tek turda en fazla 3 oyun eklenir.
4. **Bitirme.** Listedeki aktif oyunun süresi ana hikâye ortalamasına ulaşırsa (en az 2 oyuncu verisiyle) ya da tüm başarımları alınmışsa oyun Bitirdiklerim'e ve Bu yıl'a eklenir. Şu an oynadıklarım'da kalır.

Hiçbir şey silinmez. Boştaki oyuncu için liste okunmaz.

## Çift kayıt koruması

Otomatik kayıtlar sabit kimlikle yazılır (`apps/web/app/utils/games/autoListId.ts`):

- Bitirme: `auto_<IGDB kimliği>` ya da `auto_steam_<appId>` (listedeki oyunun anahtarı).
- Steam'den ekleme: `auto_steam_<appId>`, diğer platformlar: `auto_<IGDB kimliği>`.

Sunucu bu kimlikle "belge yoksa yaz" (`mustNotExist`) yapar. Sayfa tarafı (`addListOnce`, `apps/web/app/utils/games/listDupes.ts`) aynı kimliği transaction içinde kullanır. Cron ile sayfa aynı anda yazsa bile ikinci yazma reddedilir.

## Eşleştirme

- **Steam:** IGDB'ye kimlikle eşlenir (`igdb_steam_map`).
- **PSN / Xbox / Epic / Nintendo:** Yalnızca normalize edilmiş ad birebir aynıysa eşleşir (`igdb_name_map`). Ana oyun, porta tercih edilir. Emin olunamazsa oyun eklenmez.
- Bitirme süreleri: IGDB `game_time_to_beats`, kalıcı önbellek (`igdb_ttb`), port ise ana oyunun süresi.

## Dosyalar

| Dosya | Görev |
|---|---|
| `apps/web/server/utils/modules/library/playTracking.ts` | Takip mantığı (aktif oyun, ekleme, bitirme) |
| `apps/web/server/utils/modules/discover/discoverAchievementCron.ts` | Cron; takibi oyuncu başına çağırır, ölçümü `discover_scan_state/{uid}.track` alanında tutar |
| `apps/web/server/utils/modules/library/timeToBeat.ts` | IGDB süreleri, Steam / ad eşleştirmesi, kart verisi |
| `apps/web/server/utils/integrations/igdb/igdbNamePick.ts` | Ad → IGDB seçimi (saf, test edilebilir) |
| `apps/web/app/components/user/User_Current_Games.vue` | Sayfa açıkken anlık otomatik bitirme |

## İzleme

Cron her çalıştırmada `ops/discover_ach_cron.lastStats` alanına `tracked`, `autoAdded` ve `autoCompleted` sayılarını yazar; hatalar `lastErrors` alanına `track:` önekiyle düşer.

## Sonraki adımlar

- Keşfet gönderileri: "%90'ı geçti" ve "bitirdi" (aşama başına bir kez, yalnızca etkinliği herkese açık oyuncular).
- Bitirdiklerim'den "Bitirmedim, geri al".
- Bitiş başarımı (finale) listesi: "süre + başarım" ayarı için.

## Bitiş başarımı

Ayarlarda "Oyun sürelerim + başarımlarımı esas al" seçiliyse, oyunun bitiş başarımı bilindiğinde karar odur; bilinmiyorsa ana hikâye süresi. Tüm başarımlar alındıysa oyun her durumda bitmiş sayılır.

- **Nasıl bulunuyor:** `apps/web/server/utils/modules/achievements/finaleAchievement.ts`, oyunun başarım listesini bir kez iki Gemini modeline sorar, sonuçları birleştirir ve saklar (`finale:v3:<platform>:<kimlik>`). Emin olunmayan ya da sonu olmayan oyunda liste boştur.
- **Nadir sonlar:** seçilenlerin hepsi oyuncuların %8'inden azında varsa, alınmış olması bitirme sayılır, alınmamış olması sayılmaz (süreye bakılır).
- **Oyuncunun durumu:** `apps/web/server/utils/modules/achievements/finaleCheck.ts` (Steam, PlayStation, Xbox). Epic ve Nintendo'da hep süre.
- **Tarih:** `completed_at`, başarımın alındığı gündür; bu yıl değilse "Bu yıl bitirdiklerim"e yazılmaz.
- **Kullanan yerler:** takip cron'u, Şu an oynadıklarım sayfası, "Bu oyunları bitirmiş olabilirsin" ve Ne oynasam.
