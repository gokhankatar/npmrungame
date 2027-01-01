# npmrungame — Claude için çalışma notları

Bu dosya her oturumun başında okunur. Proje sahibi: Gökhan (Mac ve Windows makinelerde çalışıyor).

## "claude.md oku, hadi başlayalım" denirse

Sıradaki iş **altyapı taşıması** (Vercel + Firebase → kendi sunucumuz, NestJS + Prisma + PostgreSQL). Doğrudan şunu yap:

1. [`docs/altyapi-tasima-plani.md`](docs/altyapi-tasima-plani.md) dosyasını baştan sona oku.
2. İşaretlenmemiş ilk maddeden devam et; biten maddeyi orada işaretle.

Türkçe altyazı uygulaması ([`docs/turkce-altyazi-mimari.md`](docs/turkce-altyazi-mimari.md)) taşıma bitince.

Genel yapılacaklar listesi: [`docs/TODO.md`](docs/TODO.md).

## İletişim

- Gökhan'la **hep Türkçe ve samimi** konuş ("kanka" tonu). Soruların da Türkçe olsun.
- Teknik terimleri gerektiğinde kısaca açıkla; uzun raporlar yerine net özet.

## Kesin kurallar

- **Push'tan ve sunucuya yüklemeden önce mutlaka sor.** Canlı site 20 Aralık 2026'dan beri **kendi sunucumuzda**; `main`'e push onu güncellemez, yalnızca Vercel'deki yedek kopyayı günceller. Sıra: build → commit → `git pull --rebase` → push → imajı sunucuya yükle (aşağıda) → `/api/health` sürümünü kontrol et.
- `package-lock.json` yalnızca bağımlılık değişince commit'lenir. Windows'ta `npm install`, `node_modules/@sentry/nuxt/node_modules/` altındaki Linux paketlerini kilitten düşürebiliyor; commit'ten önce `git diff` ile bak. iCloud kopyalarını (`* 2.*` dosyaları) alma.
- Yerel site **yerel** PostgreSQL'i kullanır (Docker). `.env`'deki Firebase ve Steam/posta anahtarları ise gerçektir: Firestore'a yazan/silen betik çalıştırma, gerçek adrese posta atma (`SMTP_URL` ile sahte kutu ver), cron'ları lokalde çalıştırma.
- `.env` içeriğini ve gizli anahtarları ekrana yazdırma.
- `firestore.rules` değişirse Gökhan'a söyle; kuralları Firebase konsoluna kendisi yapıştırıyor.
- Güvenlik işlerine (platform token'ları, bildirim kuralları) başlamadan sor.
- Arayüz işlerinde mobil görünümü de kontrol et.

## Proje

- **Monorepo** (npm workspaces): `apps/web` (site), `apps/api` (NestJS api + worker), `packages/db` (Prisma), `packages/shared` (ortak kurallar). `apps/desktop` workspace dışında, kendi `package-lock.json`'ı var.
- **Site:** `apps/web` — Nuxt 4 + Vue 3 + Vuetify + Tailwind 4. Kendi sunucumuzda Docker ile: Caddy + 3 web kopyası + Redis (`docker/compose.prod.yml`, sunucuda `/opt/npmrungame`). Canlı: https://www.npmrungame.com. DNS ve yedek kopya hâlâ Vercel'de, silme.
- **API:** `apps/api` — NestJS 12, Prisma 7 (8 deneme sürümü, yükseltme), BullMQ. Canlıda, dışarıya yalnızca `/ws` açık. Her uç varsayılan olarak giriş ister, herkese açık olan `@Public()` ile işaretlenir.
- **Veri:** PostgreSQL, api üzerinden (kod Firebase'siz; canlı geçişin durumu taşıma planı 3/7'de). Tarayıcıda `apps/web/app/data/docs.ts`, sunucuda `apps/web/server/utils/infra/docStore.ts` (`docGet`, `docList`, `docCommit`…), yetki kuralları `apps/api/src/modules/docs/docs.rules.ts`. Listeler, sohbet ve quiz kendi tablolarında. Önbellek: Redis (`apps/web/server/utils/infra/cache.ts`).
- **Cron:** worker (`apps/api/src/modules/site-cron`) → sitedeki `/api/cron/*`; ör. `apps/web/server/api/cron/discover-achievements.ts` (Keşfet başarımları + otomatik oyun takibi).
- **Gizli üye alanları:** e-posta `users`, telefon ve platform token'ları şifreli `user_secrets` tablosunda; `registered_users` herkese açık, oraya yazılmaz. Sunucuda `getUser` / `listUsers` / `commitUser` (`apps/web/server/utils/modules/users/privateFields.ts`), istemcide `~/utils/auth/privateProfile`.
- **Auth:** kendi oturumumuz (httpOnly çerez + 10 dk'lık jeton). Sunucuda `requireUser(event)` → `apps/web/server/utils/modules/auth/session.ts`; `rateLimit` → `apps/web/server/utils/modules/connector/companionHttp.ts`.
- **Bağlama jetonları:** hesap bağlayana bir kez jeton (`apps/web/app/utils/play-fit/linkTokens.ts` tutarlar, `server/utils/modules/play-fit/linkTokens.ts` verir). Ubisoft'ta en az bir oyun oynanmış olmalı. PSN, Xbox ve YouTube profil alanlarını tarayıcı yazar, kanıt sayılmaz: jetonu yalnızca doğrulanmış bağlantı ucu ya da site sahibinin onayı (`/dashboard/jeton-talepleri`, `linkClaims.ts`) verir.
- **Dış servis hataları:** ayrıntı Redis'te `apierr:v1:<gün>` (kaç kez) ve `apierrts:v1:<gün>` (son an, `ok|` = düzeldi), 9 gün durur; arayüzü Sunucu durumu → Dış servisler. "API hatalarına bak" denirse canlıdaki bu iki kaydı oku (yalnızca okuma). Kayda anahtar, jeton ya da kullanıcı adı yazma (`server/utils/infra/apiErrors.ts`).
- **IGDB:** `apps/web/server/utils/integrations/igdb/igdb.ts`, bitirme süreleri ve eşleştirme `apps/web/server/utils/modules/library/timeToBeat.ts`.
- **Masaüstü uygulaması:** `apps/desktop/` — Windows (Electron). Siteyi kendi penceresinde açar, bildirim gösterir, PlayStation kodunu kendisi alır, Epic + Nintendo verisini ve kurulu Ubisoft oyunlarını kullanıcının PC'sinden okur, Ubisoft süresini kendisi ölçer (öncesi Windows'un UserAssist kaydından), başarımlarını yerel kayıttan alır (`src/ubisoft.js`; adları `ubisoftAchievements.ts` Steam listesinden bulur) (eski adı Connector; `appId` ve veri klasörü aynı kalmalı). Site ile köprü: `apps/web/app/utils/desktop/desktopApp.ts`. Türkçe altyazı bu uygulamaya modül olarak eklenecek. Ayrıntı: `apps/desktop/README.md`.
- **Forum:** `/forum`; kurallar ve sınırlar `apps/api/src/modules/forum`, sayfalar `apps/web/app/pages/forum`. `forum` yetkisi yalnızca bekleyen yazıyı onaylar; gizleme, silme, kilitleme ve şikâyetler site sahibinde.
- **Oyuncuları keşfet:** `/kesfet` altındaki sekmeli oyuncu listesi (`components/discover/DiscoverPlayers.vue`) ve profildeki "Ortak noktalarınız" (`ProfileCommon.vue`). Ortak oyunlar `server/utils/modules/discover/playerDiscover.ts` içinde, taramaların verisinden IGDB kimliğiyle hesaplanır (dizin 30 dk, platforma istek yok); Epic ve Nintendo oyunları girmez.
- **Herkese açık üst menü:** tek yerde, `apps/web/app/components/layout/PublicNavBar.vue` (mobil: `PublicNavMenu.vue`). Sayfaya ayrı menü yazma.
- **Dil (TR/EN):** panel metinleri `tx("anahtar")`, diğer sayfalar `tt("Türkçe metin")` (`apps/web/app/utils/tt.ts`); İngilizcesi `utils/i18n/en.ts` sözlüğüne eklenir. Veritabanına yazılan metne `tt` koyma, gösterirken çevir. Sunucunun kullandığı `app/utils` dosyalarında `tt` yok.
- **İkonlar:** MDI 5.x (yeni ikon kullanmadan önce adın bu sürümde olduğunu kontrol et).

## Komutlar

- Geliştirme: kökte `npm run dev` (port 4000; `.env` kökte durur)
- Build: kökte `npm run build`. Bellek yetmezse PowerShell'de `$env:NODE_OPTIONS="--max-old-space-size=4096"`. Sentry yüklemesini atlamak için `SENTRY_AUTH_TOKEN` boş olsun.
- API testi: `npm run build -w @npmrungame/shared -w @npmrungame/db`, sonra `npm test -w @npmrungame/api` (canlıya bağlanmaz). Quiz testleri için `TEST_DATABASE_URL` yerel `npmrungame_test` veritabanını göstersin (port 5435); yoksa atlanır
- Tip kontrolü `apps/web` içinde, proje bazında çalıştırılır (`vue-tsc --noEmit` tek başına hiçbir dosyayı kontrol etmez):
  - `npx vue-tsc --noEmit -p .nuxt/tsconfig.app.json`
  - `npx vue-tsc --noEmit -p .nuxt/tsconfig.server.json` (sunucuda eski 45 hata var; sadece dokunduğun dosyalara bak)
- Masaüstü: `cd apps/desktop && npm install && npm start` (başka adresle: `NPMRUNGAME_URL=http://localhost:4100`, ayrı veri klasörü: `NPMRUNGAME_DATA_DIR`). Yayın: `v1.2.3` etiketi push edilince GitHub Release olur ve kurulu uygulamalar kendini günceller; **sormadan etiketleme**. Etiketi `[skip ci]` içeren sürüm commit'ine atma (iş akışı hiç başlamaz), bir önceki commit'e at. Yayın taslak olarak gelir; üç dosyası (exe, blockmap, latest.yml) tamamsa yayına aç (`gh api -X PATCH …/releases/<id> -F draft=false -f make_latest=true`). Yayından sonra sitedeki önbellek 30 dk: sunucuda Redis `desktop:latest-release:v1` silinirse hemen güncellenir
- Docker: `docker compose -f docker/compose.yml up -d --build` → site http://localhost:4100, api http://localhost:4101/v1/health (yerel PostgreSQL). `npm run dev` de bu api'yi ister (`API_URL=http://localhost:4101`)
- Canlıya yükleme (23 Aralık 2026'dan beri sunucudaki özel imaj deposu ile; yalnızca değişen katman gider). Sunucu adresi ve SSH anahtarı Gökhan'ın Windows bilgisayarında (`~/.ssh`), repoya yazma.
  1. **Yalnızca değişen imajı** build et (`git diff --stat`: `apps/web` → web; `apps/api`, `packages/db` → api + migrate; `packages/shared` ikisini de etkiler): `docker compose -f docker/compose.yml build web`
  2. Tünel: depo sunucuda yalnızca `127.0.0.1:5000`'de (dışarı kapalı). Docker Desktop kendi sanal makinesinde çalıştığı için tünel Windows'ta değil, Docker içinde açılır: `docker run -d --rm --name npmrun-tunnel --network host -v "C:/Users/MSI/.ssh:/keys:ro" alpine:3.20 sh -c 'apk add -q --no-cache openssh-client && mkdir -p /root/.ssh && cp /keys/npmrungame_vds /root/.ssh/id && chmod 600 /root/.ssh/id && cp /keys/known_hosts /root/.ssh/ && exec ssh -i /root/.ssh/id -o BatchMode=yes -o StrictHostKeyChecking=yes -o ServerAliveInterval=15 -o ExitOnForwardFailure=yes -N -L 127.0.0.1:5000:127.0.0.1:5000 root@<sunucu>'` (Git Bash'te önüne `MSYS_NO_PATHCONV=1`)
  3. `docker tag npmrungame-web:latest 127.0.0.1:5000/npmrungame-web:<sürüm>` → `docker push 127.0.0.1:5000/npmrungame-web:<sürüm>`. Yavaş bağlantıda büyük katman zaman aşımına düşebilir: tekrar push et, gidenler saklanır. Etiketin gittiğini doğrula: sunucuda `curl -s 127.0.0.1:5000/v2/npmrungame-web/tags/list`
  4. Sunucuda: `docker pull 127.0.0.1:5000/npmrungame-web:<sürüm>` → `docker tag npmrungame-web:latest npmrungame-web:onceki` (geri dönüş) → `docker tag 127.0.0.1:5000/npmrungame-web:<sürüm> npmrungame-web:latest` → `cd /opt/npmrungame && docker compose up -d --wait web` (compose.yml değişmedi, imaj adları aynı)
  5. `/api/health` sürümünü kontrol et, `docker stop npmrun-tunnel`
  - Geri dönüş: sunucuda `docker tag npmrungame-web:onceki npmrungame-web:latest && docker compose up -d --wait web`. Eski yöntem (`docker save | gzip | ssh 'docker load'`) yedek olarak hâlâ çalışır ama tüm imajı gönderir.

## Dokümanlar

`docs/` repoda yok (repo herkese açık, `.gitignore`'da): yalnızca Gökhan'ın bilgisayarında durur. Klasör yoksa ona sor, `git add -f` ile ekleme.

| Dosya | İçerik |
|---|---|
| [`docs/TODO.md`](docs/TODO.md) | Yapılacaklar |
| [`docs/altyapi-tasima-plani.md`](docs/altyapi-tasima-plani.md) | Altyapı taşıması — sıradaki iş |
| [`docs/turkce-altyazi-mimari.md`](docs/turkce-altyazi-mimari.md) | Türkçe altyazı uygulaması — taşımadan sonra |
| [`docs/oyun-katalogu-plani.md`](docs/oyun-katalogu-plani.md) | Kendi oyun kataloğumuz (plan) |
| [`docs/goruntulu-gorusme-plani.md`](docs/goruntulu-gorusme-plani.md) | Sesli / görüntülü görüşme ve ekran paylaşımı (plan) |
| [`docs/otomatik-oyun-takibi.md`](docs/otomatik-oyun-takibi.md) | Listelerin otomatik dolması (canlı) |
| [`docs/discover-cron.md`](docs/discover-cron.md) | Keşfet cron'u |
| [`docs/quiz.md`](docs/quiz.md) | Oyun quizleri |
| [`docs/oyun-rehberi.md`](docs/oyun-rehberi.md) | Yapay zekâlı oyun rehberleri ve YouTube tam çözüm (plan) |
| [`docs/yol-haritasi-tempo-eslesme.md`](docs/yol-haritasi-tempo-eslesme.md) | Tempo eşleşmesi, co-op ortağı, Bitirme Ligi (plan) |
