# Oyun quizleri

Oyuncuların saat harcadığı ve başarım kazandığı, yeni ve ana akım 10 oyun + site sahibinin ekledikleri için Türkçe quiz: 8 soru, soru başına 20 sn, oyun başına haftada her zorluk 1 kez, yalnızca yukarı doğru (Kolay → Orta → Zor; bitirilen zorluğun altı kapanır, Zor bitince quiz o hafta kapanır). Her deneme ayrı puan getirir; görülen soru tekrar gelmez, bu yüzden üç zorluk için ~24 onaylı soru gerekir.

Zorluğu oyuncu seçer: Kolay 80, Orta 120, Zor 160 puan (doğru başına 10 / 15 / 20). Tam puan hatasız bitince alınır; yanlış ya da yarım quiz hiçbir şey eksiltmez.

## Akış

1. **Üretim** `POST /api/cron/quiz-generate` (QStash, 6 saatte bir). Her çağrı en fazla **1 oyun + 1 Gemini isteği**. Her oyunun soruları haftada bir yenilenir; sırası gelen yoksa istek atılmaz; hata olursa sonraki turda denenir. Kaynak: Wikipedia (CC BY-SA) + açıklaması olan Steam başarımları.
2. **Süzme** Kaynakta birebir geçmeyen alıntıya dayanan, biçimi bozuk veya tekrar eden sorular atılır.
3. **Onay** Yönetim → Quiz yönetimi. Onaylanmayan soru yayına çıkmaz. Bir zorluk, o seviyeden en az 2 ve toplam 8 uygun soru varsa açılır; eksik sorular en yakın seviyeden tamamlanır (`quizMix`).
4. **Oynama** Doğru cevap, süre ve puan sunucudadır. Bir oyuncuya aynı soru ikinci kez gelmez.
5. **Yansıma** Quiz bitince rozetler hemen, sıralama puanı (`3 × √toplam quiz puanı`) `rank_dirty` işaretiyle bir sonraki sıralama turunda (≤ 15 dk) güncellenir.

6. **Davet** Hesabı en az 1 günlük olup hiç quiz başlatmamış oyuncuya rozet turunda (2 saatte bir) tek seferlik `quiz_invite` bildirimi gider; `registered_users.quizInviteAtMs` tekrarını önler, ilk quiz bitince bildirim silinir.

### Site sahibinin kontrolü

Quiz yönetimi: Steam'de arayıp en fazla 5 oyun seçerek üretme (sırayla, oyun başına 1 istek), ek soru üretme, gizleme / gösterme, silme. Silme tüm soruları kaldırır, belge `deleted: true` olarak kalır (otomatik üretim geri getirmesin, sonuçlarda oyun adı görünsün). Gizli ve silinmiş oyuna cron soru üretmez.

### Oyun seçimi

`rank_scan_state` (sıralama cron'u) → oyuncu başına saat (en fazla 100) + başarım (en fazla 50) toplanır, yayın yılı ve Steam inceleme sayısıyla ağırlıklanır (yeni ve bilinen oyun öne geçer). Steam'de tek oyunculu modu olmayan (CS2, Dota 2, Rust…), spor / yarış ve yalnızca simülasyon olan oyunlar alınmaz. Liste 24 saat Redis'te durur. Elle eleme: `SERVICE_GAMES`.

### Film ve dizi

Aynı motor; numara ayırır: film `1.000.000.000 + Wikipedia sayfa no`, dizi `1.500.000.000 + …` (`quizKind`). Liste, kategoriler ve afişler kodda sabittir (`packages/shared/src/quizMediaList.ts`, `quizMedia.ts`), kaynak sayfalar `packages/shared/src/quizMediaPages.ts`: sayfa açılırken dış servise gidilmez. Üçlemeler tek quizdir, her filmin sayfası ayrı kaynaktır. Cron bir oyun, bir film/dizi sırasıyla çalışır; 36 sorusu olan film/dizi bir daha üretilmez. Yeni eser eklemek için iki dosyaya birer satır yeter.

## Veri

İki sistem yan yana duruyor, hangisinin çalıştığını `QUIZ_BACKEND` seçer (docs/altyapi-tasima-plani.md → Aşama 3). Aşağıdaki tablo eski sistem (`firestore`); yenisi PostgreSQL tabloları `quiz_*`, kod `apps/api/src/modules/quiz`.

| Yer | İçerik |
| --- | --- |
| `quiz_games/{appId}` | Oyunun tüm soruları (tek belge) |
| `quiz_players/{uid}` | Toplam puan, görülen sorular, son sonuçlar |
| `quiz_attempts/{uid}_{appId}_{hafta}_{zorluk}` | Haftalık deneme (zorluk başına; 51. haftadan kalanlar zorluksuz kimlikte) |
| Redis `quiz:*` | Soru bankası (24 sa), oyun listesi (30 dk), oyuncu listesi (5 dk), süren quiz (8 gün) |

Koleksiyonlara istemci erişemez; `firestore.rules` değişikliği gerekmez (tanımsız koleksiyon kapalıdır).

## Kurulum

1. `GEMINI_API_KEY` (aistudio.google.com) → `.env` ve Vercel Environment Variables. İsteğe bağlı `GEMINI_MODEL` (varsayılan `gemini-3.5-flash-lite`; yoğunlukta `gemini-3.1-flash-lite` ile dönüşümlü denenir).
2. QStash → Create Schedule
   - **Destination:** `https://www.npmrungame.com/api/cron/quiz-generate`
   - **Cron:** `0 */6 * * *` (6 saatte bir) · **Method:** `POST` · **Timeout:** 60s · **Retries:** 0
   - **Headers:** `Upstash-Forward-Authorization: Bearer <CRON_SECRET>`

Kod: `apps/web/server/utils/modules/quiz/quizGenerate.ts`, `quizBank.ts`, `quizPlay.ts`, ortak kurallar `apps/web/app/utils/quiz/quiz.ts`.
