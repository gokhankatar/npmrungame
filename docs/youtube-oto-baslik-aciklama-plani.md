# YouTube — otomatik başlık & açıklama önerisi (plan)

**Durum:** Fikir (26 Aralık 2026). YouTube bölüm (chapter) sistemi + ASR çalışır hale gelince, onun üstüne eklenir.

## Amaç

Bir videonun bölümlerini (zaman damgası) üretirken, aynı konuşma/transkriptten opsiyonel olarak **otomatik başlık** ve **otomatik açıklama** da önermek. Kullanıcı önizler, onaylar, yazar.

## Akıllı yan fayda: tek Gemini çağrısı

Bölüm + başlık + açıklama **tek yapılandırılmış çağrıda** üretilir: `{ chapters, title, description }`. Kota/maliyet bölüm üretimiyle aynı kalır, 3 kat değer. Jeton ekonomisi için de verimli.

## Otomatik açıklama (önerilen — düşük risk)

Transkriptten güzel düzende bir açıklama önerir. **Sıra:**

1. 🎬 Kısa giriş özeti (1–2 cümle, uygun emoji) — videonun konusu.
2. ⏱️ Bölümler (zaman damgaları, emoji'li başlıklar — mevcut bölüm bloğu mantığı).
3. **Kullanıcının mevcut açıklaması KORUNUR** — linkler, sosyal medya hesapları, sabit metin (abone ol, sponsor, vb.) **asla silinmez**.
4. #️⃣ Anlamlı hashtag'ler — YouTube aramada/öne çıkmada işe yarasın (oyun adı, tür, platform, "fullgameplay" vb.).

**Koruma kuralı:** İçinde `http(s)://`, `@kullanıcı` ya da bilinen sosyal domain geçen satırlara dokunma. Bizim ürettiğimiz bloklar (giriş / ⏱️ Bölümler / hashtag) marker'la sınırlı; yeniden yazımda yalnızca onlar güncellenir, kullanıcının metni olduğu gibi kalır. (YouTube açıklamada `<` `>` yasak — strip edilir.)

Bu "önerilen" olarak işaretlenebilir; istenirse "onaysız tam otomatik"e de girebilir.

## Otomatik başlık (hassas — ONAY ZORUNLU)

Başlık SEO + marka demek; yanlış yeniden yazım çok görünür hasar. **Kritik kural (Gökhan): `#sayı`, oyun adı ve `[ PLATFORM ]` etiketi ASLA silinmez.**

Çözüm — başlığı parçala, **sadece ortayı yenile:**

```
#1 Bayonetta 2 | [yenilenecek açıklayıcı kısım] [ NINTENDO SWITCH 2 ]
   └─ KORUNAN: #sayı + oyun adı + köşeli parantez/platform etiketi
```

1. Üretimden ÖNCE korunacak jetonları regex'le çıkar: `#\d+`, platform etiketi `[...]`, oyun adı (playlist'ten biliniyor).
2. Gemini'ye: "bunları aynen koru, sadece açıklayıcı orta kısmı iyileştir, başa/uygun yere **uygun bir emoji** koy".
3. Üretimden SONRA **doğrula:** çıkan başlıkta korunan jetonlar hâlâ var mı? Yoksa **reddet, orijinali koru** (çift güvenlik).

- Başlık yazma **asla "onaysız tam otomatik"e girmez** — her zaman önizleme + onay. (Açıklama otomatik olabilir, başlık değil.)
- Emoji başlıkta da olur ama korunan jetonlara dokunmadan.

## Nereye oturur

- Job'a (`yt_chapter_jobs`) `suggestedTitle` / `suggestedDesc` eklenir.
- UI: önizleme/onay akışında sekmeler → **Bölümler | Başlık | Açıklama**, her birinde "orijinal vs önerilen" karşılaştırma + ayrı "Yaz".
- Config: "Otomatik açıklama öner (önerilen)" + "Otomatik başlık öner" switch'leri.
- Yazma: `videos.update` snippet (başlık) + description; mevcut force-ssl jetonuyla.

## Güvenlik

- Dışa dönük içerik değişikliği (public başlık/açıklama) — başlık her zaman onaylı. Kullanıcının kendi kanalı, kendi OAuth'u.
- Mevcut açıklamayı koruma kuralı veri kaybını önler.
