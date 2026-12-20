# Sesli / görüntülü görüşme ve ekran paylaşımı (plan)

Mesajlar'dan arkadaşla sesli ya da görüntülü konuşmak ve ekran paylaşmak. Hem sitede hem masaüstü uygulamasında çalışır. Durum: **plan**, kod yok.

## Kararlar (Gökhan, 21 Aralık 2026)

- İlk sürümde **sesli + görüntülü + ekran paylaşımı** birlikte gelir
- Kullanmak için rozet seviyesi **en az 10** (kodda `CALL_MIN_LEVEL`, `apps/web/app/utils/badges/badges.ts`'te `SUBTITLE_MIN_LEVEL`'in yanına)
- **Oturum:** bir görüşme = bir oturum; içinde ses, kamera ve ekran paylaşımı serbestçe açılıp kapanır. Seviye 10'da **ayda 3 oturum**
- **Seviye 15'te ayda 5 oturum** (kodda `CALL_SESSIONS = [{ level: 10, perMonth: 3 }, { level: 15, perMonth: 5 }]`)
- Seviye şartı ve hak yalnız **arayan** için; aranan kişinin seviyesi aranmaz, hakkı düşmez
- Bir oturum en fazla **2 saat**; süre dolunca görüşme biter, devam etmek isteyen yeni oturum başlatır (yeni hak harcar). Son 5 dakikada uyarı
- İleride jetonla ek oturum alınabilir (ücretli jetonlar işiyle birlikte, şimdi değil)
- Grup görüşmesi ilk sürümde yok, birebir; gerekirse Aşama 4

## Kısa cevap

