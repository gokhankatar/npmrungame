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
- Commit'e `package-lock.json` alma (yerelde değişik); iCloud kopyalarını (`* 2.*` dosyaları) alma.
- **Lokal `.env` CANLI veritabanına bağlı.** Cron'ları lokalde çalıştırma; Firestore'a yazan/silen bir şeyi sormadan deneme. Salt okuma yapılabilir.
- `.env` içeriğini ve gizli anahtarları ekrana yazdırma.
- `firestore.rules` değişirse Gökhan'a söyle; kuralları Firebase konsoluna kendisi yapıştırıyor.
- Güvenlik işlerine (platform token'ları, bildirim kuralları) başlamadan sor.
- Arayüz işlerinde mobil görünümü de kontrol et.

## Proje

- **Site:** Nuxt 4 + Vue 3 + Vuetify + Tailwind 4. Kendi sunucumuzda Docker ile: Caddy + 3 web kopyası + Redis (`docker/compose.prod.yml`, sunucuda `/opt/npmrungame`). Canlı: https://www.npmrungame.com. DNS ve yedek kopya hâlâ Vercel'de, silme.
- **Veri:** Firestore. Sunucuda REST yardımcıları: `server/utils/infra/firestoreAdmin.ts` (`fsGet`, `fsList`, `fsCommit`, `fsBatchGet`, `fsQueryGte`). Önbellek: Upstash Redis (`server/utils/infra/cache.ts`).
- **Cron:** Upstash QStash ~5 dk → `server/api/cron/discover-achievements.ts` (Keşfet başarımları + otomatik oyun takibi).
- **Auth (sunucu):** `requireUser(event)`, `rateLimit` → `server/utils/modules/connector/companionHttp.ts`.
- **IGDB:** `server/utils/integrations/igdb/igdb.ts`, bitirme süreleri ve eşleştirme `server/utils/modules/library/timeToBeat.ts`.
- **Connector:** `connector/` — Windows masaüstü uygulaması (Electron). Epic + Nintendo verisini kullanıcının PC'sinden okur. Türkçe altyazı bu uygulamaya modül olarak eklenecek. Ayrıntı: `connector/README.md`.
- **İkonlar:** MDI 5.x (yeni ikon kullanmadan önce adın bu sürümde olduğunu kontrol et).

## Komutlar

- Geliştirme: `npm run dev` (port 4000)
- Build: `npm run build` (Mac/Linux). **Windows'ta** script'teki `NODE_OPTIONS=...` söz dizimi çalışmaz; PowerShell'de: `$env:NODE_OPTIONS="--max-old-space-size=4096"; npx nuxt build`. Sentry yüklemesini atlamak için `SENTRY_AUTH_TOKEN` boş olsun.
- Tip kontrolü: kökteki `vue-tsc --noEmit` **hiçbir dosyayı kontrol etmez** (kök tsconfig'te `files: []`). Proje bazında çalıştır:
  - `npx vue-tsc --noEmit -p .nuxt/tsconfig.app.json`
  - `npx vue-tsc --noEmit -p .nuxt/tsconfig.server.json` (sunucuda eski 45 hata var; sadece dokunduğun dosyalara bak)
- Connector: `cd connector && npm install && npm start`
- Docker: `docker compose -f docker/compose.yml up -d --build` → http://localhost:4100 (canlı Firestore'a bağlı)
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
