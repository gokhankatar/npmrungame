# Epic senkronu: nasıl çalışıyor, tek tıkla hazır hale nasıl getireceğiz

Durum (2026-12-14): kütüphane + kapak + başarımlar + toplam oynama süresi tek cihazda uçtan uca çalışıyor.
Hedef: kullanıcı "Epic hesabını bağla"ya basar, izin verir; gerisini biz hallederiz, senkron hazır gelir.

## 1. Bugünkü akış

1. Panelde **Epic hesabını bağla** → sunucu tek kullanımlık eşleştirme kodu üretir (`POST /api/companion/pair`).
2. Kullanıcının bilgisayarında companion çalışır:
   `node npmrungame-companion.mjs setup epic --server <site> --code <KOD>`
   - Legendary yoksa kurulur; `legendary auth` ile **kullanıcı kendisi** Epic'e giriş yapar (şifre/kod bize gelmez).
   - Kod, cihaz token'ıyla değiştirilir (`companion_pairs` → `companion_devices`); token yalnızca hash olarak saklanır.
   - İlk senkron yapılır, günlük zamanlanmış görev kurulur (Windows `schtasks`).
3. Her senkronda companion (kullanıcının makinesinde) şunları okur:
   - `legendary list --json` → kütüphane + kapak görselleri
   - `legendary achievements <app> --json` → oyun başına başarım (600 ms aralıkla)
   - **Oynama süresi**: Epic'in kendi kütüphane servisi (bkz. §2)
4. Küçük, normalize edilmiş yük `POST /api/companion/snapshots` (≤ ~3.8 MB, `Idempotency-Key`'li) ile gider.
5. Sunucu veriyi kendisi yeniden normalleştirir (`shared/platforms/ingest.ts`; cihazın "doğrulandı" iddiası kabul edilmez)
   ve atomik yayımlar: `syncId` dokümanları → `platform_connections.publishedSyncId` güncellenir → eski syncId'ler silinir.
6. UI yalnızca `syncId === publishedSyncId` olan dokümanları gösterir (`EpicLibraryHub`, `epic/games/[id]`).

## 2. Oynama süresi nasıl alınıyor

- Uç: `GET https://library-service.live.use1a.on.epicgames.com/library/api/public/playtime/account/{accountId}/all`
  (`Authorization: bearer <access_token>`). Cevap: `[{ accountId, artifactId, totalTime }]` (saniye).
- `artifactId` = Legendary `app_name`; kütüphane kayıtlarıyla bu şekilde eşleşir. Hiç oynanmayan oyunun kaydı yoktur
  (UI'da süre gizli kalır; "0 saat" diye gösterilmez).
- Belgelenmemiş ama launcher'ın kendi uçtur; Playnite Epic eklentisi, Obelisk ve Heroic (PR #6249) da okur.
- Belirteç: `legendary get-token --bearer --json` çıktısından **yalnızca bellekte**, tek GET için kullanılır.
  Yazılmaz, loglanmaz, sunucuya gönderilmez. Biz hiçbir zaman `PUT .../bulk` (süre yazma) çağırmayız.
- Son oynama tarihi bu uçta yok; Epic hiçbir yerde vermiyor. UI'da yalnızca veri varsa gösterilir.
- Kapatma: `--no-playtime`. Yedek: Playnite yerel sayacı (`--playtime-file`), `playnite_local` etiketli.
- Sunucu tarafı: `playtimeSource: "provider"` kabul edilir; `last_played` bu kaynakta yok sayılır;
  capabilities → `playtime: known`, `lastPlayed: unsupported`.

## 3. Veri durumu

| Veri | Durum |
| --- | --- |
| Kütüphane + kapak | Var (yalnızca epicgames/unrealengine/epicgames.dev host'ları) |
| Başarımlar (ad, açıklama, XP, nadirlik, tarih, ikon) | Var; Epic'te başarımı olmayan oyunlar "Epic'te başarım sistemi yok" (başarımlar Steam/PSN/Rockstar'da olabilir) |
| Toplam oynama süresi | Var (Epic launcher servisi); oynanmamış oyunda yok |
| Son oynama tarihi | Epic vermiyor; UI'da gizli (Playnite varsa `playnite_local`) |

## 4. Bilinen sınırlar / riskler

- Terminalde bir kez kurulum gerekiyor → ölçeklenmez (tek tıkla çözümün sebebi).
- Legendary + launcher servis uçları üçüncü taraf/belgesiz: ban riski düşük (yalnızca okuma) ama sıfır değil (EULA). Kullanıcıya açıkça söylenir.
- Sunucu tarafından Epic girişi yapılamaz (launcher taklidi = kural dışı). Resmî OAuth kütüphane/başarım/süre vermiyor.
- Epic mağaza GraphQL'i Cloudflare ile korunuyor; atlatılmaz.

## 5. Tek tıkla hazır hale getirme planı

Kullanıcı deneyimi: **Epic hesabını bağla** → izin ekranı → (Epic giriş penceresi) → "Hazır" → veriler dolu; sonra arka planda yenilenir.

Gerekenler:

1. **Masaüstü Connector (Electron/Tauri)**
   - `npmrungame://pair?code=…` deep link ile siteden açılır; kodu kullanıcı görmez/yazmaz.
   - Legendary ikilisi uygulamayla birlikte gelir (pip/Python gerekmez).
   - **Epic girişi uygulamanın penceresinde** yapılır (kullanıcı şifreyi Epic'in sayfasına yazar; authorizationCode uygulamaya geçer, sohbete/panele kopyalanmaz).
   - İzin ekranı (açık rıza): okunacak veriler (kütüphane, başarım, toplam süre), "yalnızca okuma", risk notu, istediği an iptal.
   - Zamanlanmış arka plan senkronu (günlük + uygulama açılışında), `status`/hata durumunu panele bildirir.
   - Kod imzalama (Windows SmartScreen), otomatik güncelleme, sürüm kanalı.
2. **Sunucu (büyük ölçüde hazır):** eşleştirme, cihaz token'ı, atomik yayın, idempotency, hız sınırı, cihaz iptali. Eklenecek: Connector sürüm/uyumluluk denetimi, "senkron istendi" sinyali (panelden "Şimdi yenile").
3. **Panel:** "Bağla" tek buton; durum (bağlanıyor → ilk senkron → hazır) canlı; Connector yoksa indirme yönlendirmesi; iskelet/boş durumlar hazır.
4. **Epic resmî izin (paralel):** `epic-access-request.md`. Onaylanırsa Connector'a gerek kalmadan OAuth'la bağlanma yolu açılabilir.

Önerilen sıra: (a) tek komutlu paket (Node SEA + gömülü Legendary) → (b) GUI kabuğu + deep link + izin ekranı → (c) imzalama/güncelleme → (d) "Şimdi yenile" sinyali.

## 6. Ne nerede (kod)

- `companion/npmrungame-companion.mjs`: `epicList`, `fetchAchievements`, `fetchEpicPlaytime`, `cmdSync`, `cmdSetup`
- `shared/platforms/ingest.ts`: sunucu normalleştirme (kapak, başarım, süre kaynağı etiketi)
- `shared/platforms/epic.ts`: `assembleEpicLibrary`, `summarizeLegendaryAchievements`, `safeEpicImage`
- `server/utils/companion.ts`, `server/api/companion/*`: yayın, cihazlar, durum
- `app/components/panel/{EpicLibraryHub,PlatformImportPanel,PlatformManage}.vue`, `app/pages/dashboard/platforms/epic/**`
- Kanıtlar/araştırma: `docs/integrations/provider-evidence.md` (§7, §8)
