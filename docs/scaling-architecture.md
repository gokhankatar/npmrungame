# Ölçekleme mimarisi (yüzlerce → binlerce kullanıcı)

> **Önemli:** “Fişek gibi hızlı” olmak sunucu satın almakla değil; **okuma yolunu ince, yazma/ tarama işini arka plana itmekle** sağlanır. Bu dosya npmrungame için hedef mimari ve karar çerçevesidir.

## Kısa cevap

| Soru | Cevap (şimdi → 100–1000 kullanıcı) |
| --- | --- |
| VPS / sunucu satın alayım mı? | **Hayır (şimdilik).** Web için Vercel yeterli. |
| Kuyruk kurayım mı? | **Evet — ama önce cron + Redis.** Sonra QStash / worker. |
| Redis lazım mı? | **Zaten var (Upstash).** Hot path’lerde kullanmaya devam. |
| Asıl risk ne? | Client’ın tüm kullanıcıları / platform API’lerini her sayfa açılışında taraması. |

**Yüzlerce kullanıcı** Firestore + Vercel + Upstash ile rahat taşınır; kırılma noktası sunucu CPU’su değil, **PSN/Steam rate limit** ve **Firestore okuma maliyeti / latency**’dir.

---

## Bugünkü gerçek mimari

```
[Tarayıcı]
   │  GET /api/discover/home (Keşfet — Redis 75s)
   │  Firestore client SDK (kendi social / completed_games hydrate)
   │  /api/* (Nitro on Vercel)
   ▼
[Vercel Serverless] ── Redis (Upstash) ── Steam / PSN / Xbox / YouTube
   │                    discover:home:v1
   └── Cron (/api/cron/discover-achievements)
         → recentAchievements yazar + discover:home cache invalidate
```

### Ne iyi

- API yanıt cache’i (`server/utils/cache.ts` + `REDIS_URL`)
- Keşfet home: server aggregate + Redis (`/api/discover/home`)
- Keşfet başarımları için arka plan cron (istemci sync-only’ye bağımlı değil)
- Presence soft-fail + TTL (Sentry / 429 baskısı azalır)

### Ne ölçeklenmez (bilinçli borç)

1. ~~**Keşfet client `getDocs(registered_users)`**~~ — Faz 1 ile kalktı (`/api/discover/home`).
2. **Oyuncu başına alt koleksiyon okuma (N+1)** — completed games sample hâlâ client hydrate (arka plan; ilk boyayı bloklamaz).
3. **İstek anında platform taraması** — Panel’de Steam+PSN+Xbox+Epic paralel scan (cooldown ile yumuşatıldı; cron asıl kaynak olmalı).
4. **Vercel fonksiyon süresi / concurrency** — uzun tarama job’ları serverless’a sığmaz.

Detaylı cache adımları: [`infra-cache-queue.md`](./infra-cache-queue.md).

---

## Hedef model: “okuma ince, yazma kuyrukta”

```
                    ┌─────────────────────────┐
  Kullanıcı UI ────►│  Hızlı okuma yüzeyi     │
                    │  • Redis feed snapshot  │
                    │  • Firestore özet doc   │
                    │  • CDN / edge (statik)  │
                    └───────────▲─────────────┘
                                │ periyodik yaz
                    ┌───────────┴─────────────┐
  Cron / Queue ────►│  Ağır iş worker’ları    │
                    │  • başarım tarama       │
                    │  • presence / library   │
                    │  • rate-limit + retry   │
                    └───────────▲─────────────┘
                                │
                         Steam / PSN / Xbox …
```

**Kural:** Sayfa açılınca dış API’ye gitme. UI yalnızca önceden yazılmış özetleri okusun.

---

## Fazlar (ne zaman ne yapılır)

### Faz 0 — Şimdi (0–~300 aktif kullanıcı)

Zaten yönümüz bu; tamamla / sıkılaştır:

- [x] Upstash Redis (`REDIS_URL`)
- [x] Platform API TTL + `X-Cache`
- [x] Discover achievement cron (`CRON_SECRET`)
- [x] Keşfet progressive paint (önce user doc, sonra hydrate)
- [x] Panel başarım: cache-first + client scan cooldown
- [x] Zamanlayıcı: Upstash QStash → `POST /api/cron/discover-achievements` her 5 dk (Hobby planda Vercel Cron günde 1). Kurulum + "değişen önce" tarama: [`discover-cron.md`](./discover-cron.md)
- [ ] Presence / Steam summary TTL’lerini kullanıcı baskısına göre izle (Sentry 429)

