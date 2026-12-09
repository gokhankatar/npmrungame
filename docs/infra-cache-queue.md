# Altyapı: cache, kuyruk, Redis, Docker

## Bugün (gerçek)

Çoğu panel isteği **her girişte / her sayfa açılışında** dış API’ye gidiyor. Kalıcı cache ve job kuyruğu **yok**.

| Alan | Durum |
| --- | --- |
| Steam (summary, recent, owned, achievements…) | İstek başına canlı çağrı; Redis/TTL yok |
| PSN (titles, played, trophies) | Token + canlı `psn-api`; kalıcı cache yok |
| YouTube | Process-içi **memory Map** TTL (hub / stats) — restart’ta silinir |
| IGDB | Access token memory cache |
| Firestore listeleri | Client her mount’ta `getDocs` |
| Job / queue (BullMQ vb.) | Yok |
| Redis | Yok |
| Docker Compose (app + redis) | Yok |

Sonuç: quota (YouTube), rate limit (Steam/PSN), yavaş hub, gereksiz tekrarlayan network.

## Neden sonra (hedef)

Projeyi ölçeklerken:

1. **Redis** — paylaşılan response cache + rate-limit sayaçları  
2. **Kuyruk** — ağır işler (Steam achievement tarama, PSN full trophy sync, YouTube uploads sync) arka planda  
3. **Docker Compose** — `app` + `redis` (+ isteğe bağlı worker) lokal / staging tek komut  
4. **Warm / cron** — owner veya sık kullanılan profilleri periyodik yenile

## Plan (yapılacaklar — öncelik)

### P0 — Hafif, kod içi

- [ ] Steam / PSN / panel özet için **TTL’li response cache** sözleşmesi (`server/utils/cache.ts` → önce memory, sonra Redis adapter)
- [ ] Client: sayfa remount’ta aynı veriyi 30–120 sn tekrar çekmeme (composables stale-while-revalidate)
- [ ] Steam `recently-played` / `player-summary` / owned-games için sunucu TTL (ör. 2–5 dk)
- [ ] PSN `titles` / `played` için sunucu TTL (ör. 5–15 dk); token refresh cache key’den bağımsız

### P1 — Redis

- [ ] `REDIS_URL` + ioredis (veya unstorage redis driver)
- [ ] Key şeması: `steam:summary:{steamId}`, `steam:recent:{steamId}`, `psn:titles:{accountId}`, `yt:hub:{channelId}`, …
- [ ] Invalidation: Hesap’tan unlink / manuel “Yenile” → ilgili key’leri sil
- [ ] Docker: `docker-compose.yml` → `redis:7-alpine` + app env

### P2 — Kuyruk (worker)

- [ ] BullMQ (Redis üstünde) veya hafif alternatif
- [ ] Job örnekleri:
  - Steam completed-suggestions tarama
  - PSN tüm title trophies sync → Firestore özet
  - YouTube channel-hub warm (quota korumalı)
- [ ] Worker process: `node server/worker` veya ayrı Nuxt/Nitro task
- [ ] UI: “son sync X dk önce” + “Şimdi yenile” (enqueue)

### P3 — Operasyon

- [ ] Staging Compose: app + redis + worker
- [ ] Cache hit/miss metrik (log veya basit admin sayacı)
- [ ] Rate-limit: Steam/PSN/YouTube için Redis sliding window
- [ ] Secret’lar Compose dışında (`.env` / host env)

## Önerilen ilk adım (küçük PR)

1. `server/utils/cache.ts` — `get/set/del` + memory impl  
2. Steam `player-summary` + `recently-played`’a 3 dk TTL  
3. Docs’ta “Yenile” butonu cache bypass (`?fresh=1` / `Cache-Control`)  
4. Sonra Redis adapter + Compose — breaking olmadan

## Bilinçli şimdilik yapmıyoruz

- Her endpoint’e körü körüne Redis (önce hot path)
- Kullanıcıya “arka planda sync” UI’sız kuyruk
- Cloud Redis ücreti / prod ops — staging Compose yeterli başlangıç

## İlişkili

- YouTube memory cache: `server/utils/youtubeApi.ts`
- Platform docs: [`steam.md`](./steam.md), [`playstation.md`](./playstation.md)
- Genel platform indeksi: [`README.md`](./README.md)
