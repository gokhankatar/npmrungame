# Listeleri otomatikleştirme planı

**Durum:** Taslak · 2026-12-17
**Kapsam:** "Oynadıklarım", "Bitirdiklerim" ve "Bu yıl bitirdiklerim" listeleri. Radar listesi kapsam dışı, elle kalıyor.

## Amaç

Kullanıcı bu üç listeye oyunu elle eklemesin. Bağlı platformlardan (Steam, PSN, Xbox, Epic, Nintendo) gelen veriyle:

1. Şu an hangi oyunları oynadığını,
2. Hangi oyunu bitirdiğini ve **ne zaman** bitirdiğini,
3. Oyunun ortalama kaç saatte bitirildiğini

kendimiz bulup listeleri otomatik dolduralım.

## Bugün ne var

| Parça | Durum |
|---|---|
| Listeler (`current_games`, `completed_games`, `target_2026_games`) | Tamamen elle ekleniyor |
| Steam "bitirdin mi?" önerisi | Var: `server/api/steam/completed-suggestions.get.ts` + `server/utils/steamCompletedSignals.ts`. Sinyaller: %100, %80+ tamamlama, adı "ending / story / credits…" gibi olan başarım. Sadece **öneri**, kullanıcı onaylıyor. |
| PSN / Xbox / Epic | Kupa / başarım verisi zaten çekiliyor, bitirme tespiti yok |
| Nintendo | Sadece oynama süresi ve günlük geçmiş var; başarım sistemi yok |
| Ortalama bitirme süresi | Hiç yok |

## Temel zorluk

"Oyunu bitirdi" bilgisini hiçbir platform doğrudan vermiyor. Bunu dolaylı sinyallerden çıkarmak zorundayız:

- **%100 / platin:** Kesin, ama çoğu kişi oyunu %100 yapmadan bitirir.
- **Hikâye başarımı:** Çoğu oyunda "son bölümü bitir" başarımı var. Hangi başarımın bu olduğunu adından tahmin etmek her zaman tutmuyor (isimler yaratıcı, çeviriler farklı).
- **Oynama süresi:** Ortalama bitirme süresini bilirsek "süre ≥ ortalamanın %X'i" zayıf bir ek sinyal olur.

Bu yüzden plan "kesin" demek yerine **güven puanı** üretir. Yüksek güvende otomatik ekler, orta güvende kullanıcıya tek tıkla onay sorar.

## Veri kaynakları

### 1. Ortalama bitirme süresi

| Kaynak | Artı | Eksi |
|---|---|---|
| **IGDB `game_time_to_beats`** (Twitch/IGDB resmi API) | Resmi, ücretsiz, "ana hikâye / tamamlama" ayrımı var | Twitch client id gerekir; bazı oyunlarda veri yok |
| HowLongToBeat | En geniş veri | Resmi API yok, siteyi kazımak gerekir → kullanım şartları ve kırılganlık riski. **Kullanmıyoruz.** |
| Kendi verimiz | Bizim kullanıcılarımızın gerçek bitirme süreleri | Başta az veri; zamanla büyür |

**Karar:** IGDB birincil kaynak. Kendi kullanıcılarımızın bitirme süreleri biriktikçe ikincil kaynak olarak eklenir. Sonuç oyun başına önbellekte tutulur (30 gün).

### 2. "Hangi başarım = oyun bitti?"

Oyun başına bir **bitiş başarımı** bulmamız gerekiyor. Üç katmanlı yaklaşım:

1. **Ad sezgisi** (bugünkü `STORY_RE`, çok dilli hale getirilecek).
2. **Küresel açılma oranı:** Bitiş başarımı genelde bölüm başarımlarının en sonuncusu ve oranı "bölüm 1 > bölüm 2 > … > son". Sıralı bölüm başarımlarının en düşük oranlısı güçlü aday.
3. **Topluluk eşleme tablosu:** `game_completion_map/{platform}_{gameId}` → `{ finishAchievementIds, source, confidence }`. Bir oyunu birden çok kullanıcı onayladığında ("evet, bu başarımla bitirdim") tablo kendiliğinden güçlenir. Admin panelinden elle düzeltilebilir.

Platforma göre:

| Platform | Başarım verisi | Bitiş tespiti |
|---|---|---|
| Steam | Var + küresel oranlar | 3 katmanın hepsi |
| PSN | Var + nadirlik oranı + platin | 3 katman; platin = %100 |
| Xbox | Var + nadirlik (bazı oyunlarda) | Ad + topluluk tablosu |
| Epic | Connector ile var (Legendary) | Ad + topluluk tablosu |
| Nintendo | **Yok** | Sadece süre: oynama süresi ≥ IGDB ana hikâye süresinin ~%90'ı **ve** son 30 günde oynamayı bırakmış → *orta güven*, her zaman kullanıcıya sorulur |

## Otomatik liste kuralları

