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
- **Lokal `.env` CANLI veritabanına bağlı.** Cron'ları lokalde çalıştırma; Firestore'a yazan/silen bir şeyi sormadan deneme. Salt okuma yapılabilir.
- `.env` içeriğini ve gizli anahtarları ekrana yazdırma.
- `firestore.rules` değişirse Gökhan'a söyle; kuralları Firebase konsoluna kendisi yapıştırıyor.
- Güvenlik işlerine (platform token'ları, bildirim kuralları) başlamadan sor.
- Arayüz işlerinde mobil görünümü de kontrol et.

## Proje

- **Monorepo** (npm workspaces): `apps/web` (site), `apps/api` (NestJS api + worker), `packages/db` (Prisma), `packages/shared` (ortak kurallar). `apps/desktop` workspace dışında, kendi `package-lock.json`'ı var.
- **Site:** `apps/web` — Nuxt 4 + Vue 3 + Vuetify + Tailwind 4. Kendi sunucumuzda Docker ile: Caddy + 3 web kopyası + Redis (`docker/compose.prod.yml`, sunucuda `/opt/npmrungame`). Canlı: https://www.npmrungame.com. DNS ve yedek kopya hâlâ Vercel'de, silme.
- **API:** `apps/api` — NestJS 12, Prisma 7 (8 deneme sürümü, yükseltme), BullMQ. Her uç varsayılan olarak giriş ister, herkese açık olan `@Public()` ile işaretlenir. Henüz canlıda değil.
- **Veri:** Firestore. Sunucuda REST yardımcıları: `apps/web/server/utils/infra/firestoreAdmin.ts` (`fsGet`, `fsList`, `fsCommit`, `fsBatchGet`, `fsQueryGte`). Önbellek: Upstash Redis (`apps/web/server/utils/infra/cache.ts`).
- **Cron:** Upstash QStash ~5 dk → `apps/web/server/api/cron/discover-achievements.ts` (Keşfet başarımları + otomatik oyun takibi).
- **Gizli üye alanları:** e-posta, telefon ve platform token'ları `user_private/{uid}`'de; `registered_users` herkese açık, oraya yazılmaz. Sunucuda `fsGetUser` / `fsListUsers` / `userWriteOps` (`apps/web/server/utils/modules/users/privateFields.ts`), istemcide `~/utils/auth/privateProfile`.
- **Auth (sunucu):** `requireUser(event)`, `rateLimit` → `apps/web/server/utils/modules/connector/companionHttp.ts`.
- **IGDB:** `apps/web/server/utils/integrations/igdb/igdb.ts`, bitirme süreleri ve eşleştirme `apps/web/server/utils/modules/library/timeToBeat.ts`.
- **Masaüstü uygulaması:** `apps/desktop/` — Windows (Electron). Siteyi kendi penceresinde açar, bildirim gösterir, PlayStation kodunu kendisi alır, Epic + Nintendo verisini kullanıcının PC'sinden okur (eski adı Connector; `appId` ve veri klasörü aynı kalmalı). Site ile köprü: `apps/web/app/utils/desktop/desktopApp.ts`. Türkçe altyazı bu uygulamaya modül olarak eklenecek. Ayrıntı: `apps/desktop/README.md`.
- **Dil (TR/EN):** panel metinleri `tx("anahtar")`, diğer sayfalar `tt("Türkçe metin")` (`apps/web/app/utils/tt.ts`); İngilizcesi `utils/i18n/en.ts` sözlüğüne eklenir. Veritabanına yazılan metne `tt` koyma, gösterirken çevir. Sunucunun kullandığı `app/utils` dosyalarında `tt` yok.
- **İkonlar:** MDI 5.x (yeni ikon kullanmadan önce adın bu sürümde olduğunu kontrol et).

## Komutlar

- Geliştirme: kökte `npm run dev` (port 4000; `.env` kökte durur)
- Build: kökte `npm run build`. Bellek yetmezse PowerShell'de `$env:NODE_OPTIONS="--max-old-space-size=4096"`. Sentry yüklemesini atlamak için `SENTRY_AUTH_TOKEN` boş olsun.
- API testi: `npm run build -w @npmrungame/shared -w @npmrungame/db`, sonra `npm test -w @npmrungame/api` (canlıya bağlanmaz). Quiz testleri için `TEST_DATABASE_URL` yerel `npmrungame_test` veritabanını göstersin (port 5435); yoksa atlanır
- Tip kontrolü `apps/web` içinde, proje bazında çalıştırılır (`vue-tsc --noEmit` tek başına hiçbir dosyayı kontrol etmez):
  - `npx vue-tsc --noEmit -p .nuxt/tsconfig.app.json`
  - `npx vue-tsc --noEmit -p .nuxt/tsconfig.server.json` (sunucuda eski 45 hata var; sadece dokunduğun dosyalara bak)
- Masaüstü: `cd apps/desktop && npm install && npm start` (başka adresle: `NPMRUNGAME_URL=http://localhost:4100`, ayrı veri klasörü: `NPMRUNGAME_DATA_DIR`). Yayın: `v1.2.3` etiketi push edilince GitHub Release olur ve kurulu uygulamalar kendini günceller; **sormadan etiketleme**
- Docker: `docker compose -f docker/compose.yml up -d --build` → site http://localhost:4100 (canlı Firestore'a bağlı), api http://localhost:4101/v1/health (boş yerel PostgreSQL)
- Canlıya yükleme: `docker compose -f docker/compose.yml build web` → sunucuda eski imajı `npmrungame-web:onceki` diye etiketle → `docker save npmrungame-web:latest | gzip -1 | ssh … 'gunzip | docker load'` → sunucuda `docker compose up -d --wait`. Sunucu adresi ve SSH anahtarı Gökhan'ın Windows bilgisayarında (`~/.ssh`), repoya yazma.

## Dokümanlar

| Dosya | İçerik |
|---|---|
| [`docs/TODO.md`](docs/TODO.md) | Yapılacaklar |
| [`docs/altyapi-tasima-plani.md`](docs/altyapi-tasima-plani.md) | Altyapı taşıması — sıradaki iş |
| [`docs/turkce-altyazi-mimari.md`](docs/turkce-altyazi-mimari.md) | Türkçe altyazı uygulaması — taşımadan sonra |
| [`docs/otomatik-oyun-takibi.md`](docs/otomatik-oyun-takibi.md) | Listelerin otomatik dolması (canlı) |
| [`docs/discover-cron.md`](docs/discover-cron.md) | Keşfet cron'u |
| [`docs/quiz.md`](docs/quiz.md) | Oyun quizleri |
