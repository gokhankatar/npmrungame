# Boşta otomatik veri doldurma (plan)

**Durum:** CANLI (27 Aralık 2026 — sürüm 11.7.1). Worker cron `backfill-catalog` (`8-59/20 * * * *`) → `/api/cron/backfill-catalog`; fire-and-forget + Redis kilidi. Oyun tarafı (IGDB `igdb_ttb`) devreye alındı; günlük özet maili TR 09:00 sonrası ilk turda bir önceki günün istatistikleriyle gider. Kod: `apps/web/server/utils/modules/catalog/backfill.ts`. TMDB/medya tarafı ileride.

## Amaç

Sunucu sakinken (kullanıcılar aktif aramıyorken, kuyrukta iş yokken), dış servislerden (IGDB, TMDB) çekip kendi PostgreSQL'imize yazdığımız verilerden **eksik kalanları** düzenli aralıklarla otomatik doldurmak. Böylece bir oyunu/medyayı ilk görüntüleyen kullanıcı beklemez (veri zaten hazır) ve eşleşmeyen ("miss") kayıtlar zamanla kapanır.

## Kritik: darboğaz CPU değil, dış API kotası

Sunucunun "rahat" olması (CPU boş) belirleyici değil. Asıl sınır **IGDB (Twitch, ~4 istek/sn) ve TMDB oran limitleri** + canlı kullanıcı istekleriyle yarışmamak. "Sakin an" = dış API bütçesi uygun + trafik düşük, diye düşünülmeli.

## Ne doldurulur? (sınır)

**"Her şeyi tara" DEĞİL** — IGDB'de yüz binlerce oyun var, hepsini çekmek anlamsız. Sadece **sistemde zaten adı geçen ama verisi eksik** olanlar:

- Kullanıcı kütüphaneleri / listeleri / Keşfet / Radar'da geçen oyun ID'leri
- Bunlardan `igdb_ttb` (bitirme süresi) / eşleşmesi **olmayan** ya da `fetchedAt`'i çok eski olanlar
- Film/dizi tarafında TMDB eşleşmesi eksik olanlar

Bu sınırlı, değerli bir küme.

## Nasıl (güvenli iskelet)

1. **Yeni worker cron** → `/api/cron/backfill-catalog` (SITE_CRONS'a; ör. 20 dk'da bir ya da gece TR saatlerinde sık). Cron'lar worker → sitedeki `/api/cron/*` deseniyle (CLAUDE.md), **lokalde çalıştırılmaz**.
2. **Boşta kontrolü:** BullMQ kuyruğu ~0 **ve** son dakikalardaki istek trafiği düşükse devam; değilse hemen çık (no-op). Trafik/kullanım verisi zaten var (traffic / apiUsage).
3. **Küçük parti + nefes:** tur başına sabit N (ör. 30–50) kayıt; dış çağrılar arası rate-limit'e uygun bekleme; günlük sert bütçe.
4. **Dedupe:** `docCommit` `mustNotExist`/`ifRev` + `fetchedAt` TTL kontrolü → aynı key'i (igdbId / appId / medya id) tekrar yazma/çekme. **Miss backoff:** kalıcı bulunamayanı her turda deneme; ayda bir gibi seyrek dene (kota yakma).
5. **Öncelik:** önce aktif kütüphane/liste oyunları → trending/Keşfet → uzun kuyruk.

## Mail bildirimi (Gökhan istedi)

Sistem bir doldurma turu yapınca Gökhan'a bilgi maili atsın — ör. *"Sakin zamanda IGDB'den 1200 veri kendi sunucuna başarıyla yazıldı"*. Mevcut SMTP altyapısı kullanılır.

- **Öneri:** her turda değil, **günlük özet** maili (spam olmasın): gün içinde kaç kayıt dolduruldu (tür bazında), kaç miss denendi/kapandı, kota durumu. Anlık mail sadece hata/kota-doldu gibi dikkat gereken durumda.

## Güvenlik / sınırlar

- Kendi PostgreSQL'imize yazar; Firestore'a yazma/silme, gerçek mail dışı yan etki yok. IGDB/TMDB read-only.
- Kota aşımına karşı günlük sert bütçe + boşta kontrolü şart.

## Değer beklentisi (dürüst)

On-demand zaten ilk görüntülemeden sonra cache'liyor. Bu backfill esas olarak **ilk izleyiciye anında veri** + **miss'leri zamanla kapatma** sağlar. Faydalı ama sessiz bir iyileştirme; "devrim" değil. Risk düşük, tek dikkat kota.
