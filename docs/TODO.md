# TODO

## 0. Altyapı taşıması (İLK İŞ)

Plan ve ilerleme: [`docs/altyapi-tasima-plani.md`](./altyapi-tasima-plani.md)

## 0b. Canlıya yükleme hızlandırma (yakın zamanda)

Sorun (23 Aralık 2026): her yüklemede `docker save` ile web + api + migrate imajının **tamamı** gidiyor (~2,3 GB ham; 9.3.0'da bir saatten uzun sürdü). Oysa sürümde değişen çoğu zaman yalnızca web'in derlenmiş kod katmanı (~74 MB); api ve migrate değişmemiş olabiliyor. `docker save`, sunucuda zaten olan katmanları atlamıyor.

- [x] **Hemen uygulanabilir:** yalnızca değişen imajı gönder (ör. sadece `apps/web` değiştiyse sadece `npmrungame-web`). Hangi imajın değiştiği `git diff --stat` ile belli.
- [x] **Kalıcı çözüm:** sunucuda yalnızca `127.0.0.1`'e açık özel Docker registry (`registry:2`); yerelden SSH tüneliyle (`ssh -L 5000:127.0.0.1:5000`) `docker push`. Sunucu yalnızca eksik katmanları alır, yükleme dakikalara iner. Dışarıya port açılmayacak.
- [x] Compose değişmedi: sunucu depodan çekip `npmrungame-*:latest` diye etiketliyor; geri dönüş `:onceki` ile. Depo: `registry` konteyneri, `/opt/registry`, `127.0.0.1:5000` (23 Aralık 2026). api/migrate ilk değiştiklerinde depoya gidecek.
- [ ] Eski registry katmanları için temizlik (garbage collect) ve disk kotası.
- [x] CLAUDE.md'deki "Canlıya yükleme" tarifini yeni akışa göre güncelle.
- Alternatif (tercih edilmedi): imajı sunucuda build etmek. Canlı çalışırken sunucunun CPU/RAM'ini yer.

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
- Karar (20 Aralık 2026): en az **7. rozet seviyesi** kullanabilecek (`SUBTITLE_MIN_LEVEL`); tanıtım sayfası `/turkce-altyazi`
- [ ] Karar: ilk test oyunları, ücretsiz/premium, telif için hukuki görüş

## 1b. Kendi oyun kataloğumuz (taşıma ve masaüstü 1.0.0 bitince)

Dış servislerden gelen oyun verisi kendi PostgreSQL'imize yazılır, sonraki herkes bizden okur. Plan: [`docs/oyun-katalogu-plani.md`](./oyun-katalogu-plani.md)

- [ ] **Önce:** IGDB, RAWG, Steam ve ITAD kullanım koşullarını resmi sayfadan oku (saklama, ticari kullanım)
- [ ] Ölçüm → oyun detayı → arka planda yenileme ve doldurma → arama → listeler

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

- [x] E-posta, telefon ve platform oturumları herkese açık `registered_users`'tan `user_private`'a taşındı (yalnızca sunucu erişir); açıkta kalan yok
- [ ] Sonrasında PSN / Xbox / YouTube oturumlarını yenile (bağlı üyeler bir kez yeniden bağlar)
- [x] Engel kontrolü (`banned_users`, `banned_emails`) sunucuda, girişte ve oturum yenilenirken

## 4. Connector — sürüm / kurulum kontrolü

Epic / Nintendo sayfalarında Connector'ın kullanıcı PC'sinde **yok** ya da **eski sürüm** olduğunu algılayıp uyar.

- [ ] Sürümü / kurulu olup olmadığını algıla (deep-link ping, localhost health ya da Connector'ın bildirdiği `appVersion` ile en son sürüm karşılaştırması)
- [ ] Eski veya eksikse banner: "Connector uygulamasını güncellemen gerekiyor"
- [ ] Tıklayınca güncel kurulumu indir (`/api/connector/download`)
- [ ] Uyarı yalnızca Connector gereken platformlarda ve gerçekten sorun varken çıksın

## 5. Quiz ve rozetler — 2. aşama

- [ ] Quiz ve rozet sisteminin 2. aşaması ([`docs/quiz.md`](./quiz.md))
- [ ] Çok sonra (100'lerce üye olunca): rozet seviyesini anında artıran, ödemeyle satılan jetonlar

## 6. Küçük işler

- [ ] Mr.Falcon PSN verisini kontrol et
- [ ] Keşfet / profil "son başarım": Keşfet gizliliği ve platform görünürlüğüyle uyum
- [ ] (Opsiyonel) Keşfet akışında "X yeni başarım kazandı" satırı
- [ ] PWA: push bildirimleri (arkadaş isteği / canlı), iOS kurulum ipucu
- [ ] **Hatırlatma:** GCP kredisi 18 Mart 2027'de bitiyor, öncesinde planla

- [x] Masaüstü 1.0.0 duyuru postası 10 üyeye gitti (21 Aralık 2026). Kart ve dakikalık cron kaldırıldı; gönderim kodu (`server/utils/modules/mail/campaign.ts`, `server/api/admin/mail.*`, `server/api/cron/mail-campaign.ts`) ve postalardaki çıkış bağlantısı (`server/api/mail/unsubscribe.ts`) duruyor. Yeni duyuru gerekirse kart git geçmişinden geri gelir (`PanelMailCard.vue`) ve worker'a `mail-campaign` cron'u eklenir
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

- Ubisoft / Epic tersine mühendislikle "hesap bağla → kütüphane" senkronu yapılmayacak (resmi API yok, ToS / ban riski). Epic ve Nintendo Connector üzerinden çalışıyor.