**Oynadıklarım (`current_games`):**
- Son 14 günde oynanmış (her platformun "son oynama" verisi) ve bitmemiş oyunlar.
- 30 gün oynanmazsa listeden düşer (silinmez, gizlenir).

**Bitirdiklerim (`completed_games`):**
- **Yüksek güven** (%100, platin, topluluk tablosundaki bitiş başarımı açılmış): otomatik eklenir. Bitirme tarihi = o başarımın açılma zamanı.
- **Orta güven** (ad sezgisi, %80+, Nintendo süre kuralı): "Bitirdin mi?" kartında tek tıkla onay.
- Her otomatik kayıtta "otomatik eklendi · geri al" seçeneği olur.

**Bu yıl bitirdiklerim (`target_2026_games`):**
- Bitirme tarihi bu yıl olan Bitirdiklerim kayıtları. Ayrı yazmak yerine Bitirdiklerim'den **türetilir**. Böylece iki liste birbirinden kopamaz.

**Elle ekleme:** Kaldırılmıyor, ama ikinci planda. Kullanıcının elle eklediği / sildiği kayıt otomatik kural tarafından ezilmez (`source: "manual" | "auto"`, `userOverride: true`).

## Veri modeli değişiklikleri

Liste kayıtlarına eklenecek alanlar:

```ts
{
  source: "auto" | "manual",
  platform: "steam" | "psn" | "xbox" | "epic" | "nintendo",
  platformGameId: string,
  completedAt?: Timestamp,          // bitirme anı (başarım zamanı)
  completionSignal?: "perfect" | "platinum" | "finish_achievement" | "story_name" | "playtime",
  confidence?: "high" | "medium",
  userOverride?: boolean,           // kullanıcı elle değiştirdiyse otomatik dokunmaz
}
```

Yeni koleksiyonlar:
- `game_completion_map/{platform}_{gameId}` (topluluk bitiş başarımı tablosu)
- `game_time_to_beat/{igdbId}` (önbellek; IGDB + kendi verimiz)

## Çalışma şekli

- Mevcut cron'lara (Keşfet başarım cron'u, Connector yüklemesi) bir "liste değerlendirme" adımı eklenir. Yeni başarım geldiğinde o oyun yeniden değerlendirilir. Bütün kütüphaneyi baştan taramıyoruz.
- Mevcut `rank_dirty` mantığı gibi bir `lists_dirty` bayrağı kullanılır, iş kuyruk halinde ilerler.
- Firestore'a yazımlar mevcut admin REST yardımcılarıyla (`fsCommit`) yapılır.

## Aşamalar

| # | İş | Tahmini süre |
|---|---|---|
| 1 | Steam: mevcut öneriyi otomatik kurala çevir (yüksek güvende otomatik ekle, geri al), "Bu yıl"ı türet, `source` alanları | 2–3 gün |
| 2 | PSN + Xbox: aynı kurallar (platin / %100 / ad sezgisi) | 2–3 gün |
| 3 | Oynadıklarım'ı tüm platformlarda son oynama verisinden otomatik doldur | 1–2 gün |
| 4 | IGDB entegrasyonu: ortalama bitirme süresi + oyun eşleştirme (platform adı → IGDB id) | 3–4 gün |
| 5 | Topluluk bitiş başarımı tablosu + "bu başarımla bitirdim" onayı + admin düzeltme ekranı | 3–5 gün |
| 6 | Epic (Connector başarımları) ve Nintendo (süre kuralı) | 2–3 gün |
| 7 | Eski elle eklenmiş kayıtları yeni modele taşıma (migration) | 1 gün |

**Toplam:** kabaca 3–4 hafta. Her aşama tek başına canlıya çıkabilir; 1. aşama bittiğinde kullanıcı farkı hemen görür.

## Riskler ve açık sorular

- **Yanlış pozitif:** Yanlışlıkla "bitirdi" demek can sıkar. Bu yüzden orta güven her zaman onaya gider, her otomatik kayıt geri alınabilir.
- **IGDB eşleştirme:** Aynı oyunun platformlarda farklı adı/sürümü var (Remaster, PS5 sürümü vb.). Eşleşmeyen oyunda süre gösterilmez, tahmin yapılmaz.
- **Nintendo gecikmesi:** Nintendo verisi konsolun yüklemesine bağlı, günlerce gecikebiliyor (bkz. `docs/nintendo.md`). Nintendo'da bitirme her zaman kullanıcıya sorulur.
- **Eski veriler:** Elle eklenmiş binlerce kayıt var; bunlara dokunulmaz, sadece yeni alanlar boş kalır.
- **Karar bekleyen:** Yüksek güvende bile "otomatik ekle" mi, yoksa ilk sürümde her şey "onay iste" mi? Öneri: ilk iki hafta her şey onaylı, doğruluğu görünce otomatiğe geç.
