# Platform entegrasyonları

npmrungame panelinde oyuncu platform hesaplarını bağlama ve canlı durum gösterme hedefleri.

## Öncelik sırası

1. **Steam** — OpenID bağlama + Web API — **aktif**
2. **PlayStation (PSN)** — `psn-api` + NPSSO — **aktif (MVP)** · [`playstation.md`](./playstation.md)
3. **Epic Games** — resmi kütüphane API’si yok; hedefler [`epic-games.md`](./epic-games.md)
4. **Nintendo** — resmi tüketici API’si yok; hedefler [`nintendo.md`](./nintendo.md)

## Dokümanlar

| Dosya | Durum |
|-------|--------|
| [steam.md](./steam.md) | Hub MVP ✅ · light pane fix (Kütüphane/Başarımlar) |
| [playstation.md](./playstation.md) | NPSSO bağlama + kupalar / oynananlar MVP ✅ |
| [epic-games.md](./epic-games.md) | Hedef / araştırma |
| [nintendo.md](./nintendo.md) | Hedef / araştırma |
| [infra-cache-queue.md](./infra-cache-queue.md) | Cache / kuyruk / Redis / Docker — **plan** |
| [scaling-architecture.md](./scaling-architecture.md) | **ÖNEMLİ** · yüzlerce kullanıcı / VPS vs kuyruk / Keşfet okuma modeli |

## Ortak ilkeler

- Kullanıcı paneli: **Hesap → Bağlı platformlar** üzerinden bağlar/kaldırır.
- Owner paneli: **Oyuncular** sayfasında bağlı platform rozeti + canlı durum (mümkünse).
- Gizli / private profillerde net empty state; sessizce boş bırakma.
- Masaüstü (Electron/Tauri) aynı API sözleşmesini paylaşır; platform bağlama web’de doğrulanır, masaüstü sonra paketler.

## Ortam değişkenleri

```env
STEAM_WEB_API_KEY=
```

Epic / Nintendo için henüz env anahtarı yok. PSN: kullanıcı NPSSO’su (sunucuda saklanmaz; access/refresh token user doc’ta).

| [integrations/provider-evidence.md](./integrations/provider-evidence.md) | Epic/Nintendo kanıt durumu + manuel içe aktarma |
