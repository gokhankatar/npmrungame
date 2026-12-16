# Altyapı: cache, kuyruk, Redis

## Canlı gerçeklik (önemli)

Site **Vercel**’de. Vercel’de yanında Docker Redis **çalıştırılmaz**.

| Ortam | Redis |
| --- | --- |
| Lokal | `docker compose up -d redis` → `REDIS_URL=redis://127.0.0.1:6379` |
| Canlı (npmrungame.com) | **Upstash Redis (ücretsiz)** → `REDIS_URL=rediss://...` Vercel env |

`REDIS_URL` yoksa cache **memory**’ye düşer (fonksiyonlar çalışır, Vercel instance’lar arası paylaşılmaz).

## Şu an kodda

- `server/utils/cache.ts` — get/set/del + `cached()` + Redis (`REDIS_URL`)
- Steam TTL: summary 2dk · recent 3dk · owned 5dk · wishlist 10dk · friends 90sn · completed-suggest 15dk
- PSN TTL: titles/played 10dk · trophies/wishlist/completed-suggest 15dk (token cache’e yazılmaz)
- YouTube hub/stats/videos → Redis (15 dk)
- FX USD/TRY → 1 saat
- `?fresh=1` / body `fresh` → cache bypass
- Response header: `X-Cache: hit|miss|bypass`

## Adım adım — canlı Redis (Upstash)

### 1) Upstash hesabı

1. https://upstash.com → Sign up (GitHub ile olur)
2. **Create Database** / Redis
3. Region: **Europe (Frankfurt veya yakın EU)** seç
4. Free / pay-as-you-go (free tier yeterli)
5. Create

### 2) URL kopyala

Database → **Details** → **Redis URL** / **Connect**

- Tipik format: `rediss://default:XXXX@xx-xx-xx.upstash.io:6379`
- `rediss://` (çift s) = TLS — Vercel için doğru olan bu

### 3) Vercel’e ekle

1. https://vercel.com → npmrungame projesi
2. **Settings → Environment Variables**
3. Name: `REDIS_URL`
4. Value: Upstash’ten kopyaladığın URL
5. Environment: **Production** (+ Preview istersen)
6. Save
7. **Deployments → … → Redeploy** (env yeni deploy’da yüklenir)

### 4) Doğrula

1. Canlıda Steam paneline gir
2. DevTools → Network → `/api/steam/owned-games` veya `player-summary`
3. İlk istek: response header `X-Cache: miss` (veya yoksa yine Steam’den geldi)
4. 2. istek (TTL içinde): `X-Cache: hit` → Redis çalışıyor

### 5) Lokal (opsiyonel)

```bash
docker compose up -d redis
```

`.env`:

```env
REDIS_URL=redis://127.0.0.1:6379
```

`npm run dev` yeniden başlat.

## Sonraki (henüz yok)

- [ ] PSN titles / played TTL (çoğu var; gözden geçir)
- [ ] BullMQ kuyruk (Steam achievement tarama) — Vercel’de ayrı worker veya QStash gerekir
- [x] Manuel “Yenile” UI → `fresh: 1` (Xbox başarım sayfası)
- [ ] Keşfet özet feed + Redis — bkz. [scaling-architecture.md](./scaling-architecture.md)
- [x] Xbox achievements + presence Redis / soft-fail
- [x] PSN presence soft-fail + uzun TTL

## Bilinçli şimdilik

- Her endpoint’e Redis yok — hot Steam/PSN/Xbox path önce
- Tam job worker yok — önce cache + cron
- Xbox CDN ikonları istemcide; 502/timeout’ta glyph fallback

> Ölçek / VPS / kuyruk / bilinen 502 gürültüsü: [`scaling-architecture.md`](./scaling-architecture.md)
