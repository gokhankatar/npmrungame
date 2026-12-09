# PlayStation (PSN) — entegrasyon

## Amaç

Oyuncunun PSN hesabını panele bağlamak; oynanan oyunlar ve kupa (trophy) ilerlemesini göstermek.

## Durum (2026-03-09)

MVP **bağlı**: NPSSO → `psn-api` access/refresh token; hub’da kupalar + oynananlar; oyun detayında trophy listesi.

## Kullanıcı hikayeleri

- Oyuncu **Hesap → PlayStation**’dan NPSSO yapıştırarak bağlar / kaldırır.
- **Platformlar → PlayStation** hub’ında kupa listesi ve son oynananlar.
- Oyuna tıklayınca kazanılan / eksik kupalar.

## Teknik

Sony tüketici OAuth sunmuyor. Resmi olmayan ama yaygın [`psn-api`](https://www.npmjs.com/package/psn-api) kullanılır:

1. Kullanıcı playstation.com’da oturum açar
2. Aynı tarayıcıda `https://ca.account.sony.com/api/v1/ssocookie` → `{ "npsso": "..." }`
3. Client NPSSO’yu **yalnızca bir kez** `/api/psn/link`’e gönderir
4. Sunucu access + refresh token üretir; **NPSSO saklanmaz**
5. Token’lar `registered_users` üzerinde (YouTube modeli):
   - `psnOnlineId`, `psnAccountId`, `psnAvatarUrl`, `psnIsPlus`
   - `psnTrophyLevel`, `psnTrophyProgress`, `psnEarnedTrophies`
   - `psnAccessToken`, `psnRefreshToken`, `psnTokenExpiresAt`, …

### API

| Route | Ne yapar |
| --- | --- |
| `POST /api/psn/link` | NPSSO → token + profil |
| `POST /api/psn/titles` | `getUserTitles` (kupa progress) |
| `POST /api/psn/played` | `getUserPlayedGames` |
| `POST /api/psn/title-trophies` | Başlık kupaları + earned |

### UI

- Hesap: [`app/pages/dashboard/account.vue`](../app/pages/dashboard/account.vue)
- Hub: [`app/pages/dashboard/platforms/playstation/index.vue`](../app/pages/dashboard/platforms/playstation/index.vue)
- Oyun: [`.../playstation/games/[npCommunicationId].vue`](../app/pages/dashboard/platforms/playstation/games/[npCommunicationId].vue)
- Auth helper: [`app/composables/usePsnAuth.ts`](../app/composables/usePsnAuth.ts)
- Server: [`server/utils/psnApi.ts`](../server/utils/psnApi.ts)

## UX notu

Kullanıcıya **NPSSO / ssocookie** demiyoruz. Hesap’ta 3 adımlı sihirbaz:
1. PlayStation’da oturum aç  
2. “Bağlantı kodunu aç” (arka planda ssocookie)  
3. Yapıştır → JSON veya ham kod ayıklanır  

**Neden tek tık OAuth yok?** Sony tüketici panelleri için resmi OAuth vermiyor; tarayıcı CORS’u ile başka siteden cookie okunamaz. Masaüstü uygulama ileride cookie’yi lokal okuyabilir (ayrı plan).

## Riskler / gizlilik

- Gayriresmi API → Sony ToS / token kırılma riski
- Bağlantı kodu (NPSSO) ≈ şifre; sunucuda tutulmaz, bir kez exchange
- Kullanıcı istediği an bağlantıyı kaldırır

## Oyuncu kartı (PNG)

Hub’da **Oyuncu kartı hazırla** / özet’te **Yıl kartı**:
- Bu yıl saat + oyun + (PSN) tarihli kupalar
- 0–100 skor: **250+ saat → en az 80**; kalan 20 oyun/kupa/platin
- S/A/B/C/D notu → paylaşılabilir PNG

Saat yine lifetime-on-touched-titles tahmini (Sony/Steam yıllık saat vermiyor).

## Bilinçli ertelenen

- Owner Oyuncular’da PSN rozeti / canlı presence
- Panel listelerine “PSN’den ekle” (Steam suggest benzeri)
- Trophy rarity global stats paneli
- Public profilde PSN vitrini

## Masaüstü notu

PSN verisi bulutta; masaüstü ekstra avantaj sağlamaz.
