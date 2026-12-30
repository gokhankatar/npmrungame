# Türkçe altyazı (oyun içi anlık çeviri) — mimari notları

**Durum:** Aşama 0 sürüyor (`apps/desktop/translator-core/`) · 2026-12-29
**Öncelik:** TODO'daki 1 numaralı iş

## Kararlar (29 Aralık 2026)

- **Yama değil, oyundan bağımsız program.** Oyun dosyası değişmez; güncelleme çeviriyi bozmaz, her oyunda aynı uygulama çalışır.
- **Bir kez çevrilir, herkese gelir.** Çeviriler sunucudaki ortak hafızada durur (bölüm 5). Aynı replik ikinci kez modele sorulmaz.
- **Hızlandırıcı: oyun metni.** Dosyası okunabilen oyunlarda İngilizce metnin tamamı oyuncunun kendi kurulumundan okunup oynamadan önce çevrilebilir. Ekrandan okunan replik bu listeyle eşleştirilir: bekleme kalkar, okuma hataları düzelir. Dosyalar yalnızca okunur. Okunamayan oyunda ekran okuma tek başına yeter.
- **Veri PostgreSQL'de.** Aşağıda Firestore koleksiyonu olarak geçen yerler kendi tablolarımız olacak (`packages/db`), uçlar `apps/api` üzerinden.
- **Erişim:** en az **10. seviye** ya da **50 jeton** (oyun başına harcanıyor mu, karar bekliyor). Jetonu kanal sahibi yönetim panelinden istediği kişiye istediği kadar verir (örnek yapı: `playFitQuota.ts` içindeki `bonus`). Denetim sunucuda.
- **Akış:** motor mevcut masaüstü uygulamasının içinde. Oyun başına bir kez "Türkçeyi aç"; sonra oyun açılınca kendiliğinden başlar, kapanınca durur.
- **Kullanım takibi (yalnız kanal sahibi, Sunucu sayfası):** kim, hangi oyun, kaç dakika, son kullanım, hafızadan / modelden gelen replik sayısı. Uygulama dakikada bir sinyal gönderir; süre yalnızca oyun önde ve çeviri açıkken sayılır. Ekran görüntüsü gönderilmez. Gizlilik sayfasına eklenecek.
- **İstek ve onay:** seviyesi yetmeyen üye "Çeviriden faydalanmak istiyorum" der, kanal sahibine bildirim gider; Sunucu sayfasındaki "Oyun çevirisi" kartından onaylanır ya da reddedilir (ret sonrası 7 gün bekleme). Onay oyunu üyeye açar.
- **Yapıldı (canlıda, 30 Aralık 2026):** tablolar `game_translations*`, api `modules/translations`, site `api/translate/*` + `api/admin/translate`, yükleme `apps/desktop/scripts/upload-translation.js`. **Yama seçeneği:** zip `game_translation_patches` tablosunda, `GET api/translate/:slug/patch` yalnızca açan üyeye verir, yükleme `apps/desktop/scripts/upload-patch.js`. **Erişim:** seviye 10 ya da 50 jeton (jeton harcanmaz) ya da sahibin onayı. **Oyunun program adları:** Ubisoft `RaymanLegendsRetold`, `_plus`; Steam `RaymanLegendsRetold_steam` (içe aktarırken üçü de verilir). **Kaldı:** kalite turu, telif görüşü.
- **Oylama:** `/turkce-altyazi` sayfasında "Türkçesini istediğin oyun"; üye ve makine başına tek oy (taşınabilir), IP başına en çok 3 misafir. `translate_votes`, `server/utils/modules/translate/votes.ts`; kimin oy verdiği `/dashboard/oyun-cevirisi`.
- **İlk hedef oyun:** Rayman Legends Retold. Türkçe desteği yok; motoru ve dosya biçimi oyun kurulunca bakılacak.
- **OCR dili:** Windows'ta İngilizce OCR kurulu olmayabilir. Türkçe OCR ile de ölçülüyor.

## Windows'ta buradan başla