**Sunucu alma. VPS alma.**

### Faz 1 — Keşfet “fişek” okuma yolu (~100+ kullanıcıda zorunlu) ✅ (MVP)

Amaç: tarayıcı **asla** tüm `registered_users` koleksiyonunu taramasın.

1. **Özet doküman(lar)** (Firestore) — MVP’de şart değil; Redis + `fsList` yeterli:
   - [ ] `discover/feed_preview` — son N başarım + bitirme (cron yazar) — sonraki iterasyon
   - [ ] `discover/leaderboard` — top rank / zengin kütüphane — sonraki iterasyon
   - opsiyonel: `discover/live_now` — presence aggregate
2. **Redis snapshot** (TTL ~75 sn): ✅
   - `GET /api/discover/home` → `cacheKeys.discoverHome` (`discover:home:v1`); miss’te `buildDiscoverHome`
   - discover achievement cron batch sonunda `cacheDel(discover:home:v1)`
3. **Client:** ✅ `useDiscoverSocial` → `$fetch("/api/discover/home")`; `getDocs(registered_users)` yok; completed_games hydrate arka planda

Bu faz tek başına Keşfet’i yüzlerce kullanıcıda hızlı tutar.

**Prod hatırlatma:** QStash `discover-achievements` schedule’ının prod’da çalıştığını doğrula (`CRON_SECRET`, bkz. [`discover-cron.md`](./discover-cron.md)).

### Faz 2 — Gerçek kuyruk (platform sync)

Cron “herkes için batch cursor” iyi başlangıç. Daha fazla kullanıcı / platformda:

| Seçenek | Ne zaman | Not |
| --- | --- | --- |
| **Vercel Cron + mevcut `/api/cron/*`** | 100–1k, iş &lt; ~50 sn | En ucuz; şimdi bu |
| **Upstash QStash** | Job’ları parçala, retry, delay | Vercel ile uyumlu; Docker yok |
| **BullMQ + Redis + ayrı worker** | Uzun tarama, yüksek throughput | Worker’ı **Railway / Fly / Render**’da koştur |
| **Kendi VPS + Docker** | Aylık ops yükünü bilinçli alıyorsan | Web’i Vercel’de bırak; sadece worker VPS |

**Öneri sırası:** Cron → QStash → (gerekirse) küçük worker container.  
Web UI’yi VPS’e taşımak **öncelik değil**.

### Faz 3 — Binlerce kullanıcı / ağır sosyal

- Firestore **composite index** + sayfalı sorgular (`orderBy` + `limit` + cursor)
- Feed için “fan-out on write” veya “timeline doc per shard”
- Rate limit: kullanıcı başına / IP başına (Upstash Ratelimit)
- Observability: Sentry + Vercel Analytics + Redis hit oranı
- Statik / görseller: CDN (zaten Vercel/Firebase hosting edge)

Hâlâ “tüm siteyi tek VPS” şart değil. Bottleneck genelde **veri modeli**.

---

## VPS / sunucu satın alma — karar ağacı

```
Web trafiği mi yavaş?
  └─ Hayır, Keşfet/panel veri mi yavaş? → Özet doc + Redis + cron (Faz 1)
Platform API 429 / timeout mu?
  └─ Evet → Kuyruk + backoff + TTL (Faz 2); VPS şart değil
Cron 50 sn’ye sığmıyor / sürekli timeout?
  └─ Evet → Ayrı worker (Railway/Fly) veya QStash parçalı job
Aylık maliyet + DevOps’u göze alıyor musun?
  └─ Evet ve worker sürekli CPU istiyor → Küçük VPS sadece worker için
“Sunucu alırsam her şey hızlanır” varsayımı
  └─ Yanlış. Yanlış mimari VPS’te de yavaştır.
```

### Alınırsa nasıl alınır

- **Tek kutu “her şey” VPS:** önerme (SSL, deploy, scaling, backup senin boynuna).
- **Worker-only VPS / container:** kabul edilebilir (BullMQ consumer, PSN tarayıcı).
- **Web:** Vercel (veya benzeri edge/serverless) kalsın.

---

## Somut hedef sözleşmeler (ürün)

| Yüzey | Hedef TTFB / ilk boya | Veri kaynağı |
| --- | --- | --- |
| Keşfet ilk ekran | &lt; 1–2 sn hissedilir | Redis / `discover/*` özet |
| Panel özet | &lt; 1 sn (cache hit) | User doc `lastAchievement` + counts |
| Platform hub (Steam/PSN) | İlk miss yavaş olabilir; 2. istek Redis hit | `cached()` TTL |
| Canlı presence | 2–3 dk gecikme OK | Reporter + Redis TTL; UI’da soft fail |