- **Evet, WebRTC.** Ses, görüntü ve ekran doğrudan iki bilgisayar arasında akar, şifrelidir (DTLS-SRTP), tarayıcılarda ve Electron'da hazır gelir.
- **Socket da lazım, ama zaten var.** Aramanın kurulması ("arıyor", "açtı", bağlantı bilgileri) için iki tarafın birbirine kısa mesaj atması gerekir; buna sinyalleşme denir. Bunu mevcut WebSocket'imiz taşır (`apps/api/src/modules/live/live.gateway.ts`, `/ws`). Görüntünün kendisi socket'ten geçmez.
- **İlk aşama neredeyse bedava.** Bağlantıların çoğu doğrudan kurulur, sunucudan geçmez. Ev ağı ya da operatör izin vermeyince (genelde aramaların %10-20'si) görüntü bir aktarma sunucusundan (TURN) geçer; ücret yalnız o kısım için çıkar.

## Parçalar

| Parça | Ne işe yarar | Nereden |
|---|---|---|
| Sinyalleşme | Arama isteği, kabul/ret, bağlantı bilgisi alışverişi | Mevcut `/ws` (NestJS) + yeni `calls` modülü |
| STUN | Bilgisayarın dışarıdan görünen adresini bulur | Ücretsiz (Cloudflare / Google) |
| TURN | Doğrudan bağlantı olmazsa görüntüyü aktarır | Kendi sunucumuzda `coturn` ya da Cloudflare TURN |
| SFU (ileride) | 3+ kişilik görüşmede herkesin görüntüsünü tek merkezden dağıtır | Kendi sunucumuzda LiveKit (açık kaynak) ya da bulut |

## Aşamalar

- [ ] **Aşama 0 — karar ve ölçüm:** sunucunun aylık trafik kotasını CloudBT'den öğren; TURN'ü kendi sunucumuza mı (coturn) Cloudflare'e mi koyacağımıza karar ver; KVKK metnine "görüşme içeriği kaydedilmez, sunucudan yalnız aktarılır" eklenmeli
- [ ] **Aşama 1a — hak ve oturum:** `CALL_MIN_LEVEL = 10`, aylık 3 oturum, kalan hak sohbet başlığında ("Bu ay 2 görüşme hakkın kaldı"); seviyesi yetmeyene kilitli düğme + "Seviye 10'da açılır" ipucu (Türkçe altyazı sayfasındaki gibi)
- [ ] **Aşama 1 — birebir sesli arama:** Mesajlar'daki sohbet başlığına "Ara" düğmesi; gelen arama zil sesi + bildirim (site, masaüstü bildirimi); kabul / reddet / meşgul / cevapsız; mikrofon aç-kapat; bağlantı kopunca yeniden dene. Yalnız arkadaşlar arası
- [ ] **Aşama 2 — görüntü ve ekran paylaşımı:** kamera aç-kapat, ekran / pencere paylaşımı; masaüstünde kendi pencere seçicimiz ve oyun sesini de paylaşma; kalite otomatik düşsün (zayıf internette önce görüntü düşer, ses kalır)
- [ ] **Aşama 3 — rahatlık:** görüşme sırasında sohbette küçük pencere (sayfa değişince kapanmasın), cihaz seçimi (mikrofon, kamera, hoparlör), "görüşme X dakika sürdü" mesajı sohbete düşer
- [ ] **Aşama 4 — grup (gerekirse):** 3-8 kişilik görüşme / yayın gibi ekran izleme için SFU (LiveKit, kendi sunucumuzda). Birebirde gerekmez

## Teknik ayrıntılar

### Sinyalleşme (`apps/api/src/modules/calls`)
- Olaylar: `call:invite`, `call:accept`, `call:decline`, `call:cancel`, `call:end`, `call:busy`, `call:signal` (SDP teklif/cevap ve ICE adayları). Hepsi oturumlu WebSocket bağlantısından gelir; sunucu yalnız iki arkadaş arasında ve yalnız açık arama için iletir
- Arama durumu Redis'te kısa ömürlü (çalıyor: 45 sn, sonra cevapsız). Bitmiş arama sohbete bir satır olarak yazılır (`chat` tablosu), içerik kaydedilmez
- Sınırlar: kişi başı dakikada en fazla birkaç arama başlatma; engellenmiş kişi arayamaz; aynı anda tek görüşme
- Sunucular arası: web 3 kopya ama WebSocket api'de; api tek kopyayken yeterli, çoğalırsa Redis pub/sub (live modülündeki gibi)

### Oturum hakkı
- Tablo `call_sessions` (id, arayan, aranan, başlangıç, bitiş, kamera/ekran kullanıldı mı). Hem sayaç hem geçmiş buradan
- Hak, **arama kabul edildiğinde** düşer; cevapsız, reddedilen ya da 30 saniyeden kısa kopan görüşme sayılmaz
- Ay, Türkiye saatiyle ayın 1'inde sıfırlanır. Kalan hak = seviyeye göre aylık hak (10: 3, 15: 5) + jetonla alınan − bu ay kullanılan. Jeton için ileride `call_credits` (kullanıcı, adet, kaynak)
- Kontrol sunucuda yapılır (`call:invite` geldiğinde seviye ve hak); düğmenin kilitli görünmesi yalnız kolaylık
- Seviye sonradan düşerse (rozet geri alınırsa) yeni arama başlatamaz, süren görüşme kesilmez

### TURN
- Kimlik bilgisi kısa ömürlü üretilir (TURN REST yöntemi: `INTERNAL` bir anahtarla HMAC, 1 saat geçerli); tarayıcıya giriş yapmış kullanıcıya `/api/calls/ice` ile verilir. Kalıcı şifre sayfaya yazılmaz
- `coturn` seçilirse: Docker'da ayrı servis, UDP 3478 + 49152-65535 aralığından dar bir port bloğu ve 5349 (TLS) açılır; Caddy'nin sertifikası kullanılır

### Ekran paylaşımı
- **Site:** `navigator.mediaDevices.getDisplayMedia` — tarayıcının kendi seçicisi açılır
- **Masaüstü (Electron 45):** ana süreçte `session.setDisplayMediaRequestHandler` + `desktopCapturer.getSources` ile kendi seçicimiz (ekranlar ve pencereler küçük resimli). Windows'ta sistem sesi `audio: "loopback"` ile paylaşılır (oyun sesi). Seçici, mevcut site köprüsüne (`sitePreload.js`) yeni bir izin olarak eklenir
- Ekran paylaşımında içerik ipucu `contentHint = "detail"` (yazı okunur kalsın), oyun için `"motion"`

### Bant genişliği (tahmini)
| Akış | Yaklaşık hız | 1 saatte (tek yön) |
|---|---|---|
| Ses (Opus) | 32-64 kbps | ~25 MB |
| Görüntü 720p | ~1,5 Mbps | ~0,7 GB |
| Ekran 1080p 30 fps | 2,5-4 Mbps | 1,1-1,8 GB |

## Maliyet

- **Doğrudan bağlanan aramalar:** 0 TL. Görüntü sunucudan geçmez
- **TURN'den geçenler:**
  - *Kendi sunucumuzda coturn:* ek ücret yok, sunucunun trafik kotasından yer. Kotayı CloudBT'den öğrenmek lazım (Aşama 0)
  - *Cloudflare TURN:* ayda ilk 1000 GB ücretsiz, sonrası GB başına 0,05 $; yalnız Cloudflare'den kullanıcıya giden veri sayılır
- **Örnek hesap:** 1000 üyenin %10'u günde 1 saat görüntülü konuşsa → günde 100 saat; %20'si TURN'den geçse → 20 saat × ~1,4 GB (iki yön) ≈ günde 28 GB, ayda ~850 GB. Bu Cloudflare'in ücretsiz kotası içinde kalır
- **Grup görüşmesi (Aşama 4):** kendi sunucumuzda LiveKit ücretsiz ama sunucu işlemcisi ve trafiği harcar (ekran izleyen her kişi ayrı akış). LiveKit Cloud'un ücretsiz planı var, üstü dakika + GB başı ücretli; fiyatı karar anında resmi sayfadan kontrol et
- **Öneri:** Aşama 1-3 için P2P + Cloudflare TURN (kurulum yok, ücretsiz kota bol). Trafik büyürse coturn'u kendi sunucumuza alırız

## Güvenlik ve gizlilik
- Görüşme uçtan uca şifreli (P2P ve TURN'de sunucu içeriği göremez); kayıt yok
- Yalnız arkadaşlar arası, engelleme ve ban kurallarına uyar; arama spamına sınır
- Kamera / mikrofon izni ilk aramada istenir; reddedilirse açık bir yönlendirme gösterilir
- IP adresi: P2P'de iki taraf birbirinin IP'sini görebilir. İsteyene "her zaman aktarma sunucusundan geç" ayarı (`iceTransportPolicy: "relay"`) — gizlilik sayfasına yazılmalı

## Açık sorular
- Kalmadı. Aşama 0'daki ölçümler (sunucu trafik kotası, TURN kararı) başlarken yapılır

## Kaynaklar
- [Cloudflare Realtime fiyatlandırma](https://developers.cloudflare.com/realtime/pricing/) · [TURN SSS](https://developers.cloudflare.com/realtime/turn/faq/)
- [LiveKit fiyatlandırma](https://livekit.com/pricing) · [maliyet tahmini rehberi](https://kb.livekit.io/articles/3947254704-understanding-livekit-cloud-pricing)
- [Electron desktopCapturer / setDisplayMediaRequestHandler](https://www.electronjs.org/docs/latest/api/desktop-capturer)
