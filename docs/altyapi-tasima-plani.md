# Altyapı taşıma planı — Vercel + Firebase → kendi sunucumuz

Karar: 20 Aralık 2026. Sıradaki iş budur; Türkçe altyazı uygulaması bundan sonra.

## Neden

- Vercel ücretsiz planında 4 saat/ay CPU sınırı var, dolunca site duruyor (20 Aralık: 3 sa 39 dk).
- Arka plan taramaları tek istekte, 40 sn bütçeyle çalışıyor. Kabaca 50-60 oyuncudan sonra 5 dakikalık tura yetişmez.
- Tarayıcı Firestore'a doğrudan erişiyor (`app/` içinde 99 dosya). Yetki tamamen `firestore.rules`'a bağlı.
- Hedef: reklamla 100-1.000+ kullanıcı. Taşımak 10 kullanıcıyla çok daha kolay.

## Hedef yapı

Tek VPS üzerinde Docker Compose:

| Parça | Görev |
|---|---|
| Caddy | HTTPS ve yönlendirme |
| web | Nuxt (bugünkü site) |
| api | NestJS; bütün yetki kontrolü burada |
| worker | BullMQ işçisi; taramalar, sıralama, quiz üretimi (api ile aynı kod, ayrı süreç) |
| postgres | Asıl veri (Prisma) |
| redis | Önbellek + BullMQ kuyruğu |

Monorepo (npm workspaces): `apps/web`, `apps/api`, `apps/desktop`, `packages/db` (Prisma), `packages/shared` (tip ve puan formülleri).

### Sunucu neden Türkiye'de (20 Aralık 2026 araştırması, hukuki görüş değil)

