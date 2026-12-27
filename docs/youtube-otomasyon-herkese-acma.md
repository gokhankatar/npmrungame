# YouTube Otomasyonunu Herkese Açma — Plan

**Amaç:** YouTube bölüm (chapter) + başlık/açıklama otomasyonunu yalnızca kanal
sahibine değil, **YouTube hesabını yazma iznyle bağlayan her kullanıcıya** açmak;
maliyet ve API kotasını jeton/kota ile sınırlamak.

> Durum: PLAN. Kod tarafının çoğu altyapısı hazır; asıl engel Google doğrulaması.

---

## 1. Mevcut durum — neyin hazır olduğu

| Parça | Durum | Yer |
|---|---|---|
| Kullanıcı başına OAuth + force-ssl (yazma) | ✅ var | `server/api/youtube/oauth/start.get.ts` (`write=1`), state'e `uid` gömülü |
| Her kullanıcının refresh/access token'ı (şifreli) | ✅ var | `user_secrets`: `youtubeRefreshToken`, `youtubeAccessToken` |
| Motor kullanıcı başına çalışıyor | ✅ var | `engine.ts` → `getOwnerAccessToken(uid)`, `autoWriteJob(uid, …)` |
| ASR (çözümleme) jetonu — kullanıcı başına | ✅ var | `asrQuota.ts` → `ensureAsrQuota(uid)`, `spendAsrQuota(uid)` |
| Aylık bölümleme hakkı (quota) göstergesi | ✅ var | chapters sayfası `quota` (`left/limit`, `unlimited`) |
| YouTube API birim bütçesi | ⚠️ **app geneli** | `ytUnits.ts` → `ytBudgetExceeded(cost)`, `ytQuotaBlocked()` |
| Gate | ⛔ tek UID'ye kilitli | `isChannelOwner(uid)` — tüm chapters endpoint'leri + arayüz |

**Sonuç:** Boru tesisatı büyük ölçüde hazır. Açmak için gereken kod işi mütevazı.

---

## 2. Asıl engeller (kod değil, operasyonel)

1. **Google OAuth doğrulaması (force-ssl = hassas kapsam) — EN KRİTİK.**
   Doğrulanmadan yalnızca test kullanıcıları (≤100) izin verebilir; diğerleri
   korkutucu "doğrulanmamış uygulama" ekranı görür. Gerekenler: gizlilik
   politikası, OAuth onay ekranı bilgileri, tanıtım videosu, (hassas kapsamda)
   olası güvenlik değerlendirmesi. **Bu adım Gökhan'da.**
2. **YouTube Data API günlük kotası:** varsayılan 10.000 birim/gün, **tüm
   uygulama ortak**. videos.update ~50, videos.list ~1, playlistItems ~1…
   Çok kullanıcıda tavana hızlı vurulur → kullanıcı başı bütçe + Google'dan kota
   artışı talebi gerekebilir.
3. **Gemini/ASR maliyeti:** her çözümleme para harcar → jeton ile sınırla.

---

## 3. Yapılacaklar (kod)

### 3.1 Gate'i değiştir — "owner" yerine "yazma izinli + kotalı"
- [ ] `isChannelOwner(uid)` kontrollerini yeni bir `canUseChapters(uid)` ile
      değiştir: kullanıcının `youtubeRefreshToken`'ı var **ve** force-ssl kapsamı
      alınmış **ve** jeton/kotası > 0.
- [ ] Etkilenen uçlar: `config.get/post`, `generate`, `autowrite`, `preview`,
      `dismiss`, `skip`, `jobs`, `playlists`, `videos` (hepsinde aynı satır).
- [ ] force-ssl alınmış mı? OAuth callback'te verilen scope'u kullanıcıda sakla
      (`youtubeScopes` / `youtubeCanWrite`), gate onu kontrol etsin.

### 3.2 Kota/jeton — kullanıcı başına
- [ ] `ytUnits.ts` app-geneli bütçeyi **iki katmanlı** yap: (a) kullanıcı başı
      günlük/aylık birim bütçesi, (b) app geneli sert tavan (10k'yı korur).
      `guardYtQuota(cost)` artık `uid` alsın.
- [ ] Aylık bölümleme hakkı (`quota`) sahibe `unlimited`, diğerlerine sınırlı
      kalsın (zaten böyle; eşikleri netleştir).
- [ ] ASR jetonu zaten kullanıcı başına — sadece gate açılınca otomatik devreye
      girer, ek iş yok.

### 3.3 Arayüz (chapters.vue)
- [ ] `!isOwner` → "Bu alan kanal sahibine özel." bloğunu kaldır; yerine
      **"YouTube'u yazma iznyle bağla"** akışı + jeton/kota göstergesi.
- [ ] Owner'a `Sınırsız`, kullanıcıya `kalan hak / limit` + günlük birim göstergesi
      (bileşen zaten var, sadece `isOwner` koşulunu gevşet).
- [ ] Mobil görünümü kontrol et.

### 3.4 Güvenlik / kötüye kullanım
- [ ] Kullanıcı yalnız **kendi** kanalının videolarını işleyebilsin (token kendi
      kanalına ait; başka kanala yazamaz — force-ssl zaten kendi kanalıyla sınırlı).
- [ ] rateLimit başlıkları zaten `:${uid}` — kullanıcı başına; eşikleri gözden geçir.
- [ ] İş kuyruğu (job) kullanıcı başına izole mi? `engine.ts` job anahtarlarını
      doğrula (uid ile ayrışmalı).

### 3.5 Cron / otomatik tarama
- [ ] Otomatik tarama (site-cron → `/api/cron/...`) şu an sahip için. Çok kullanıcıya
      açılınca: her bağlı kullanıcıyı sırayla, app-geneli kota tavanına saygıyla tara.
      Kota dolunca durup ertesi güne bırak (mekanizma `ytQuotaBlocked` ile zaten var).

---

## 4. Sıra önerisi
1. **Önce Google doğrulamasını başlat (Gökhan).** Bu uzun sürer; paralelde kod ilerler.
2. Kod: gate → `canUseChapters`, kota iki katmanlı, scope saklama (3.1 + 3.2).
3. Arayüz: bağlama akışı + göstergeler (3.3).
4. Test kullanıcılarıyla (≤100) canlı deneme.
5. Google onayı gelince herkese aç; cron'u çok kullanıcıya çevir (3.5).

---

## 5. Açık kararlar
- Kullanıcı başı aylık ücretsiz hak kaç bölüm? (ör. 10/ay ücretsiz, sonrası?)
- Günlük API birim tavanı kullanıcı başına nasıl bölünür?
- Ücretli kademe olacak mı, yoksa sadece ücretsiz kota mı?
