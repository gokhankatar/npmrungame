# npmrungame Connector

Windows masaüstü uygulaması. Epic ve/veya Nintendo oynama verisini **kullanıcının kendi bilgisayarından** okuyup
npmrungame hesabına gönderir. Aynı kurulumda her iki platform da eşleşebilir. Sunucu: `/api/companion/*`.

## Akış
1. Sitede **Platformlar → Epic** veya **Nintendo → Bağla** → eşleştirme kodu.
2. `npmrungame://pair?code=…&server=…` Connector’ı açar.
3. Onay → ilgili platform slot’una cihaz belirteci yazılır.
4. **Epic:** Legendary ile Epic giriş sayfası → kütüphane + başarımlar + süre.
5. **Nintendo:** Nintendo Account PKCE (ZNEJ) → play history (oyun + dakika). Başarım yok.
6. İlk senkron; sonra günde bir (tepsi) her bağlı platform için yenilenir.

## Gizlilik
- Epic / Nintendo parolası, çerezi sunucuya gönderilmez. Cihaz belirteci ve Nintendo session token Windows DPAPI (`safeStorage`) ile şifrelenir.
- Legendary yalnızca bu uygulamanın veri klasörünü kullanır (`LEGENDARY_CONFIG_PATH`).
- Nintendo session token yalnızca yerelde; sunucuya yalnızca normalize oyun kayıtları gider.
- Yalnızca okuma; Epic/Nintendo’ya yazma yok. Gizli Nintendo başlıkları okunmaz.

## Geliştirme
```powershell
cd connector
npm install
npm run fetch-legendary   # bin/legendary.exe (SHA-256 doğrulamalı)
npm start                 # geliştirme (yerel sunucu http://localhost:4000 izinli)
npm test                  # saf yardımcıların testleri
npm run dist              # dist/ altında Windows kurulum dosyası
```

Derin bağlantıyı elle denemek: `node_modules\electron\dist\electron.exe . "npmrungame://pair?code=KOD&server=http%3A%2F%2Flocalhost%3A4000"`

## Yayın
`git tag v0.1.0 && git push origin v0.1.0` → `.github/workflows/connector-release.yml` kurulum dosyasını GitHub Releases'a yükler;
uygulama `electron-updater` ile kendini günceller. Kod imzalama sertifikası alınana kadar Windows SmartScreen "bilinmeyen yayıncı" uyarısı gösterir.
