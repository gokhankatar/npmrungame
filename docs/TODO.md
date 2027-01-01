# TODO

## 0. Altyapı taşıması (İLK İŞ)

Plan ve ilerleme: [`docs/altyapi-tasima-plani.md`](./altyapi-tasima-plani.md)

## 0b. Canlıya yükleme

Özel imaj deposu ve yalnızca değişen imajı gönderme 23 Aralık 2026'dan beri çalışıyor (tarif CLAUDE.md'de).

- [ ] Eski registry katmanları için temizlik (garbage collect) ve disk kotası; `tunnel-test` deposunu sil.

## 0c. Bilgisayarı telefondan izleme / yönetme (fikir, ayrı yazılım)

Gökhan dışarıdayken PC'nin durumunu (CPU/GPU sıcaklığı, RAM, disk) mesajla görsün; kapat / yeniden başlat / uyku komutu versin.

- [ ] Karar: Telegram botu (ücretsiz, kolay; önerilen) mi, WhatsApp Cloud API mi (işletme hesabı + ayrı numara, şablon onayı, ücretli mesaj)
- [ ] PC'de küçük ajan (ya da masaüstü uygulamasına modül); sıcaklıklar LibreHardwareMonitor ile
- [ ] Güvenlik: yalnızca Gökhan'ın hesabı/numarası; sabit komut listesi, rastgele komut yok; kapatmadan önce onay

## 1. Türkçe altyazı uygulaması (taşımadan sonra — Windows makinede)

Oyunun İngilizce altyazısını ekrandan okuyup oyunun üstünde Türkçe gösteren masaüstü modülü (Connector içinde). Mimari: [`docs/turkce-altyazi-mimari.md`](./turkce-altyazi-mimari.md)

- [ ] **Aşama 0 — deneme:** .NET konsol; WGC ile bölge yakala → Windows.Media.Ocr; 3 oyunda gecikme ve doğruluk ölç (OneOCR / RapidOCR ile karşılaştır)
- [ ] **Aşama 1 — ilk sürüm:** Connector modülü; bölge seçimi, değişim + kararlılık kapısı, OCR, sunucudan çeviri, katman, kısayollar
- [ ] **Aşama 2 — hafıza:** sunucu çeviri hafızası, oyun paketleri, yerel SQLite, yakın eşleşme, ön yükleme
- [ ] **Aşama 3 — erişim:** rozet seviyesi kontrolü, kota, "kötü çeviri" bildirimi, oyun .exe tanıma
- [ ] **Aşama 4 — kalite:** iyileştirme geçişi, sözlük, topluluk düzeltmeleri + "Çevirmen" rozeti, "Türkçesi hazır oyunlar" sayfası
- Karar (29 Aralık 2026): en az **10. rozet seviyesi** ya da 50 jetonu olan kullanabilecek; jetonu kanal sahibi verir (`SUBTITLE_MIN_LEVEL`); tanıtım sayfası `/turkce-altyazi`
- [ ] Karar: ilk test oyunları, ücretsiz/premium, telif için hukuki görüş

## 1b. Kendi oyun kataloğumuz (taşıma ve masaüstü 1.0.0 bitince)

Dış servislerden gelen oyun verisi kendi PostgreSQL'imize yazılır, sonraki herkes bizden okur. Plan: [`docs/oyun-katalogu-plani.md`](./oyun-katalogu-plani.md)

- [ ] **Önce:** IGDB, RAWG, Steam ve ITAD kullanım koşullarını resmi sayfadan oku (saklama, ticari kullanım)
- [ ] Ölçüm → oyun detayı → arka planda yenileme ve doldurma → arama → listeler
- [ ] **Boşta otomatik doldurma** (26 Ara 2026 fikri, ASR/jeton sonrası): sunucu sakinken, kota-bütçeli, "sistemde adı geçen ama eksik" oyun/medya verilerini düzenli doldur + Gökhan'a mail özeti. Plan: [`docs/bosta-veri-doldurma-plani.md`](./bosta-veri-doldurma-plani.md)

## 1c. Sesli / görüntülü görüşme ve ekran paylaşımı (plan)

Mesajlar'dan arkadaşla arama, kamera ve ekran paylaşımı; site + masaüstü. WebRTC, sinyalleşme mevcut `/ws` üzerinden. Plan ve maliyet: [`docs/goruntulu-gorusme-plani.md`](./goruntulu-gorusme-plani.md)

- [x] Karar: sesli + görüntülü + ekran paylaşımı birlikte; rozet seviyesi en az 10 (yalnız arayan); ayda 3 oturum, seviye 15'te 5; oturum en fazla 2 saat; birebir (grup sonra); ileride jetonla ek oturum
- [ ] Aşama 0: sunucu trafik kotası, TURN kararı (Cloudflare / coturn), KVKK metni
- [ ] Aşama 1-3: birebir sesli → görüntü + ekran paylaşımı → rahatlık; Aşama 4 (grup) gerekirse

