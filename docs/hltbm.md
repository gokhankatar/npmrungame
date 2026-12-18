Npmrungame — Oyun Tamamlama Analizi

Claude'a görev

Mevcut npmrungame.com projesinin kodunu ve oyuncu analiz algoritmasını incele. Oyuncuların oyunları bitirip bitirmediğini değerlendirmek için oyunların ortalama tamamlanma sürelerini dış kaynaklardan alıp mevcut algoritmaya entegre et. Mevcut mimariyi, platform entegrasyonlarını ve çalışan özellikleri koru. Yeni bir proje oluşturma.

Amaç: PlayStation, Steam, Xbox, Epic Games ve Nintendo'dan erişilebilen oynama süreleri ve başarımlar ile oyunların ortalama bitirme sürelerini karşılaştırarak anlamlı oyuncu istatistikleri üretmek.

1. Araştırılacak kaynaklar

Birinci tercih: IGDB (resmî API)

•	API dokümantasyonu: https://api-docs.igdb.com/#game-time-to-beat
•	Geliştirici konsolu: https://dev.twitch.tv/console
•	API kullanım koşulları ve ticari kullanım: https://www.igdb.com/faq
•	Oyun süreleri endpoint'i: POST https://api.igdb.com/v4/game_time_to_beats
•	Oyun ve platform eşleştirme: https://api-docs.igdb.com/#external-game

IGDB'nin sunduğu alanlar:

Alan	Anlamı
game_id	IGDB oyun ID'si
hastily	Ana hikâyeyi bitirme ortalaması
normally	Ana hikâye ve yan içerik ortalaması
completely	%100 tamamlama ortalaması
count	Toplam süre bildirimi sayısı
updated_at	Verinin son güncellenme zamanı

Süreler saniye cinsindendir. Uygulamanın mevcut süre birimine dönüştür.

Örnek sorgu gövdesi:

fields game_id,hastily,normally,completely,count,updated_at;
where game_id = 12345;

Buradaki 12345 yalnızca örnek ID'dir. Gerçek oyun ID'si mevcut katalog ve eşleştirme sisteminden bulunmalıdır.

Twitch Client ID ve Client Secret ile sunucu tarafında OAuth uygulama token'ı al. IGDB'nin güncel API belgelerine göre entegrasyonu gerçekleştir. Resmî dokümantasyon saniyede dört istek ve en fazla sekiz eşzamanlı açık istek limiti belirtiyor. Mevcut altyapıya uygun rate limiting ve önbellek kullan. Gizli anahtarları frontend'e koyma.

IGDB FAQ sayfası yerel cache kullanımına izin veriyor ve görünür kaynak atfı istiyor. Ticari proje/gelir modeli söz konusu olduğunda güncel ortaklık koşullarını da doğrula.

İkinci tercih: HowLongToBeat

•	Web sitesi: https://howlongtobeat.com/
•	TypeScript istemcisi: https://github.com/jasielrt95/hltb-client
•	Alternatif wrapper: https://github.com/ckatzorke/howlongtobeat

HowLongToBeat, ana hikâye, ana hikâye + yan görevler ve tamamlamacı sürelerini sunuyor. Ancak belgelenmiş herkese açık resmî API tespit edilmedi. Yukarıdaki projeler gayriresmî istemcilerdir; güncel çalışabilirlikleri burada canlı test edilmemiştir.

Önce IGDB'nin veri kapsamını gerçek örnekler üzerinde ölç. HowLongToBeat'i ancak kullanım izni ve veri saklama/yeniden sunma koşulları doğrulandıktan sonra alternatif kaynak olarak etkinleştir. Erişim engellerini aşmaya çalışma. İstemci ve web sitesi değişiklikleri nedeniyle bu sağlayıcıya bağımlı bir mimari oluşturma.

2. İstenen sonuç

Her oyun için mümkünse şu bilgileri elde et:

•	Ana hikâye ortalama bitirme süresi
•	Ana hikâye + yan görevler ortalama süre
•	%100 tamamlama ortalama süre
•	Veri kaynağı, örneklem sayısı (varsa) ve güncelleme tarihi
•	Oyuncunun platformdan alınan toplam oynama süresi
•	Oyuncunun başarım/kupa oranı
•	Varsa hikâye finalini kesin olarak gösteren başarım veya doğrulanmış platform verisi

Bu verileri oyunun mevcut katalog kaydıyla ilişkilendir. Aynı oyunu oynayan binlerce kullanıcı için aynı ortalama süreyi ayrı ayrı sorgulama; merkezi olarak kaydet ve güncelle. Mevcut veritabanı ve cache altyapısını kullan.

3. Tamamlanma değerlendirmesi

En önemli kural: Oynama süresi tek başına oyunun bitirildiğini kanıtlamaz.

Şu durumları ayrı ayrı değerlendir:

Durum	Açıklama
Başlanmadı	Güvenilir veride gerçekten hiç oynanmamış
Oynanıyor	Oyun oynanmış, bitirme kanıtı veya yeterli tahmin yok
Muhtemelen tamamlandı	Ortalama süreye göre güçlü bir işaret var fakat doğrulama yok
Hikâye tamamlandı	Doğrulanmış final başarımı veya eşdeğer kanıt var
Tüm başarımlar tamamlandı	Erişilebilir başarım setinin tamamı kazanılmış
Kullanıcı beyanı	Oyuncu kendisi bitirdiğini işaretlemiş
Süresiz oyun	Tek bir hikâye bitirme ölçütü olmayan oyun
Yetersiz veri	Oynama süresi, referans süre veya diğer veriler eksik

Hikâye tamamlanması ile %100 içerik ve tüm başarımların tamamlanması aynı şey değildir. Bunları tek bir enum ile birbirini dışlayan duruma zorlamak yerine gerektiğinde ayrı alanlar olarak tut.

