# Oyun quizleri

Oyuncuların saat harcadığı ve başarım kazandığı, yeni ve ana akım 10 oyun için Türkçe quiz: 8 soru, 120 puan, soru başına 20 sn, oyun başına haftada 1 deneme.

## Akış

1. **Üretim** `POST /api/cron/quiz-generate` (QStash, 6 saatte bir). Her çağrı en fazla **1 oyun + 1 Gemini isteği**. Her oyunun soruları haftada bir yenilenir; sırası gelen yoksa istek atılmaz; hata olursa sonraki turda denenir. Kaynak: Wikipedia (CC BY-SA) + açıklaması olan Steam başarımları.
2. **Süzme** Kaynakta birebir geçmeyen alıntıya dayanan, biçimi bozuk veya tekrar eden sorular atılır.
3. **Onay** Yönetim → Quiz soruları. Onaylanmayan soru yayına çıkmaz. Oyun, 3 kolay + 3 orta + 2 zor onaylı soruyla açılır.
4. **Oynama** Doğru cevap, süre ve puan sunucudadır. Bir oyuncuya aynı soru ikinci kez gelmez.

### Oyun seçimi

`rank_scan_state` (sıralama cron'u) → oyuncu başına saat (en fazla 100) + başarım (en fazla 50) toplanır, yayın yılı ve Steam inceleme sayısıyla ağırlıklanır (yeni ve bilinen oyun öne geçer). Steam'de tek oyunculu modu olmayan (CS2, Dota 2, Rust…), spor / yarış ve yalnızca simülasyon olan oyunlar alınmaz. Liste 24 saat Redis'te durur. Elle eleme: `SERVICE_GAMES`.

## Veri

| Yer | İçerik |
| --- | --- |
| `quiz_games/{appId}` | Oyunun tüm soruları (tek belge) |
| `quiz_players/{uid}` | Toplam puan, görülen sorular, son sonuçlar |
| `quiz_attempts/{uid}_{appId}_{hafta}` | Haftalık deneme |
| Redis `quiz:*` | Soru bankası (24 sa), oyun listesi (30 dk), oyuncu listesi (5 dk), süren quiz (8 gün) |

Koleksiyonlara istemci erişemez; `firestore.rules` değişikliği gerekmez (tanımsız koleksiyon kapalıdır).

## Kurulum

1. `GEMINI_API_KEY` (aistudio.google.com) → `.env` ve Vercel Environment Variables. İsteğe bağlı `GEMINI_MODEL` (varsayılan `gemini-3.5-flash-lite`; yoğunlukta `gemini-3.1-flash-lite` ile dönüşümlü denenir).
2. QStash → Create Schedule
   - **Destination:** `https://www.npmrungame.com/api/cron/quiz-generate`
   - **Cron:** `0 */6 * * *` (6 saatte bir) · **Method:** `POST` · **Timeout:** 60s · **Retries:** 0
   - **Headers:** `Upstash-Forward-Authorization: Bearer <CRON_SECRET>`

Kod: `server/utils/quizGenerate.ts`, `quizBank.ts`, `quizPlay.ts`, ortak kurallar `app/utils/quiz.ts`.