## 2. Otomatik oyun takibi — devamı

Nasıl çalıştığı: [`docs/otomatik-oyun-takibi.md`](./otomatik-oyun-takibi.md)

- [ ] Keşfet gönderileri: "%90'ı geçti" ve "bitirdi" (aşama başına bir kez, yalnızca etkinliği herkese açık oyuncular)
- [ ] Bitirdiklerim'den "Bitirmedim, geri al" (yanlış otomatik eklemeler ve çift GTA VI kaydı için)
- [ ] Bitiş başarımı (finale) listesi: Gemini önerir, sahip onaylar → "süre + başarım" ayarı
- [ ] İlk günlerin cron istatistiklerini kontrol et (`ops/discover_ach_cron.lastStats`: tracked / autoAdded / autoCompleted)

## 3. Güvenlik (başlamadan Gökhan'a sor)

- [ ] Sonrasında PSN / Xbox / YouTube oturumlarını yenile (bağlı üyeler bir kez yeniden bağlar)

## 4. Connector — sürüm / kurulum kontrolü

Epic / Nintendo sayfalarında Connector'ın kullanıcı PC'sinde **yok** ya da **eski sürüm** olduğunu algılayıp uyar.

- [ ] Sürümü / kurulu olup olmadığını algıla (deep-link ping, localhost health ya da Connector'ın bildirdiği `appVersion` ile en son sürüm karşılaştırması)
- [ ] Eski veya eksikse banner: "Connector uygulamasını güncellemen gerekiyor"
- [ ] Tıklayınca güncel kurulumu indir (`/api/connector/download`)
- [ ] Uyarı yalnızca Connector gereken platformlarda ve gerçekten sorun varken çıksın

## 5. Quiz ve rozetler — 2. aşama

- [ ] Quiz ve rozet sisteminin 2. aşaması ([`docs/quiz.md`](./quiz.md))
- [ ] Çok sonra (100'lerce üye olunca): rozet seviyesini anında artıran, ödemeyle satılan jetonlar

## 5b. Yeni istekler (24 Aralık 2026)

- [x] **Yeni cihaz / konum doğrulaması** (Gökhan onayladı): tanınmayan cihaz ya da yeni ülkeden girişte e-postaya 6 haneli kod; mailde IP, şehir/ülke, cihaz. Google girişinde istenmez (yerelde bitti, yayında değil)
- [ ] **Oyun rehberleri** (başlandı, plan `docs/oyun-rehberi.md`): model oyunu internetten araştırıp (wiki, Gökhan link verirse YouTube) baştan sona detaylı rehber sayfası yazar: başlamadan bilinmesi gerekenler, karakter gelişimi, yan görevler… İlk oyun Kingdom Come: Deliverance 2. Quiz üretimi gibi: oyuncuların şu an oynadığı ve Radar'daki oyunlardan düzenli aralıklarla taslak, owner onayıyla yayın, o oyunu oynayana bildirim
- [x] **Oynama planı** (yerelde bitti, yayında değil; `/dashboard/oynama-plani`): oyuncu Radar listesinden (saat verisi olan oyunlar daha net) ya da kendi seçtiği oyunlardan plan yapar. Oyuncunun oynama temposunu biliyoruz; bitirme süresi (IGDB / topluluk), haftalık oynama düzeni ve molalarla "şu oyunu ~X günde / Y haftada bitirirsin" tahmini; sıralı takvim. Güçlü bir tahmin algoritması gerekiyor
- [x] **Oyun temposu kaydı** (yerelde bitti; takip turunda `discover_scan_state.tempo`, `app/utils/games/playTempo.ts`): kayıtlı her oyuncunun oynama temposu (haftalık saat, oynadığı günler, oturum uzunluğu, bitirme hızı) bir yerde düzenli tutulsun; oynama planı ve ileride Keşfet'te bir alan bunu kullanır
- [x] **Oyuncu Kimliği** (yerelde bitti; yalnızca üyeler, Asistan → `/dashboard/oyuncu-kimligi`, `/kimlik` oraya yönlenir; anasayfada bölüm): bağlı tüm platformlardan (Steam, PSN, Xbox, Epic, Nintendo) paylaşılabilir kart (arşetip, kütüphane değeri, açılmamış oyunlar, Türkçe oyunlar, backlog ve bitirme yılı); 1080×1920 PNG indirme
- [x] **Radar fiyat alarmı** (yerelde bitti; worker 3 saatte bir `/api/cron/price-watch`): Radar'daki oyun Steam TR ya da Epic, GOG, Microsoft Store, Ubisoft, EA, Battle.net'te (IsThereAnyDeal) %20+ indirime girince ya da en düşük fiyatını görünce bildirim. PlayStation Store ve eShop'un fiyat servisi yok
- [x] **Radar çıkış tarihi takibi** (worker 6 saatte bir `/api/cron/release-watch`): tarih IGDB'den, orada kesin gün yoksa Steam'den yenilenir; belli olunca ya da değişince bildirim gider
- [ ] Radar'da fiyat rozetleri (en düşük fiyat / şu an indirimde, `priceWatchOf`) ve "Türkçe destekli" rozeti
- [ ] Tempo eşleşmesi, co-op ortağı, Bitirme Ligi: [`yol-haritasi-tempo-eslesme.md`](yol-haritasi-tempo-eslesme.md)
- [ ] **Keşfet vitrini:** popüler oyunlar için premium kaydırıcı (shader geçişli; uiinitiative "shaders slider" fikir olarak, kendi kodumuzla)

## 5c. YouTube — otomatik başlık & açıklama (ASR sonrası)

Bölüm üretirken opsiyonel otomatik **başlık** ve **açıklama** önerisi (tek Gemini çağrısı: `{chapters, title, description}`). Plan: [`docs/youtube-oto-baslik-aciklama-plani.md`](./youtube-oto-baslik-aciklama-plani.md)

- [ ] Açıklama (önerilen): 🎬 giriş özeti + ⏱️ bölümler + #️⃣ anlamlı hashtag + uygun emoji; **kullanıcının link/sosyal medya/sabit metnini SİLME**
- [ ] Başlık (onay-zorunlu): sadece orta kısmı yenile + uygun emoji; `#sayı` + oyun adı + `[ PLATFORM ]` jetonlarını KORU (üretim sonrası doğrula, yoksa orijinali koru); asla onaysız-tam-otomatik değil

## 6. Küçük işler

- [ ] Mr.Falcon PSN verisini kontrol et
- [ ] Keşfet / profil "son başarım": Keşfet gizliliği ve platform görünürlüğüyle uyum
- [ ] (Opsiyonel) Keşfet akışında "X yeni başarım kazandı" satırı
- [ ] PWA: push bildirimleri (arkadaş isteği / canlı), iOS kurulum ipucu
- [ ] **Hatırlatma:** GCP kredisi 18 Mart 2027'de bitiyor, öncesinde planla
- [ ] Servisler sayfası (`/dashboard/servisler`): en çok ziyaret edilen 4 kart col-6 ve büyük, kalanlar gruplara ayrılsın; üste servis arama kutusu
- [ ] Kampanya ödülünü Steam üzerinden hediye olarak gönderme: nasıl gönderileceği henüz belli değil, önce Gökhan'la konuş (`GIFT_LIVE` hâlâ `false`)

- [ ] 250 kayıtlı oyuncuda mobil uygulama (ilerleme: Yönetim → Yol haritası; eşikler `apps/web/app/utils/site/productRoadmap.ts` → `APP_GOALS`)

## 7. Kod düzeni (bir ara)

`app/utils` (42 dosya) ve `app/composables` (29 dosya) kökleri kalabalık; konuya göre alt klasörlere ayrılacak.

- Nuxt auto-import yalnızca **kök** dizini tarar: alt klasörler için `apps/web/nuxt.config.ts` → `imports.dirs` (`composables/**`, `utils/**`) eklenmeli ya da import'lar açıkça yazılmalı.
- Dosya adı = auto-import adı; çakışma olmasın.
- `scripts/add-release-note.mjs` `releaseNotes.ts` yolunu kullanıyor; taşınırsa güncellenmeli.
- Tek seferde değil, klasör klasör taşı, her adımda build al.
- Tip kontrolü: kökteki `vue-tsc --noEmit` hiçbir dosyayı kontrol etmiyor (kök tsconfig'te `files: []`). Proje bazında çalıştır: `npx vue-tsc --noEmit -p .nuxt/tsconfig.app.json` ve `-p .nuxt/tsconfig.server.json`. Sunucu projesinde 45 eski tip hatası temizlenecek.
- iCloud bazen `* 2.*` kopyaları oluşturuyor (`find app server docs -name "* 2.*"`); commit'e alınmamalı.

## Kararlar (yapılmayacaklar)

- Ubisoft / Epic tersine mühendislikle "hesap bağla → kütüphane" senkronu yapılmayacak (resmi API yok, ToS / ban riski). Epic ve Nintendo Connector üzerinden çalışıyor. Ubisoft (1 Ocak 2027): hesaba girmeden, masaüstü uygulaması kurulu oyunları ve kazanılan başarımları okuyor, süreyi kendisi ölçüyor; sıralama, rozet ve bağlama jetonuna girmez.
