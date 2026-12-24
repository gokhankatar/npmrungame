# Yol haritası: tempo eşleşmesi, co-op ortağı ve Bitirme Ligi

Durum: **plan**. Sıra: Oyuncu Kimliği + fiyat alarmı canlıya çıktıktan ve oyun temposu verisi birikince (en az 2–3 hafta).

## Neden

Oyuncuların en büyük derdi oyun bulmak değil, **oyunu bitirmek ve birlikte oynayacak birini bulmak**. Elimizde bunun için başka sitede olmayan bir veri var: oyun temposu. Worker her 15 dakikada kimin ne kadar, hangi saatlerde oynadığını kaydediyor (`discover_scan_state.tempo`, `app/utils/games/playTempo.ts`). Bu veriyle oyuncuları **saatlerine ve oynama hızlarına göre** eşleştirebiliriz.

## Hazır olanlar

- **Tempo kaydı:** gün gün dakika, saat dağılımı (`hours[24]`), oturumlar, Steam son 2 hafta. 180 gün saklanıyor.
- **Tempo profili:** `tempoProfile()` haftalık süre, aktif gün sayısı, ortalama oturum, en yoğun saat ve saat payları döner.
- **Oynama planı:** `planSchedule()` bir oyunun ne zaman biteceğini tahmin eder (`/dashboard/oynama-plani`).
- **Arkadaşlar, mesajlar, bildirimler, oyun hediyesi:** eşleşme ve ödül için gereken altyapı var.

## Aşama 1: Tempo eşleşmesi (“Senin gibi oynayanlar”)

**Ne:** Aynı oyunu oynayan ya da listesinde tutan, oynama saatleri benzeyen oyuncuları gösterir.

- Benzerlik puanı = saat payları (`hourShare`) arasında kosinüs benzerliği × 0,6 + haftalık süre yakınlığı × 0,25 + ortak oyun sayısı × 0,15.
- Yalnızca tempo kaynağı `tracked` ya da `mixed` olanlar ve profili herkese açık üyeler eşleşir.
- Sonuç Redis'te kullanıcı başına 6 saat önbelleklenir. Günde bir kez worker'da toplu hesaplanır, istekte hesaplanmaz.
- **Arayüz:** profilde ve Oynama planı sayfasında “Akşam 21–24 arası oynayan 8 kişi Elden Ring'de” kartı. Tıklayınca liste, arkadaş ekle düğmesi.

**Gizlilik:** Saat bilgisi kaba gösterilir (“akşamcı”, “gece kuşu”, “hafta sonu oyuncusu”). Kesin saat ve gün kimseye gösterilmez. Ayarlarda “Tempomla eşleştirilmek istemiyorum” seçeneği olacak (varsayılan açık mı kapalı mı, başlamadan Gökhan'a sor).

## Aşama 2: Co-op ortağı bulucu

**Ne:** Co-op oyunu için “bu akşam kim müsait?” sorusuna cevap.

- IGDB'den oyunun co-op / online çok oyunculu bilgisini al (`game_modes`, `multiplayer_modes`), `gameFacts` önbelleğine ekle.
- Kullanıcı bir co-op oyununda “Ortak arıyorum” der. Saat aralığı otomatik tempodan önerilir, istersen değiştirirsin.
- Eşleşenlere bildirim gider (yeni tip `coop_match`). Kabul edince ikisi arasında sohbet açılır.
- İlan 48 saat sonra kendiliğinden kapanır. Aynı kişiye günde en fazla 3 ilan bildirimi.
- **Kötüye kullanım:** engelleme ve şikâyet mevcut sohbet altyapısından gelir. İlan başına rate limit.

## Aşama 3: Bitirme Ligi

**Ne:** Aylık lig. Oynadığın oyunu bitirdikçe puan alırsın. Biriktirmek değil, **bitirmek** ödüllenir.

- Puan = bitirilen oyunun IGDB ana hikâye süresi (saat), en fazla 60. Erken çıkmış, eski oyunlara (backlog) +%25.
- Kanıt: otomatik takip zaten “Bitirdiklerim”e alıyor (`docs/otomatik-oyun-takibi.md`). Elle eklenen bitirmeler puan almaz ya da yarım puan alır; hile yapılmasın.
- Ligler tempoya göre ayrılır: **Hafta sonu** (haftada < 6 sa), **Düzenli** (6–15 sa), **Maraton** (> 15 sa). Böylece az oynayan da kazanabilir.
- Ay sonunda her ligin ilk 3'ü rozet alır. İlk kişiye oyun hediyesi (mevcut hediye akışı, `/dashboard/oyun-hediyesi`).
- Sayfa: `/bitirme-ligi` herkese açık sıralama, panelde “Bu ay ligdeki yerin” kartı.

## Aşama 4 (bonus): Spoiler'sız yardımcı

**Ne:** “Nerede takıldım” sorusuna, oyunda nerede olduğuna göre spoiler vermeden ipucu.

- Mevcut oyun rehberleri (`docs/oyun-rehberi.md`) bölüm bölüm ayrılmış. Kullanıcı bölümünü seçer, yapay zekâ yalnızca o bölüme ve öncesine bakar.
- Üç kademe: hafif ipucu, açık ipucu, tam çözüm. Her kademe ayrı tıklama ister.
- Maliyet: kullanıcı başına günlük soru sınırı. Model ve kota kararını başlamadan Gökhan'la konuş.

## Ölçüm

Her aşamada başarıyı şuna bakarak ölçeriz:

| Aşama | Bakılacak sayı |
|---|---|
| Tempo eşleşmesi | Eşleşme kartından arkadaş ekleme oranı |
| Co-op ortağı | İlanların kaçında sohbet başladı |
| Bitirme Ligi | Aylık bitirilen oyun sayısı, ligdeki kişi sayısı |
| Spoiler'sız yardımcı | Soru başına maliyet, tekrar kullanım |

## Açık sorular

- Tempo eşleşmesi varsayılan açık mı olsun, kapalı mı?
- Bitirme Ligi'nde PlayStation ve Xbox bitirmeleri de sayılsın mı? Kupa ve başarım verisi var, ama “bitirdi” tespiti platforma göre farklı.
- Hediye bütçesi aylık ne kadar?