Örnek basit kurallar

•	Final başarımı doğrulanmışsa, süre kısa olsa bile hikâye tamamlandı.
•	Final kanıtı yoksa ve oynama süresi referans ana hikâye süresinin örneğin 1,2 katını geçmişse, yeterli veri bulunan hikâyeli oyunlarda yalnızca tahmini tamamlanma işareti üret.
•	Bu 1,2 katsayısı deneysel bir başlangıç eşiğidir; gerçek oyuncu verileriyle iyileştir. Kesinlik yüzdesi gibi gösterme.
•	%100 başarım oranı varsa tüm başarımlar tamamlandı olarak göster; bunun otomatik olarak tüm oyun içeriğinin tamamlandığı anlamına gelmediğini unutma.
•	Eksik veri sıfır değildir. Süre alınamadığında kullanıcıya başlamadı deme.
•	Final kupasının adını tahmin ederek doğrulama yapma; oyun, platform ve başarım ID'leri ile güvenilir eşleştirme kullan.
•	Kullanıcı beyanını platform tarafından doğrulanmış sonuç gibi gösterme.
•	Sadece süreye dayalı tahminleri doğrulanmış bitirme sayısına veya rekabetçi oyuncu puanına doğrudan dahil etme.

4. Örnek sonuçlar (temsili test verileri)

Oyun	Oynanan süre	Referans ana hikâye	Kanıt	Beklenen sonuç
Divinity: Original Sin 2	30 sa.	60 sa.	Yok	Oynanıyor
Divinity: Original Sin 2	155 sa.	60 sa.	Yok	Muhtemelen tamamlandı
The Witcher 3	45 sa.	55 sa.	Doğrulanmış final	Hikâye tamamlandı
Elden Ring	180 sa.	60 sa.	Yok	Sadece tahmin
Counter-Strike 2	1.000 sa.	Uygulanamaz	Yok	Süresiz oyun
Herhangi bir oyun	Bilinmiyor	40 sa.	Yok	Yetersiz veri

Bu sayıların tamamı algoritmayı açıklamak için kullanılan örneklerdir; gerçek süreleri API'den getir.

5. Önemli özel durumlar

•	Remake, remaster, definitive edition, DLC ve ana oyunu yanlış eşleştirme.
•	Sadece oyun adına göre ilk arama sonucunu seçme; mevcut ID, platform ve sürüm bilgilerini kullan.
•	Multiplayer, sandbox ve canlı servis oyunlarına otomatik hikâye bitirme tahmini uygulama.
•	DLC'leri ve ana hikâyeyi ayrı takip et.
•	New Game Plus, AFK, tekrar oynama ve kapsamlı keşif süreyi artırabilir.
•	Aynı oyuncunun farklı platformlardaki oyun sürelerini birleştirirken mükerrer veriyi önle.
•	Veri sağlayıcısı erişilemezse mevcut platform senkronizasyonunu bozma. Son bilinen veriyi tarih etiketiyle kullan veya bilinmiyor döndür.

6. Npmrungame'e kazandırılacak özellikler

Mevcut tasarım diline uygun olarak oyuncu profilinde ve oyun detayında:

•	Oynanan süre / ortalama ana hikâye süresi karşılaştırması
•	Ortalama ana hikâye, yan görevli ve %100 süreler
•	Tahmini veya doğrulanmış tamamlanma durumu
•	Hikâyesi bitirilen oyun sayısı ve tüm başarımları kazanılan oyun sayısı
•	Kaynak bilgisi ve eksik veri durumları

Oran gösterilecekse bunu gerçek hikâye ilerlemesi değil, ortalama süreye göre oynama oranı olarak adlandır.

Uzun vadede, kullanıcıların izniyle doğrulanmış tamamlanma kayıtlarından Npmrungame'in kendi süre istatistiklerini üretmek mümkün. Bunun için final başarımının zamanı ile o andaki oynama süresini ilişkilendirmek gerekir; güncel toplam oynama süresini geçmişteki bitirme süresi olarak kabul etme.

7. Claude için uygulama sırası

1.	Mevcut projeyi, veri şemasını, platform adaptörlerini ve oyuncu puanlama algoritmasını incele.
2.	IGDB entegrasyonu zaten varsa yeniden kullan; yoksa mevcut mimariye uygun ekle.
3.	Farklı tür ve platformlardaki örnek oyunlarda API veri kapsamını kontrol et.
4.	Oyun kimliği eşleştirme ve merkezi süre önbelleğini oluştur.
5.	Tamamlanma durumlarını ayrı, test edilebilir bir servis veya mevcut algoritma modülüne ekle.
6.	Profil ve oyun detayına gerekli bilgileri mevcut UI ile uyumlu şekilde bağla.
7.	Eksik veri, yanlış eşleşme, API hatası, süresiz oyun, kısa sürede doğrulanmış final ve uzun sürede doğrulanmamış oyun senaryolarını test et.
8.	Mevcut sistemin çalışmasını koru; gerekirse küçük bir kullanıcı/oyun grubunda önce dene.
9.	Yapılan değişiklikleri, gereken ortam değişkenlerini, sınırlamaları ve test sonuçlarını özetle.

Kodlama hedefi: Minimum dış bağımlılık, merkezi ve tekrar kullanılabilir veri, güvenilir oyun eşleştirmesi, düşük API maliyeti ve açıklanabilir oyuncu analizi. Projeyi sıfırdan yazma; gereksiz refactoring yapma.

Kaynak dokümantasyon 18 Aralık 2026 tarihinde kontrol edilmiştir. Canlı API çağrıları kimlik bilgileriyle test edilmemiştir.