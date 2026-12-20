# Kendi oyun kataloğumuz — plan

Durum: plan (20 Aralık 2026), kod yok. Sıra: Firebase geçişi ve masaüstü 1.0.0 bittikten sonra.

## Fikir

Bir üye Elden Ring'i açınca veri dış servisten bir kez gelir ve kendi PostgreSQL'imize yazılır. Sonraki herkes bizden okur:
daha hızlı açılır, dış servisin istek sınırına takılmayız, servis kapalıyken de site çalışır.

## Bugün ne var

| Veri | Kaynak | Şu an |
|---|---|---|
| Bitirme süresi | IGDB | Zaten böyle çalışıyor: Redis → `igdb_ttb` → IGDB (`timeToBeat.ts`). Plan bu düzenin genişletilmişi |
| Steam / ad → IGDB eşleşmesi | IGDB | Kalıcı (`igdb_steam_map`, `igdb_name_map`) |
| Liste kartı bilgisi | IGDB | Yalnızca Redis, 7 gün |
| Arama | IGDB, yedek RAWG | Yalnızca Redis, 24 saat |
| **Oyun detayı ve ekran görüntüleri** | IGDB, yedek RAWG | **Hiç saklanmıyor: her açılışta dışarı gidiyor** (en büyük kazanç burada) |
| Fiyat | Steam mağazası, ITAD | Redis, kısa süre. Böyle kalmalı |

HowLongToBeat'in resmi API'sini bulamadık ve sitede çağırmıyoruz; süreler IGDB'den geliyor, birkaç eksik oyun elle girildi. Otomatik çekme eklenmeyecek.

## Önce: kullanım koşulları (kod yazmadan)

Reklam açılınca site ticari sayılır. Aşağıdakiler **resmi sayfadan okunup buraya yazılmadan** kalıcı saklama genişletilmez:

- [ ] **IGDB (Twitch):** veriyi saklama, kaynak gösterme ve ticari kullanım koşulu. İkincil kaynaklar ticari kullanım için ortaklık gerektiğini söylüyor, resmi sayfadan doğrulanamadı. Gerekiyorsa başvur; webhook ve toplu veri erişimini de sor
- [ ] **RAWG:** kendi sayfaları çelişiyor (koşullar küçük projeye ticari izin veriyor, fiyat sayfası ücretsiz planı "ticari olmayan, ayda 20.000 istek" diye yazıyor). Öneri: RAWG verisini kalıcı kataloğa **yazma**, yalnızca yedek olarak kalsın
- [ ] **Steam ve ITAD:** saklama koşulu. Üyeye ait veri (kütüphane, başarım) bu kataloğun dışındadır

## Mimari

```
sayfa → site → Redis (sıcak kopya) → games tablosu → yoksa IGDB
                                          │
                                          └─ eski mi? eldekini hemen göster, yenilemeyi kuyruğa at
worker: catalog kuyruğu (BullMQ) → tek sıra, en fazla 3 istek/sn → games'e yaz → Redis'i tazele
```

Temel kurallar:

1. **Ziyaretçi bekletilmez.** Kayıt varsa, eski bile olsa hemen gösterilir; yenileme arkada olur. Yalnızca ilk kez açılan oyun dışarıyı bekler.
2. **Tek kapı.** IGDB'ye yalnızca worker'daki tek sıra gider. Bugün sıra her web kopyasında ayrı (3 kopya = sınırın 3 katı); bu iş onu da çözer. Bekleyen ziyaretçinin isteği önce, toplu doldurma sonra.
3. **Aynı oyun bir kez istenir.** 50 kişi aynı anda açsa kuyruğa tek iş düşer (`jobId = igdb:{id}`).
4. **"Yok" da saklanır** (7 gün), olmayan oyun tekrar tekrar sorulmaz.
5. **IGDB'ye ulaşılamazsa** eldeki veri silinmez.

### Tablolar (Prisma)

