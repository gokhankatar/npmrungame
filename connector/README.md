# npmrungame Connector

Windows masaüstü uygulaması. Epic kütüphanesini, başarımlarını ve oyun sürelerini **kullanıcının kendi bilgisayarından** okuyup
npmrungame hesabına gönderir. Sunucu tarafı mevcut `/api/companion/*` uçlarıdır (eşleştirme → cihaz belirteci → senkron).

## Akış
1. Sitede **Platformlar → Epic Games → Bağla** → eşleştirme kodu üretilir.
2. **Connector uygulamasını aç** butonu `npmrungame://pair?code=…&server=…` derin bağlantısını açar.
3. Uygulama kodu ve sunucuyu doğrular (yalnızca `https://www.npmrungame.com`; yerel adres yalnızca geliştirmede) ve kullanıcıdan onay ister.
4. Kullanıcı Epic'in **kendi giriş sayfasında** (ayrı, kalıcı olmayan oturum) giriş yapar; uygulama tek kullanımlık kodu yalnızca yerelde Legendary'ye verir.
5. İlk senkron çalışır, sonra günde bir kez arka planda (tepside) yenilenir.

## Gizlilik
- Epic parolası, çerezi, belirteci sunucuya gönderilmez ve yazılmaz. Cihaz belirteci Windows DPAPI ile şifreli saklanır (`safeStorage`).
- Legendary yalnızca bu uygulamanın veri klasörünü kullanır (`LEGENDARY_CONFIG_PATH`); kullanıcının kendi Legendary kurulumuna dokunulmaz.
- Yalnızca okuma yapılır; Epic'e yazma isteği yoktur.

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