**Kabul edilen gecikme:** Canlı “şu an oynuyor” 2–3 dk geride olabilir; bunun karşılığında site donmaz ve Sentry dolmaz.

---

## Yapılacaklar checklist (önemli)

### Kısa vade (mimari borç)

- [x] `GET /api/discover/home` — server aggregate + Redis (`discover:home:v1`, TTL 75s)
- [ ] Cron’un `discover/feed_preview` + `discover/leaderboard` yazması (opsiyonel; Redis invalidate yeterli)
- [x] Keşfet client’tan `getDocs(registered_users)` kaldırma
- [x] Panel: başarım deep-scan cache-first (cron asıl kaynak; boşsa cooldown’lu tarama)
- [x] Panel home platform kartları: sıralı hydrate (paralel fırtına / `ERR_NETWORK_CHANGED` azaltır)
- [x] QStash schedule dokümante ([`discover-cron.md`](./discover-cron.md)) — prod’da `ops/discover_ach_cron.lastRunAt` ile doğrula

### Orta vade

- [ ] QStash veya eşdeğeri ile `discover-achievements` parçalı job
- [x] Xbox presence Redis TTL + soft-fail (PSN ile aynı disiplin)
- [x] Xbox achievements Redis + stale fallback (Live 502’de boş sayfa olmasın)
- [ ] Xbox/Steam başarımları için sunucu tarafı image proxy veya CDN mirror (EDS / store-images timeout)
- [ ] Upstash Ratelimit — `/api/psn/*`, `/api/steam/*`, `/api/xbox/*`
- [ ] Sentry’de 429 / upstream soft metrik dashboard
- [ ] Panel özet: platform kartı değerleri (`estimate-by-names`) için tek batch + daha uzun TTL

### Uzun vade (gerekirse)

- [ ] Ayrı worker servisi (Railway/Fly) + BullMQ
- [ ] Feed sharding / timeline
- [ ] Read replica veya analitik için BigQuery export (iş zekâsı; UI yolu değil)
- [ ] Xbox Live auth/session sunucu tarafında tek queue (aynı anda presence+titles+achievements yarışmasın)

---

## Bilinen lokal / upstream gürültü (sonra çöz)

Bunlar “site kırıldı” değil; ölçek + ağ disiplininde ele alınacak:

| Semptom | Muhtemel neden | İleride |
| --- | --- | --- |
| `ERR_NETWORK_CHANGED` (Xbox CDN, localhost API) | Çok paralel istek + Windows/Chrome ağ flapping | Sıralı hydrate (yapıldı) · image proxy · `127.0.0.1` |
| `ERR_BLOCKED_BY_CLIENT` (Firestore) | Adblock / privacy eklenti | Docs’ta “whitelist” notu; kodla çözülmez |
| `127.0.0.1:17432/health` refused | Connector ajanı kapalı | Sessiz ping (kısmen) · UI’da “ajan yok” soft |
| Xbox/PSN `502` presence/achievements | Upstream timeout / token / ağ | Soft-fail + Redis stale (yapıldı) · re-link UX |
| Keşfet yavaş | Client full `registered_users` + N+1 | Faz 1 özet API (yukarıda) |

**Kural:** Kullanıcıya “Yenile / biraz sonra” göster; Sentry’yi soft 5xx ile doldurma.

---

## Bilinçli anti-pattern’ler

1. Her Keşfet açılışında tüm kullanıcılara Steam `player-summary` — **yasak (ölçekte).**
2. Her panel yüklemede 4 platform deep scan — **yasak; cron + manuel yenile.**
3. “Vercel yavaş → VPS al” — önce ölç (Network waterfall, Firestore read count, `X-Cache`).
4. Redis’siz production — instance’lar arası cache paylaşılmaz; 429’lar çoğalır.
5. Job’u HTTP request içinde 2 dk koşturmak — serverless timeout + kullanıcı bekler.

---

## Özet cümle (ekibe)

> npmrungame hızı = **önceden yazılmış özetler + Redis + kuyruklu platform sync**.  
> Sunucu satın almak son çare worker içindir; web ve Keşfet için öncelik **veri modeli**.

İlgili: [`infra-cache-queue.md`](./infra-cache-queue.md) · Keşfet cron: `server/utils/discoverAchievementCron.ts` · Cache: `server/utils/cache.ts`
