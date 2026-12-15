# Nintendo — hedefler

## Amaç

Oyuncunun Nintendo Switch / Switch 2 oynama geçmişini panele bağlamak (oyun listesi + süreler).

## Kullanıcı hikâyeleri

- Oyuncu Platformlar → Nintendo’dan Connector ile hesabını bağlar.
- Connector, Nintendo Account oturumunu yalnızca bu bilgisayarda tutar; Play Activity (ZNEJ) okur.
- Özet’te Nintendo kartı (oyun sayısı + toplam saat) görünür.
- Başarımlar yoktur (Nintendo genel API sunmaz).

## Teknik

- Resmi tüketici kütüphane API’si yok.
- Yol: **Electron Connector + ZNEJ** (`app-api.znej.nintendo.com` play_histories). Coral / f-token yok.
- Session token DPAPI ile Connector `userData` içinde; sunucuya gönderilmez.
- Sunucu yükü: `format: nintendo_play_history` → `shared/platforms/nintendo.ts`.
- CSV/JSON içe aktarma yedek kalır.

## MVP kriterleri

- [x] Connector Nintendo eşleştirme + Account girişi + senkron
- [x] Panel `/dashboard/platforms/nintendo` (PlatformImportPanel)
- [x] Özet Nintendo kartı
- [x] “Başarım yok” / gizlilik notu
- [ ] Canlı hesap doğrulaması (sahip hesabıyla Connector’da)

## Out of scope

- Coral arkadaş / presence / attestation
- eShop kütüphane değeri
- Native başarımlar
- Sunucudan doğrudan Nintendo OAuth

## Güncel durum (2026-12-15)

Connector çok platformlu (Epic + Nintendo aynı kurulumda). Ayrıntı: [integrations/provider-evidence.md](./integrations/provider-evidence.md).
