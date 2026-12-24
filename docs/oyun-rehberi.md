# Oyun rehberleri (plan)

Oyuncuların oynadığı ve Radar'da beklediği oyunlar için Türkçe, detaylı rehber. Yapay zekâ taslağı hazırlar, site sahibi onaylar, sonra yayına çıkar ve o oyunu oynayanlara bildirim gider. Quiz düzeninin (docs/quiz.md) aynısı: aynı Gemini bağlantısı, aynı onay mantığı.

## İlk sürüm: bölümler

Görev görev tam çözüm yok (yapay zekâ en çok burada yanılır). Bölümler:

- Başlarken (ilk saatler, ilk yapılacaklar)
- Temel mekanikler (savaş, gizlilik, ekonomi…)
- Karakter gelişimi: beceriler, yetenek ağaçları, önerilen yapılar
- Önemli eşyalar, silahlar, zırhlar
- Ana hikâye (bölüm bölüm özet, spoiler kutulu)
- Yan görevler ve gizli içerikler (kaynakta varsa)
- Başarımlar (Steam açıklamalarıyla)
- Sık yapılan hatalar, ipuçları

Hangi bölümün yazılacağına kaynaklar karar verir: kaynakta karşılığı olmayan bölüm boş bırakılır.

## Tam çözüm: YouTube oynatma listesi (site sahibi verir)

Panelde oyuna bir tam çözüm oynatma listesi eklenir.

1. Liste YouTube Data API ile okunur (`YOUTUBE_API_KEY` zaten var, `integrations/youtube/youtubeApi.ts`). Yalnızca herkese açık videolar.
2. Her video ayrı iş (worker, BullMQ): Gemini videoyu doğrudan izler (YouTube adresini kabul ediyor), düşük çözünürlükte. Çıktı yapılandırılmış not: görev adı, yer, adımlar, seçimler ve sonuçları, ödüller, **videodaki dakika**.
3. Notlar birleştirilir: ana görevler, yan görevler, toplanabilirler. Rehberde her adımın yanında "videoda 12:34" bağlantısı olur, video sahibinin adı ve kanalı yazar.
4. Panelde ilerleme görünür: "12/48 video işlendi".

Kontrol edilecek: Gemini'nin YouTube videosu sınırları (ücretsiz katmanda günlük süre sınırı var), video başına maliyet, uzun videolarda bölme.

## Kaynaklar (hepsi anahtarsız ya da elde var)

| Kaynak | Ne için | Not |
| --- | --- | --- |
| Fandom / wiki.gg (MediaWiki API) | Görev, karakter, beceri, eşya sayfaları | Anahtar istemez; CC BY-SA, kaynak gösterilir |
| StrategyWiki (MediaWiki API) | Bazı oyunlarda hazır çözüm | CC BY-SA |
| Wikipedia | Oynanış, hikâye özeti | CC BY-SA |
| Steam başarımları | Başarım bölümü | Var |
| IGDB, RAWG | Tür, bitirme süresi, açıklama | Var |
| YouTube | Tam çözüm videoları | Var |
| Gemini Google araması (isteğe bağlı) | Eksik kalan bölüm | Daha pahalı, kaynak linki döner |

Fextralife gibi açık API'si olmayan siteler kazınmaz.

## Akış

1. **Seçim** worker cron, günde 1 oyun: son 2 haftada en çok oynanan + Radar'da çok bekleyen yeni çıkmış oyunlar. Site sahibi panelden elle de seçer.
2. **Toplama** kaynaklar sunucuda çekilir, metin olarak saklanır.
3. **Yazım** önce ana hat, sonra her bölüm ayrı istek. Kendi cümlelerimizle; kaynakta olmayan iddia yok; her bölümün altında kaynak linkleri.
4. **Süzme** kaynakta geçmeyen özel adlar (görev, eşya, karakter) "doğrulanmamış" işaretlenir.
5. **Onay** sahibe bildirim ("X için rehber taslağı hazır"). Yönetim → Rehberler: bölüm bölüm oku, düzelt, tek bölümü yeniden üret, onayla.
6. **Yayın** `/oyun-rehberi/<oyun>` (makale işaretlemesi), oyun sayfasından bağlantı; oynayanlara ve Radar'ında olanlara bildirim.
7. **Yenileme** büyük yama / DLC sonrası elle.

## Veri

api'de PostgreSQL tablosu `guides`: oyun, slug, durum (taslak / onaylı / gizli), bölümler, kaynaklar, oynatma listesi ve video notları, sürüm. Video işleri BullMQ kuyruğunda.

## Açık sorular

- İngilizce sürüm (şimdilik yalnızca Türkçe).