Bu bölüm, işe Windows makinede başlayacak Claude için adım adım yol tarifidir. Proje kuralları kökteki `CLAUDE.md` dosyasında.

### Ön kontroller

1. `git pull` ile repoyu güncelle.
2. Gerekenler kurulu mu kontrol et; eksikse Gökhan'a hangisinin eksik olduğunu söyle, kurulumu o onaylasın:
   - Windows 11 (`winver`)
   - .NET 8 SDK (`dotnet --list-sdks`)
   - Node.js 20+ (`node -v`)
   - Git
3. Connector çalışıyor mu bak: `cd connector && npm install && npm start`.

### Gökhan'a tek soru

"Denemeyi hangi 3 oyunla yapalım?" Farklı font ve arka plan tipleri olsun: örneğin biri büyük ve net altyazılı bir AAA oyun, biri küçük fontlu bir RPG, biri stilize fontlu bir oyun. Oyunların bilgisayarda kurulu olması ve İngilizce altyazının açık olması lazım.

### Aşama 0: ölçüm programı (`apps/desktop/translator-core/`)

Amaç: asıl uygulamayı yazmadan önce yakalama + OCR'ın gerçek hızını ve doğruluğunu ölçmek.

1. **Proje:** `apps/desktop/translator-core/` altında .NET 8 konsol uygulaması. Hedef çerçeve `net8.0-windows10.0.22621.0` (WinRT API'lerine erişim için). `bin/` ve `obj/` klasörlerini `.gitignore`'a ekle.
2. **Pencere seçimi:** Çalışan oyun penceresini işlem adıyla bul (ör. `--process witcher3`).
3. **Yakalama:** Windows.Graphics.Capture ile pencereyi yakala; `--region x,y,w,h` (pencereye göre göreli, 0-1 arası oran) ile altyazı alanını kırp. Saniyede 15-20 kare.
4. **Değişim kapısı:** Her karede dHash; değişmediyse OCR'ı atla.
5. **Kararlılık kapısı:** Metin 2 kare üst üste aynıysa son hali kabul et.
6. **OCR:** Windows.Media.Ocr (İngilizce). Ön işleme seçenekleri: gri ton, eşikleme, 2x büyütme (bayraklarla aç/kapa).
7. **Çıktı:** Her okunan replik için CSV satırı: zaman, yakalama ms, OCR ms, toplam ms, metin. Ayrıca kırpılan görüntüyü PNG olarak kaydet (hatalı okumaları incelemek için).
8. **Karşılaştırma:** Aynı kayıtlı PNG'ler üzerinde RapidOCR (ONNX) ve bilgisayarda varsa OneOCR ile doğruluğu karşılaştır.

### Aşama 0 bitince Gökhan'a rapor

- Oyun başına tablo: ortalama ve en kötü gecikme, okuma doğruluğu (elle kontrol edilmiş 30-50 replik üzerinden).
- Hangi OCR motorunun seçilmesi gerektiği ve neden.
- Sorunlu durumlar (stilize font, hareketli arka plan, daktilo efekti).
- Aşama 1'e geçmeye değer mi: net bir öneri.

Aşama 0 sunucuya, veritabanına ya da canlıya hiçbir şey yazmaz; tamamen yerel bir ölçüm.

## Amaç

Oyunun kendi İngilizce altyazısını ekrandan okuyup, oyunun üstünde aynı yerde Türkçe altyazı göstermek.

- Oyun dosyalarına dokunulmaz, oyuna kod enjekte edilmez (mod değil, ayrı bir pencere).
- Hedef: oyuncu gecikmeyi hissetmesin. Bir replik ortak hafızadaysa Türkçesi neredeyse anında çıksın.
- Çeviri kalitesi: makine çevirisi gibi değil, yerelleştirme ekibi gibi (bağlam, sen/siz, isim tutarlılığı).
- Yalnızca belli rozet seviyesinin üstündeki üyeler kullanabilsin.

Sesten yazıya çevirme (Whisper) kapsam dışı: hedef oyunlarda İngilizce altyazı zaten var. Ekrandaki metni okumak hem daha doğru hem daha hızlı.

## Genel akış

```
Oyun penceresi
   │  (1) Ekran yakalama: yalnızca altyazı alanı, 15-20 kare/sn
   ▼
Değişim kapısı ─ aynı görüntü → hiçbir şey yapma
   │  (2) Kararlılık kapısı: metin 2 kare üst üste aynı kalınca devam (daktilo / solma efekti)
   ▼
OCR (İngilizce metin)  →  normalize et (satır birleştir, konuşmacı adını ayır, OCR hatalarını düzelt)
   │
   ▼
Çeviri hafızası (3 katman)
   ├─ Yerel önbellek (oyun paketi, SQLite)        → bulundu: anında göster
   ├─ Sunucu hafızası (Redis → Firestore)         → bulundu: ~100-200 ms
   └─ Yok: yapay zekâ ile çevir (bağlam + sözlük) → ~0,5-1 sn, sonra hafızaya yaz
   ▼
Katman (overlay): İngilizce altyazının tam üstünü kapatan Türkçe yazı
```

## Bileşenler

### 1. Masaüstü uygulaması: mevcut Connector'a modül

- **Kabuk:** Mevcut `apps/desktop/` Electron uygulaması. Kullanıcı tek uygulama kurar; giriş, güncelleme (electron-updater) ve `npmrungame://` deep link zaten hazır.
- **Çekirdek (yeni):** `translator-core.exe`, .NET 8 (C#) ile yazılmış yardımcı süreç. Ekran yakalama ve OCR Windows'un yerel API'leri (WinRT) ile yapılır; bunlara C#'tan erişmek en kolayı ve en hızlısı. Electron ile adlandırılmış kanal (named pipe) üzerinden JSON mesajlaşır.
- **Katman:** Electron şeffaf, tıklama geçiren (`setIgnoreMouseEvents(true)`), her zaman üstte duran pencere. Türkçe fontlar ve stil HTML/CSS ile kolay.

Neden ayrı bir native çekirdek? Electron'un ekran yakalaması (desktopCapturer) bölge bazlı, sık ve düşük gecikmeli yakalama için uygun değil; OCR'ı da Windows API'si üzerinden yapmak gerekiyor.

### 2. Ekran yakalama

- **Windows.Graphics.Capture (WGC)**, oyun penceresini hedefler, sadece altyazı bölgesi kırpılır. DirectX oyunlarında da çalışır; eski `PrintWindow` yöntemi bazı oyunlarda boş kare döndürüyor, WGC bunu çözüyor ([örnek](https://github.com/GoneTone/wizard101-chat-translator/pull/29)).
- Windows 10'da WGC sarı bir yakalama çerçevesi gösterebiliyor; Windows 11'de bu yok. Hedef: Windows 11.
- **Değişim kapısı:** Her karede küçük bir görüntü özeti (dHash) alınır; değişmediyse OCR çalışmaz. Benzer projeler bunun hesaplama yükünü ~%90 azalttığını söylüyor ([örnek](https://github.com/hasu-ko/real-time-translation-overlay)).
- **Kararlılık kapısı:** Daktilo efektiyle ya da yavaşça beliren altyazıda ilk karede satırın sadece başı yakalanır ([GSM notları](https://gsm-docs.pages.dev/docs/features/ocr)). Metin 2 kare üst üste aynı kalınca son hali okunur.
- Oyun **kenarlıksız pencere** modunda olmalı. Tam ekran (exclusive fullscreen) modunda katman görünmez; uygulama bunu algılayıp oyuncuyu uyarmalı.

### 3. OCR

Sırayla denenecek motorlar (ilk prototipte üçü de ölçülecek):

| Motor | Artı | Eksi |
|---|---|---|
| **Windows.Media.Ocr** (Windows'ta hazır) | Çok hızlı (temiz görselde ~10 ms civarı ölçülmüş), ek kurulum yok, İngilizcede iyi | Güven skoru vermiyor, küçük fontlarda zayıflayabiliyor |
| **OneOCR** (Windows 11 Ekran Alıntısı Aracı'nın motoru) | Küçük fontlarda daha iyi olduğu, kelime güven skoru verdiği söyleniyor | Ekran Alıntısı Aracı dosyalarından yüklenmesi gerekiyor; bizimle dağıtılamaz, lisans durumu belirsiz |
| **RapidOCR / PaddleOCR (ONNX)** | Açık kaynak, dağıtılabilir | CPU'da daha yavaş (~150-250 ms) |

Kaynaklar: [OCR-Master-Guide](https://github.com/Ringmast4r/OCR-Master-Guide/blob/main/docs/04-windows-stack.md), [motor karşılaştırması](https://note.com/mute_quince5942/n/n8bd0581a66fe?hl=en). Bu ölçümler oyun metni üzerinde değil; kendi testlerimizle doğrulanmalı.

**Ön işleme:** Altyazı rengine göre eşikleme (beyaz/sarı yazı, koyu gölge), küçük fontlarda 2x büyütme. Ayarlar oyun profilinde saklanır.

### 4. Normalizasyon ve eşleştirme

- Satırları birleştir; `KONUŞMACI: metin` desenini ayır (konuşmacı adı sözlükten çevrilir, metinden ayrı tutulur).
- Bilinen OCR karışıklıkları: `l/I/1`, `0/O`, `rn/m`, tırnak ve kesme işaretleri.
- **Anahtar:** küçük harf, sadece harf/rakam, tek boşluk → SHA-1.
- **Yakın eşleşme:** OCR bir harfi yanlış okursa birebir anahtar tutmaz. Hafızada bulunamazsa trigram benzerliği ≥ 0,92 olan kayıt aranır (yerel SQLite'ta hızlı). Eşik ölçülerek ayarlanacak.

### 5. Çeviri hafızası (gecikmeyi sıfırlayan kısım)

Her oyun için ortak bir hafıza: bir replik bir kez çevrildi mi, herkese anında gelir.

- **Oyun paketi:** Bir oyunun bütün çevirileri tek dosya (sıkıştırılmış JSON) olarak indirilir ve yerel SQLite'a yazılır. Oyun sırasındaki aramaların çoğu sunucuya hiç gitmez. Paket, sunucuda periyodik olarak yeniden üretilir.
  - **Önceden indirme:** Connector, oyuncunun "Şu an oynadıklarım" listesindeki oyunların paketlerini arka planda önceden indirir (liste otomatik takiple doluyor). Oyun açıldığında paket çoğu zaman hazırdır.
  - **Sadece yenilikler:** Paket kalıcı saklanır. Sonraki açılışlarda yalnızca son indirmeden beri eklenen ya da düzeltilen satırlar gelir (sürüm numarasıyla, birkaç KB).
  - **Beklemesiz başlangıç:** Paket henüz yoksa uygulama hemen çalışır; replikler tek tek sunucuya sorulur (~100-200 ms), paket inince ona geçilir.
  - Boyut: yalnızca metin olduğu için büyük bir RPG'de bile sıkıştırılmış halde birkaç MB tahmin ediliyor. İlk pakette ölçülecek.
- **Ön yükleme:** Her kayıt bir önceki repliğin anahtarını da tutar (`prevKey`). Oyuncu N. repliği gördüğünde, hafızada sıradaki 2-3 replik varsa onlar da hazırda bekler. Böylece oyunu ilk kez oynayan kişi için bile, başkası daha önce oynamışsa gecikme olmaz.
- **Doluluk oranı:** Sitede "Türkçesi hazır oyunlar" listesi ve her oyun için doluluk yüzdesi gösterilebilir.

### 6. Çeviri (yapay zekâ)

- Sunucu ucu: `POST /api/translator/translate` (mevcut `requireUser`, rozet kontrolü, günlük kota).
- **Hızlı geçiş (oyun anında):** Küçük ve hızlı bir model, akış (streaming) ile. Girdi:
  - son 5 replik (bağlam),
  - konuşmacı,
  - oyun sözlüğü (karakter / yer / eşya adları, çevrilmeyecekler),
  - stil kuralları (doğal konuşma Türkçesi, sen/siz seçimi karaktere göre, küfür ve argo tonu korunur, isimler çevrilmez).
- **İyileştirme geçişi (arka planda):** Hafızadaki makine çevirileri daha güçlü bir modelle, sahnenin tamamı bağlam olarak verilerek yeniden çevrilir; tutarlılık kontrol edilir. Kayıt durumu: `machine → refined → reviewed`.
- **Topluluk düzeltmesi:** Oyuncu kısayol tuşuyla "bu çeviri kötü" diyebilir. Yüksek rozetli üyeler düzeltme önerir ve oylar; kabul edilen düzeltme `reviewed` olur ve "Çevirmen" rozetine puan yazar.

Model seçimi ve maliyet, prototipte gerçek oyun replikleriyle ölçülerek yapılacak (replik başına token, oyun başına benzersiz replik sayısı).

### 7. Sunucu (Nuxt + Firestore + Redis)

| Koleksiyon | İçerik |
|---|---|
| `translator_games/{igdbId}` | Oyun profili: altyazı bölgesi (en-boy oranına göre göreli), renk eşikleri, konuşmacı deseni, sözlük, doluluk istatistiği |
| `translator_tm/{igdbId}/lines/{key}` | `{ en, tr, speaker, status, prevKey, model, votes, updatedAt }` |
| `translator_reports/{id}` | "Kötü çeviri" bildirimleri ve düzeltme önerileri |
| `translator_exe_map/{exeHash}` | Oyun .exe → IGDB kimliği (oyun otomatik tanınsın) |

- Sıcak kayıtlar Redis'te; oyun paketleri dosya olarak (Vercel Blob ya da benzeri) sunulur.
- Firestore kuralları: bu koleksiyonlar yalnızca sunucudan okunur/yazılır (varsayılan kapalı; kural değişikliği gerekmez).

### 8. Erişim (rozet seviyesi)

- Ayrı uygulama değil: mevcut Connector'da "Türkçe altyazı" sekmesi, Connector güncellemesiyle herkese gelir.
- Seviyesi yetmeyen oyuncu sekmede kilit ekranı görür: "Türkçe altyazı Seviye X'te açılıyor, sen şu an Seviye Y'desin" ve bir ilerleme çubuğu.
- Asıl kilit sunucuda.
- Uygulamaya npmrungame hesabıyla girilir (Connector'ın mevcut eşleştirme akışı).
- Her çeviri isteğinde ve oyun paketi indirilirken sunucu rozet seviyesini kontrol eder. Dosya başkasına verilse bile seviyesi yetmeyen kullanamaz.
- Kota: hafızadan gelenler sınırsız, yeni çeviri (yapay zekâ) günlük sınırlı.

### 9. Oyun profili (ilk kurulum bir kez)

1. Uygulama öndeki oyunun .exe'sinden oyunu tanır (`translator_exe_map`); tanıyamazsa oyuncu listeden seçer.
2. Profil yoksa oyuncu altyazı alanını fareyle bir kez çizer, renk/eşik önizlemesiyle doğrular.
3. Profil sunucuya kaydedilir; o oyunu oynayan sonraki herkes için hazır gelir.

## Gecikme bütçesi (hedef, ölçülecek)

| Adım | Hedef |
|---|---|
| Yakalama (15-20 kare/sn) | ≤ 66 ms |
| Kararlılık kapısı | ~100 ms |
| OCR (Windows.Media.Ocr) | ≤ 50 ms |
| Hafıza araması (yerel) | ≤ 5 ms |
| Katmanda gösterme | ≤ 16 ms |
| **Toplam (hafızada varsa)** | **~250 ms altı** |
| Hafızada yoksa (yapay zekâ) | ~0,5-1,2 sn |

## Riskler

- **OCR doğruluğu:** Stilize fontlar ve hareketli arka planlar. Oyun profilindeki ön işleme ve eşikleme ile azaltılır; ilk testlerde en çok buna bakılacak.
- **Anti-cheat:** Ayrı pencere + ekran yakalama; oyuna enjeksiyon ya da bellek okuma yok. Genel kabul düşük risk olduğu yönünde, ama resmi bir açıklama bulamadım. Vanguard (Valorant) ve ACE kullanan oyunlar daha katı. Çevrimiçi rekabetçi oyunlar ilk sürümde engellenecek; zaten hedef hikâye oyunları ([karşılaştırma](https://tech-insider.org/riot-vanguard-vs-eac-vs-battleye-vs-ricochet-vs-vac-2026/)).
- **Ekran modu, HDR ve çoklu monitör:** Kenarlıksız pencere zorunlu; HDR'de renk eşikleri ve farklı DPI ölçeklerinde bölge hesabı test edilmeli.
- **Telif:** Oyun repliklerini (İngilizce ve Türkçe) sunucuda saklayıp üyeler arasında paylaşmak gri bir alan. Herkese açmadan önce avukata danışılmalı. Yalnızca seçili üyelere açmak riski azaltır, ortadan kaldırmaz.
- **Maliyet:** Yapay zekâ maliyeti oyuncu sayısıyla değil, oyun başına benzersiz replik sayısıyla büyür; hafıza bunu sınırlar. Prototipte gerçek sayılarla hesaplanacak.

## Benzer projeler (incelenecek)

- [Translumo](https://github.com/Danily07/Translumo): ekran OCR + çeviri katmanı, birden fazla OCR motoru.
- [GI-Subtitles](https://deepwiki.com/qew21/Genshin-Subtitles): OCR ile okunan repliği önceden hazırlanmış dil paketiyle eşleştiriyor. Bizim hafıza fikrine en yakın örnek.
- [ocr-trans-overlay](https://github.com/tuanvu17112003/ocr-trans-overlay): WGC + RapidOCR + tıklama geçiren katman.
- [real-time-translation-overlay](https://github.com/hasu-ko/real-time-translation-overlay): WGC, değişim kapısı.
- [GSM](https://gsm-docs.pages.dev/docs/features/ocr): iki aşamalı OCR (hızlı tarama + kararlı metinde doğru okuma).

## Yol haritası

**Aşama 0: Deneme (Windows, 1-2 gün)**
- .NET konsol uygulaması: bir oyun penceresinden WGC ile bölge yakala → Windows.Media.Ocr → metni ve süreleri yazdır.
- 3 farklı oyunda dene (farklı font ve arka plan). OneOCR ve RapidOCR ile karşılaştır.
- Çıktı: hangi OCR motoru, gerçek gecikme ve doğruluk tablosu.

**Aşama 1: Çalışan ilk sürüm**
- Connector'a "Türkçe altyazı" modülü: bölge seçimi, değişim + kararlılık kapısı, OCR, sunucudan çeviri (hafızasız), katman.
- Kısayollar: aç/kapat, orijinali göster.

**Aşama 2: Hafıza**
- Sunucu hafızası, oyun paketleri, yerel SQLite, yakın eşleşme, ön yükleme.

**Aşama 3: Erişim ve dağıtım**
- Rozet kontrolü, kota, ayarlar, "kötü çeviri" bildirimi, oyun .exe tanıma.

**Aşama 4: Kalite ve topluluk**
- İyileştirme geçişi, sözlük düzenleme (yönetim), topluluk düzeltmeleri ve "Çevirmen" rozeti, "Türkçesi hazır oyunlar" sayfası.

## Karar bekleyenler

- ~~Kaç numaralı rozet seviyesi kullanabilecek?~~ En az **10** ya da 50 jeton (Gökhan, 29 Aralık 2026).
- 50 jeton oyun başına harcanıyor mu, yoksa sahip olmak yetiyor mu?
- Kodda `SUBTITLE_MIN_LEVEL` (`apps/web/app/utils/badges/badges.ts`).
- İlk test oyunları hangileri? (Farklı font tiplerinden 3 oyun önerilir.)
- Ücretsiz mi, ileride ücretli/premium mu?
- Telif için hukuki görüş.