- `games`: `igdbId` (anahtar), `slug`, `name`, `kind` (oyun, ek paket, remake…), `parentId`, `releaseAt`, `coverId`, `rating`, `ratingCount`, `data` (JSON: özet, türler, platformlar, stüdyo, ekran görüntüsü kimlikleri, videolar), `ttb`, `dataVersion`, `sourceUpdatedAt`, `fetchedAt`, `refreshAt`, `views`
- `game_names`: `igdbId`, `name`, `key` (normalize ad), `kind` (ad / alternatif ad). Arama bunun üstünden: `pg_trgm` benzerlik dizini
- `game_links`: `provider` (steam, psn, xbox, epic, nintendo, rawg), `externalId`, `igdbId` (0 = eşleşme yok), `checkedAt`. `igdb_steam_map` ve `igdb_name_map` buraya taşınır

`views` her açılışta tek tek yazılmaz; Redis'te sayılıp 5 dakikada bir toplu eklenir.

Görseller indirilmez, IGDB'nin resim adresi kullanılmaya devam eder; yalnızca kimliği saklanır.

### Ne sıklıkla yenilenir

| Oyun | Yenileme |
|---|---|
| Çıkmamış ya da son 3 ayda çıkmış | günde bir |
| Son 2 yıl, ya da çok açılan | haftada bir |
| Eski ve durağan | 90 günde bir |
| 1 yıldır kimsenin açmadığı | yalnızca açılınca |

Fiyat, indirim ve anlık oyuncu sayısı kataloğa girmez; kısa süreli Redis'te kalır.

### Nasıl dolar

1. **Kullandıkça:** açılan, aranan, listeye eklenen her oyun.
2. **Bizde zaten olanlar:** üyelerin listeleri ve kütüphaneleri.
3. **Arka planda:** en popüler 10.000 oyun, gece, boş kapasiteyle. Tek istekte 500 oyun geldiği için toplam 20 istek civarı; alt veriler istenirse daha fazla.

### Arama

Önce bizim tablo. Yeterli ve iyi eşleşen sonuç varsa dışarı gidilmez. Az sonuç varsa IGDB'ye de sorulur, gelenler kataloğa eklenir ve aynı sıralama kuralıyla birleştirilir. Yeni duyurulan oyun kaçmasın diye aynı arama günde en fazla bir kez dışarıda da denenir.

## Aşamalar

- [ ] **0. Ölç:** IGDB / RAWG isteği, süresi ve hatası sayılsın; hangi sayfa kaç istek atıyor görülsün. Koşullar okunsun (yukarıda)
- [ ] **1. Oyun detayı:** `games` + `game_links`, worker'da tek sıra, detay ve ekran görüntüleri katalogdan. Eski `igdb_ttb` ve eşleşme kayıtları taşınır, 0 fark aranır
- [ ] **2. Arka plan:** yenileme kuyruğu, toplu doldurma, admin özetinde kart (kaç oyun, bugün kaç istek, kaç hata)
- [ ] **3. Arama:** `game_names` + `pg_trgm`. Eski arama ile yan yana 200 gerçek aramada karşılaştır; sonuç kötüleşirse açma
- [ ] **4. Listeler:** keşfet, filtre, radar ve liste kartları katalogdan. RAWG yedeği gerekmiyorsa kaldır

## Bitti sayılması için

- Kayıtlı oyunun detayı sunucuda 50 ms altında
- Oyun detayı isteklerinin %90'ından fazlası dışarı çıkmadan karşılanıyor
- IGDB kapatılınca kayıtlı oyunların sayfası açılmaya devam ediyor

## Yer ve maliyet

Oyun başına yaklaşık 5–10 KB varsayımıyla 50.000 oyun ~0,5 GB; sunucuda 100 GB'tan fazla boş yer var. Ek sunucu gerekmez. Gece yedeği büyüyeceği için katalog tabloları yedeğe girmez: kaybolursa yeniden doldurulur.

## Riskler

- **Koşullar:** ortaklık gerekirse ve gelmezse saklama süresi kısaltılır; kod aynı kalır, yalnızca yenileme ve silme süresi değişir.
- **Yanlış eşleşme kalıcı olur:** adı birebir tutmayan oyun eşlenmez (bugünkü kural) ve yönetimden elle düzeltilebilir.
- **Eski veri:** oyun sayfasına yalnızca yöneticiye görünen "yenile" düğmesi.
