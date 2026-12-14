# Epic'ten izin başvurusu (kullanıcı hesabına dokunmayan başarım yolu)

Amaç: kullanıcının Epic hesabıyla yalnızca "temel profil" iznine onay vererek bağlanması; başarımların kullanıcının
**herkese açık profilinden** sunucumuzda okunması. Süre Epic'te hiçbir resmi/herkese açık yoldan yok.

## Neden izin lazım
- Resmi Epic OAuth yalnızca kimlik (accountId) verir: `basic_profile`, `friends_list`, `presence`, `country`.
- Başarımlar Epic'in web sitesi GraphQL'inde duruyor; kimlik doğrulamasız sunucu isteklerine Cloudflare doğrulaması çıkıyor
  (2026-12-14 denemesi, `docs/integrations/provider-evidence.md` §7). Bu doğrulamayı aşmayacağız.

## Adımlar (senin yapacakların)
1. https://dev.epicgames.com/portal adresinde geliştirici hesabı/organizasyon oluştur.
2. Bir Product aç → **Epic Account Services** → bir uygulama oluştur.
3. İzinler: yalnızca **Basic Profile**.
4. Redirect URL: `https://<alan-adın>/api/epic/oauth/callback` (yerelde `http://localhost:4000/...` de eklenebilir).
5. Marka incelemesini (brand review) gönder: uygulama adı, logo, gizlilik politikası, kullanım amacı.
6. Aşağıdaki mesajı Epic Developer Community/Support üzerinden gönder (özel destek talebi).

## Mesaj taslağı (EN)
> Hello, I run npmrungame, a player-profile site where users voluntarily link their gaming accounts (Xbox, PlayStation) to
> show their own achievements. For Epic we would like users to sign in with Epic Account Services (basic_profile only) and
> display the achievements the user has made **public** on their Epic profile. We found no official API for achievements
> (confirmed in the developer forum) and requests to the store GraphQL from our server receive a Cloudflare challenge, which
> we will not bypass. Is there an approved way for a registered application to read a consenting user's public achievements
> (API access, allow-listing, or a partnership channel)? We do not need passwords, tokens beyond basic_profile, library
> or playtime. We will respect rate limits and let users disconnect and delete their data at any time.

## Sonuç gelene kadar
- Companion yolu "gelişmiş/uyarılı" olarak kalır (Epic şartlarında gri alan, ban bildirimi bulunamadı, risk sıfır değil).
- Onay gelirse yapılacak: OAuth start/callback (state = tek kullanımlık, Firestore'da TTL), token saklamadan yalnızca
  `account_id` bağlantısı, herkese açık profil okuma adaptörü (fixture + canlı doğrulama), gizlilik "Herkese açık" uyarısı.
