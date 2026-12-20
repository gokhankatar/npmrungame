# npmrungame masaüstü uygulaması

Windows uygulaması (Electron). Siteyi kendi penceresinde açar; Epic ve Nintendo verisini **kullanıcının kendi
bilgisayarından** okuyup hesabına gönderir. Eski adı npmrungame Connector.

## Neler yapar
- **Site penceresi:** giriş bir kez yapılır, açık kalır. Yalnız kendi sitemiz ve platform giriş sayfaları içeride açılır, diğer bağlantılar tarayıcıda.
- **Google ile giriş:** kullanıcının tarayıcısında `/uygulama-giris` açılır, onaylayınca `npmrungame://login?code=…` ile uygulamaya döner. Kod tek kullanımlıktır ve yalnız isteği başlatan uygulamada geçerlidir.
- **PlayStation:** Sony'nin giriş sayfasını açar, bağlantı kodunu (NPSSO) kendisi alır.
- **Epic ve Nintendo:** sitede **Bağla** → `npmrungame://pair?code=…&server=…` → onay → eşitleme. Günde bir yenilenir; Epic oyunu kapanınca yaklaşık bir dakika sonra da eşitlenir.
- **Bildirim, tepsi menüsü, Windows ile başlama, kendini güncelleme.**
- Google Analytics uygulamada çalışmaz, çerez kutusu da çıkmaz.

## Dosyalar
| Dosya | İş |
|---|---|
| `src/main.js` | Başlangıç, tepsi, derin bağlantılar, eşitleme zamanlaması |
| `src/site.js`, `src/sitePreload.js` | Site penceresi ve siteye açılan köprü (`window.npmrungameDesktop`) |
| `src/splash.js`, `src/ui/splash.*` | Açılış ve güncelleme ekranı (görseller IGDB'den gelir, dosyaya gömülmez) |
| `src/oldShortcut.js` | Tarayıcıdan eklenmiş eski kısayolu bulur, sorup tarayıcıya kaldırtır |
| `src/badge.js` | Okunmamış mesaj olunca simgelere kırmızı nokta |
| `src/psn.js` | PlayStation giriş penceresi |
| `src/epicWatch.js` | Epic oyunu kapandı mı |
| `src/core.js`, `src/nintendo.js`, `src/localAgent.js` | Epic / Nintendo eşitleme |
| `src/pure.js` | Testli saf yardımcılar |

Köprünün site tarafı: `apps/web/app/utils/desktop/desktopApp.ts`. Eski uygulama sürümleri kullanımda kalabileceği için köprüden bir şey silme.

## Gizlilik
- Parolalar ve çerezler sunucumuza gitmez. Cihaz belirteci ve Nintendo oturum belirteci Windows DPAPI (`safeStorage`) ile şifrelenir.
- Epic ve Nintendo yalnızca okunur. Legendary yalnız uygulamanın veri klasörünü kullanır.

## Geliştirme
```powershell
cd apps/desktop
npm install
npm run fetch-legendary   # bin/legendary.exe (SHA-256 doğrulamalı)
npm start
npm test
npm run dist              # dist/npmrungame-Setup.exe
```

Yalnız geliştirmede: `NPMRUNGAME_URL` (ör. `http://localhost:4100`) ve `NPMRUNGAME_DATA_DIR` (ayrı veri klasörü).

## Yayın
İndirme sayfası: `/indir`. 1.0.0 yayımlanana kadar "Çok yakında" gösterir.

`v1.0.0` gibi bir etiket push edilince `.github/workflows/desktop-release.yml` kurulum dosyasını GitHub Releases'a yükler,
kurulu uygulamalar kendini günceller. `package.json` ve `package-lock.json` sürümü etiketle aynı olmalı.

`appId` (`com.npmrungame.connector`) ve veri klasörü (`%APPDATA%/npmrungame-connector`) **değişmemeli**; değişirse eski
Connector kullanıcıları güncelleme alamaz ve bağlantıları kopar.

Kod imzalama sertifikası alınana kadar Windows "bilinmeyen yayıncı" uyarısı gösterebilir.