- Yurt dışında barındırma KVKK'da yurt dışına aktarım sayılır. Almanya dahil hiçbir ülke için yeterlilik kararı yok; olağan yol standart sözleşme + 5 iş günü içinde bildirim. Hetzner müşteriyle tek tek sözleşme imzalamıyor.
- Adaylar: **CloudBT VDS 4** (İstanbul, 21 $/ay, gece yedeği, 7 gün iade; yeni firma, bağımsız yorum yok) → olmazsa **Natro XCloud TR** (yalnız "TR" olan Türkiye'de, diğer VPS'leri Hollanda'da; yedek ek ücretli).
- **Seçim (20 Aralık 2026): CloudBT VDS 4 alındı.** 7 günlük iade kararı en geç 26 Aralık. Büyürsek seçenek: AWS İstanbul Local Zone (~115–180 $/ay).
- Elenenler: Turhost VDS (Avrupa'da), Radore (kullanıcılar Temmuz 2026'da 26 saati aşan kesinti ve veri kaybı bildirmiş), Hetzner (yukarıdaki sebep).
- [ ] Reklamdan önce: gizlilik sayfasına yurt dışı aktarımlar (Firebase, Analytics, Sentry, Gemini, Supabase) ve Xbox eklensin; KVKK avukatına kontrol ettirilsin.

### Klasör yapısı

```
npmrungame/
├─ apps/
│  ├─ web/                    Nuxt (yalnız arayüz)
│  ├─ api/                    NestJS
│  │  └─ src/
│  │     ├─ main.ts           HTTP sunucusu
│  │     ├─ worker.ts         BullMQ işçisi (aynı modüller, ayrı süreç)
│  │     ├─ config/           ortam değişkeni doğrulama
│  │     ├─ common/           guard, hata filtresi, istek sınırı, dekoratörler
│  │     ├─ infra/            prisma, redis, queue, mail
│  │     ├─ integrations/     steam, psn, xbox, epic, nintendo, youtube, igdb, itad, gemini
│  │     └─ modules/          auth, users, platforms, library, achievements, ranking, discover,
│  │                          friends, messages, notifications, quiz, badges, admin
│  └─ connector/              Electron uygulaması
├─ packages/
│  ├─ db/                     Prisma şeması, migration'lar, Firestore kopyalama betikleri
│  └─ shared/                 ortak tipler, istek/yanıt şemaları, puan formülleri
├─ docker/                    compose, Caddy, yedek betikleri
└─ docs/
```

Her modül aynı düzende: `quiz.module.ts`, `quiz.controller.ts` (yalnız HTTP), `quiz.service.ts` (iş kuralı),
`quiz.repository.ts` (Prisma sorguları), `quiz.processor.ts` (arka plan işi, gerekiyorsa), `dto/`, `quiz.service.spec.ts`.

- Modül, başka modülün tablosuna doğrudan gitmez; onun servisini çağırır.
- Dış servislere (Steam, PSN…) yalnız `integrations/` üzerinden çıkılır.
- TypeScript `strict`. Yeni kod tip hatasıyla birleşmez; eski 71 + 45 hata taşınan parçayla birlikte temizlenir.

Kubernetes ve mikroservis yok. Büyüme sırası: sunucuyu büyüt → worker'ı ayır → veritabanını ayır.

## Kurallar

- Her aşama canlıda 1-2 gün çalışır, sonra sıradakine geçilir. Her aşamanın geri dönüş yolu vardır.
- Veri adımlarından önce Firestore'un tam yedeği alınır. Yeni sistem oturana kadar Firestore silinmez.
- Firestore'a yazan ve canlıyı değiştiren her adım Gökhan'ın onayıyla.
- Sunucu kiralama, ödeme, üyelik ve gizli anahtarları girme işi Gökhan'da.
- Gizli anahtar hiçbir zaman imaja ya da repoya girmez; sunucuda dosyadan verilir.

## Aşama 1 — Siteyi kendi sunucumuza al (kod aynı, Firebase duruyor)

- [x] `apps/web/Dockerfile`, `.dockerignore`, `apps/web/start.mjs` (anahtarlar çalışırken verilir), `docker/compose.yml`
- [x] `/api/health`, Redis kopunca 30 sn'de bir yeniden bağlanma
- [x] Girişte profil okuması takılınca dolu profil silinmiyor, arkada yeniden deneniyor (`app/utils/auth/profileLoader.ts`)
- [x] Yerelde Docker ile çalıştır ve gez → http://localhost:4100 (20 Aralık: 28 adres, mobil + masaüstü, girişli)
- [x] Sunucu **Türkiye'de** (4 vCPU, 8 GB, Ubuntu 24.04), aylık ödeme. Önce deneme, sonra karar (aşağıda)
- [ ] Alınan sunucuda ölçüm: işlemci, `steal`, disk fsync, Steam/PSN/Xbox/Firestore gecikmesi, siteyle yük testi. 7 günlük iade süresi dolmadan karar
  - İlk ölçüm (20 Aralık): `steal` %0,02; sysbench CPU 601 tek / 2407 dört çekirdek; fdatasync ort. 1,3 ms, p99 2,1 ms; rastgele okuma 85K, yazma 36K IOPS; ağda kayıp yok. Firestore ~0,19 sn, IGDB ~0,25 sn, Steam ~0,05–0,13 sn (yalnız erişim, gerçek sorgu değil)
  - Siteyle yük testi (20 Aralık, Sentry kapalı, yük üreten araç aynı sunucuda): ana sayfa 1 işlemle ~65, 4 işlemle ~175 istek/sn; hakkımızda 164 → 450. 20 eşzamanlı istekte ana sayfa ortanca 0,28 → 0,11 sn. Sonuç: **üretimde birden fazla işlem çalıştır**, ana sayfayı önbelleğe al
  - PSN uçları sunucudan da normal cevap veriyor (engel yok), Xbox/Microsoft ~0,3–0,4 sn
  - Yük testinde Sentry'yi kapat (`NUXT_PUBLIC_SENTRY_DSN=` boş), yoksa isteklerin %20'si kotadan yer
  - Kalan: akşam saatinde tekrar
- [x] Site `yeni.npmrungame.com` adresinde açık (20 Aralık): Caddy + 3 web kopyası + redis (`docker/compose.prod.yml`, `docker/Caddyfile`, sunucuda `/opt/npmrungame`). Deneme adresinde noindex var ve `/api/cron/*` kapalı; **asıl adrese geçerken ikisini kaldır**
- [x] Sunucu güvenliği: yalnız SSH anahtarıyla giriş, güvenlik duvarı (22/80/443), otomatik güvenlik güncellemesi. Not: panelden SSH anahtarı eklemek sunucuyu yeniden başlatıp kimliğini (host key) yeniliyor
- [x] Üretim compose dosyası: Caddy + web + redis
- [ ] İmaj GitHub Actions'ta derlensin (şimdilik bilgisayarda derlenip sunucuya gönderiliyor)
- [x] Geçici adreste denendi (`yeni.npmrungame.com`): giriş, 44 sayfa mobil + masaüstü, Steam/PSN/Xbox yenileme
- [ ] www'de dene: Xbox ve YouTube bağlama, Connector. Sonra `yeni` kaydını, Caddy bloğunu ve Firebase'deki izinli adresi sil
- [x] Cron: QStash zaten www adresine gidiyor, DNS ile birlikte sunucuya geçti (ilk çağrı 200, 6,3 sn)
- [x] **DNS çevrildi (20 Aralık 2026, 12:08).** Vercel DNS'te `www` ve kök için A kaydı. Geri dönüş: bu iki kaydı sil
  - Sertifika ilk denemede gelmedi (Let's Encrypt 404 döndü, Caddy denemeyi bıraktı); `docker compose restart caddy` ile 6 sn'de geldi
- [ ] Birkaç gün sonra: DNS'i Vercel'den başka yere taşı, sonra Vercel projesini sil
- [ ] Sentry site kontrolünü `/api/health` yerine ana sayfada bırak (gerçek sayfayı ölçsün)

## Aşama 2 — Monorepo + NestJS + Prisma iskeleti

- [x] Klasörler taşındı (`apps/web`, `apps/desktop`), build, sürüm ve Connector yayın akışı düzeltildi
- [x] Vercel yedeği için proje ayarında Root Directory = `apps/web`
- [x] NestJS: sağlık ucu, ortam değişkeni doğrulama, hata yakalama, istek sınırlama; BullMQ işçisi ayrı süreç
- [x] Firebase giriş token'ını doğrulayan guard (kullanıcılar yeniden giriş yapmaz)
- [x] Postgres + Prisma, ilk migration (yerelde)
- [x] Canlı sunucuda Postgres + api + worker (20 Aralık 2026). Dışarıya kapalı, Caddy'ye bağlı değil; veritabanı boş
- [x] Firestore'un tam yedeği alınabiliyor (`scripts/yedek/yedekle.mts`, şifreli, Gökhan'ın bilgisayarına) ve quiz tabloları yedekten eksiksiz geri kuruldu
- [x] Firebase'in gece yedeği otomatik: Gökhan'ın Windows bilgisayarında zamanlanmış görev "npmrungame gece yedegi" (03:00, bilgisayar kapalıysa açılınca), günlük `~/npmrungame-yedek/yedek.log`
- [x] PostgreSQL yedeği (`scripts/yedek/postgres.mts`, geri yükleme denendi) aynı gece görevinde
- [ ] Reklamdan önce: bilgisayardan bağımsız ikinci yedek yeri

## Aşama 3 — Veriyi ve API'leri parça parça taşı

Her parça için sıra: şema → kopyalama betiği → sayı ve örnek kayıt karşılaştırma → API → arayüz → canlı.

1. Quiz ve rozetler
   - [x] Quiz oynatma ve soru yönetimi api'de (`apps/api/src/modules/quiz`), ortak kurallar `packages/shared`; gerçek PostgreSQL ile testli. Canlıda kullanılmıyor
   - [x] Soru üretimi (Gemini) worker'da, BullMQ kuyruğuyla (`modules/quiz/generate`); film ve dizi listesi `packages/shared`. Aday oyun listesi sıralama verisinden geldiği için o taşınana kadar siteden gelir
   - [x] Site ↔ api köprüsü (`apps/web/server/utils/modules/quiz/quizApi.ts`): adresler aynı, arkada api. Rozet ve sıralama quiz puanını `quizTotals.ts` üzerinden okur. Seçim `QUIZ_BACKEND` ile: `firestore` | `closed` (kısa bakım) | `api`. Eski ve yeni cevaplar girişli hesapla birebir karşılaştırıldı (221 kart, 222 oyun, 85 sonuç: 0 fark)
   - [x] Geçiş (20 Aralık 2026, 15:33, 45 sn, sürüm 7.6.0): quiz canlıda PostgreSQL'de, 0 fark. Yapılanlar: yeni sürümü `firestore` ile yükle → sunucuda `internal.env` ve `api.env` oluştur, migration → `closed` → yedek → kopyala (`packages/db/src/import`) → karşılaştır → `api`. Sunucudaki `.env` dosyasında `QUIZ_BACKEND` değişir, `docker compose up -d --wait web`
     - Geri dönüş: `firestore`. **Dikkat:** geçişten sonra çözülen quizler yalnızca PostgreSQL'de olur; geri dönülürse önce oradan alınmalı
     - Geçiş anında yarım kalan quiz aynı sorularla baştan başlar
   - [ ] Geçiş oturunca eski yolu sil: `quizMode.ts`, `quizPlay.ts`, `quizGenerate.ts` (`askModel` hâlâ `finaleAchievement.ts`'te kullanılıyor), `quizBank.ts`'in Firestore kısmı
   - Rozet hesabı 3. ve 4. adımla birlikte taşınır: girdileri (saat, başarım, kütüphane, arkadaş) henüz Firestore'da
2. Cron'lar → BullMQ
   - [x] Zamanlama worker'da (`apps/api/src/modules/site-cron`); iş, verisi taşınana kadar sitedeki `/api/cron/*` ucunda çalışır
   - [x] Canlıda açıldı (20 Aralık 2026, sürüm 7.7.0): sunucudaki `.env` → `SCHEDULER=on`; keşfet ve sıralama ilk turlarında 200. Kapatmak için `off` + `docker compose up -d worker`
   - [x] QStash'teki 3 zamanlama durduruldu (20 Aralık 2026)
   - [ ] İşlerin kendisi verisiyle birlikte taşınır (aşağıdaki tarama sıklığıyla); kuyrukları gösteren yönetim ekranı
3. Platform bağlantıları ve oyun verisi
   - [x] E-posta, telefon ve platform oturumları (PSN, Xbox, YouTube) için api (`apps/api/src/modules/secrets`): e-posta `users` tablosunda, ötekiler `user_secrets`'ta AES-256-GCM ile şifreli. Anahtar (`SECRETS_KEY`) veritabanında değil. Site tarafı tek dosya: `server/utils/modules/users/privateFields.ts`. Canlı veriyle karşılaştırıldı: 10 üye, 35 alan, 0 fark
   - [x] Geçiş yapıldı (20 Aralık 2026, 20:11, sürüm 7.8.0): 25 gizli alan, 0 fark. İzlenen yol: `SECRETS_KEY` üret → `~/.npmrungame/secrets.key` ve sunucuda `api.env` → sürümü yükle (migration dahil) → `.env`'de `SECRETS_BACKEND=both` → yedek → `run.js secrets <yedek> <anahtar> --yaz` → ikinci yedekle yalnızca karşılaştır (`--yaz`'sız) → `api`
   - [ ] Geçiş oturunca Firestore'daki `user_private` silinir (Gökhan onayıyla) ve `privateFields.ts`'in eski yolu kalkar
   - [ ] Epic / Nintendo / Connector verisi (`platform_connections`, `user_platform_games`, `companion_*`)
   - [ ] Sıralama ve keşfet tarama durumu, kütüphane değeri, rozetler
4. Profil, listeler, arkadaşlar, Keşfet, bildirimler
   - [x] Oyun listeleri (Oynuyorum, Bitirdiklerim, Bu yıl, Radar, Bir ara) api'de: `apps/api/src/modules/lists`, tablo `list_items`; gerçek yedekten 371 kayıt 0 farkla aktarıldı (`packages/db/src/import/run.js lists`). Canlıda kullanılmıyor
   - [x] Site listeleri tek kapıdan okuyup yazıyor: `apps/web/app/utils/games/listStore.ts` (sunucuda `server/utils/modules/library/gameLists.ts`). Sunucudaki `.env` → `LISTS_BACKEND` = `firestore` (varsayılan) | `closed` | `api`. Eski ve yeni yol aynı sayfalarda karşılaştırıldı, listeler aynı
   - [x] Liste geçişi (20 Aralık 2026, 19:50, 48 sn, sürüm 7.7.0): 376 kayıt, 10 oyuncu, 0 fark. Sunucudaki `.env` → `LISTS_BACKEND=api`. `firestore.rules`'ta eski listelere yazma kapalı, eski kopya Firestore'da duruyor
   - [ ] Geçiş oturunca: `firestore.rules`'ta eski listelerin okuması da kapanacak (Platin Defter notları dışarıdan okunabiliyor), sonra `listStore.ts` içindeki Firestore yolu silinecek
   - [ ] Hesap silme PostgreSQL'deki `users` satırını ve quiz verisini de silmeli (şimdilik yalnızca listeler siliniyor)
   - [ ] Site: listeleri `gamesCollection` / `gameDoc` / `addListOnce` ile okuyup yazan sayfalar (~25 dosya) ve sunucudaki 5 dosya (rozet, arkadaş, oyun takibi, "Ne oynasam") api'ye bağlanır; sonra quizdeki gibi geçiş
   - Firestore'da oyun notları (`playNotes`) giriş yapmadan da okunabiliyor; api yalnızca sahibine verir
5. Destek, yönetim, ayarlar, engel listeleri
6. Mesajlar (bugün canlı dinleme kullanan tek yer) → WebSocket
   - [x] api: `apps/api/src/modules/chat` (tablolar `conversations`, `chat_messages`, `chat_states`) ve `apps/api/src/modules/live` (WebSocket `/ws`, Redis üzerinden haber; ilk mesaj oturum jetonu, 55 dakikada bir tazelenir). Aktarma: `run.js chat` (yalnızca eksikleri ekler, yeniden çalıştırılabilir)
   - [x] Site: `app/utils/social/chatStore.ts` + `app/utils/live/liveSocket.ts` + `server/api/chat`. Arkadaşlık denetimi sitenin sunucusunda (Firestore). Canlı bağlantı yoksa yoklamaya döner
   - [x] Geçiş yapıldı (20 Aralık 2026, 20:46, 42 sn, sürüm 7.9.0): 5 sohbet, 91 mesaj, 0 fark. Kurallar yapıştırıldıktan sonra yeni yedekle tekrar karşılaştırıldı, eski tarafta kalan mesaj yok. İzlenen yol: sürümü ve Caddyfile'ı yükle → `.env`'de `CHAT_BACKEND=closed` → yedek → `run.js chat <yedek> <anahtar> --yaz` → `api` → `firestore.rules`'ta `conversations` ve `chat_archive` yazması kapanır → açık kalmış eski sayfalardan yazılan kaldıysa yeni yedekle bir kez daha `--yaz`
   - [ ] Geçiş oturunca: `firestore.rules`'ta okuma da kapanır, `chatStore.ts` içindeki Firestore yolu silinir

7. Firebase'den tam çıkış (**canlıda, 21 Aralık 2026**; Firestore kapalı)
   - [x] Firestore'da kalan her şey (profiller, arkadaşlar, bildirimler, Top 9, rozetler, tarama durumları, destek, öneriler, ayarlar) tek tabloda: `docs` (`apps/api/src/modules/docs`). Kimin neyi okuyup yazacağı `docs.rules.ts`'te (eski `firestore.rules`)
   - [x] Tarayıcı veritabanına değil siteye konuşur: `apps/web/app/data/docs.ts` → `/api/docs/*` → api. Sunucuda `server/utils/infra/docStore.ts`. `firebase` paketi ve `*_BACKEND` anahtarları kalktı
   - [x] Giriş sistemi bizde (Aşama 4). Firebase'de açık kalan oturumlar ilk açılışta kendiliğinden bizimkine çevrilir (`app/data/legacySession.ts`)
   - [x] "Şu an canlıda": worker 20 saniyede bir bakar (`live-watch`, 100 oyuncuya tek Steam isteği), değişince sayfalara WebSocket ile haber verir
   - [x] Uygulama puanı (`app_ratings`) ve iki rozet; öneri ve destek sayfası bütün üyelere açık
   - [x] Yerelde denendi: giriş, şifre yenileme, cihazlar, tüm cihazlardan çıkış, arkadaşlık, sohbet, rozet, izinsiz istekler, 5 sayfa mobil
   - [x] **Geçişten önce Gökhan:** (a) servis hesabına "Firebase Authentication Admin" rolü (şifre özetleri okunabilsin, kimse şifre yenilemesin), (b) Google giriş ayarına dönüş adresi `https://www.npmrungame.com/api/auth/google/callback`
   - [x] **Geçiş yapıldı (20 Aralık 2026, 23:58, 36 sn, sürüm 8.1.0):** 1964 kayıt ve 14 hesap (8 şifrenin 8'i taşındı), 0 fark; Google girişi yeni adresle çalışıyor. Betikteki ön denetim canlının eski şemasında patladı (yeni sütun göç adımında geliyor), yerel şemaya bakacak şekilde düzeltilip tekrarlandı; o ilk denemede canlıya dokunulmadı. Yol: kısa kapanış → yedek → `run.js docs` + `run.js accounts` → 0 fark → yeni sürüm. `api.env`'e yeni `AUTH_SECRET`; `docker/compose.prod.yml` sunucuya. Geri dönüş: `npmrungame-web:onceki`
   - [x] Prova (20 Aralık 2026): canlının taze yedeği ayrı bir yerel veritabanına açıldı, 1963 kayıt 1 sn'de aktarıldı, 0 fark; liste, mesaj ve quiz sayıları aynı kaldı. Kapalıyken Caddy kısa bir "Birazdan dönüyoruz" sayfası gösterir
   - [x] **Geçişten sonra:** `firestore.kapali.rules` yapıştırıldı (21 Aralık 2026, 00:18). Yeni yedekle karşılaştırıldı: Firestore tarafında geçişten sonra değişen kayıt 0 (31 fark, geçişten sonra yeni sistemde güncellenenler)
   - [ ] Birkaç hafta sonra: Firebase ve `legacySession.ts` kapanır, Firestore'daki eski kopyalar silinir (Gökhan onayıyla)

   Aşağıdaki "geçiş oturunca" maddelerinin kod kısmı bu adımla bitti; geriye Firebase'deki eski kopyaların silinmesi kalıyor (Gökhan onayıyla).

   Eski plan:
   - [x] `social` ve `notifications` PostgreSQL'e; yazan yerler (tarayıcı, rozet ve oyuna girdi cron'ları) api üzerinden
   - [x] Yeni bildirim WebSocket ile anında düşer: zil ve masaüstü köprüsü (`useDesktopBridge.ts`, şimdilik dakikada bir Firestore'a soruyor)
   - [ ] Mesajlardaki yöntemle geçiş: kapalı → yedek → aktar → 0 fark → api (onay alarak)

8. Canlı oyun bilgisi
   - [ ] Keşfet kartları: "%90'ı geçti" ve "bitirdi" (oyun başına birer kez, yalnızca etkinliği herkese açık oyuncular)
   - [ ] Yeni başarım, saat ve Keşfet kartı açık sayfaya WebSocket ile düşer (`LiveService.publish`)
   - [ ] Tarama: dakikada bir "kim oyunda" (`GetPlayerSummaries`, 100 oyuncu/istek); yalnızca oyundakiler 2 dakikada bir, oyun kapanınca bir kez daha, oynamayan günde birkaç kez. Günlük sorgu sayacı, sınıra yaklaşınca aralık uzar

Tarama sıklığı (Steam kotası 100.000 istek/gün; 1.000 oyuncuyu 5 dakikada bir yoklamak tek başına 288.000 eder):

| Oyuncu | Sıklık |
|---|---|
| Şu an oynuyor | 5 dk |
| Bugün siteye girmiş ya da oynamış | 30 dk |
| Haftalardır yok | Günde 1 |

## Aşama 4 — Giriş sistemi ve kapanış

- [x] Argon2id, httpOnly çerez + yenilenen oturum, deneme sınırı, tüm cihazlardan çıkış; **hesap sayfasında "Giriş yapılan cihazlar"** (cihaz, tarayıcı, son görülme, bu cihaz; tek tek ya da hepsinden çıkış, anında geçerli); şifre kuralı (`passwordPolicy.ts`) sunucuda zorunlu
- [x] E-posta ve Google girişini taşı (kod hazır, canlı geçiş 7. adımda). Firebase parola özetleri dışa aktarılıp doğrulanabiliyor; kimse parola yenilemesin
- [ ] Firestore'u salt okunur yap, birkaç hafta sonra kapat
- [ ] Yedek sunucuda 1.000 kullanıcılık yük testi → **reklam bundan sonra**

## Yerelde çalıştırma

```
docker compose -f docker/compose.yml up -d --build
```

http://localhost:4100 açılır. `docker compose -f docker/compose.yml down` durdurur.

Veri yerel PostgreSQL'dedir, canlıya yazılmaz. `.env` yalnızca dış hizmetlerin (Steam, IGDB, posta) anahtarlarını verir. Posta denemesinde `SMTP_URL` ver, yoksa gerçek adrese gider.

`apps/web/nuxt.config.ts` → `runtimeConfig`'e yeni anahtar eklenirse `apps/web/start.mjs` listesine de eklenir.
