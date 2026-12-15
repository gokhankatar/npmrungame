# Epic / Nintendo — sağlayıcı kanıtı ve uygulama durumu (V2)

Son gözden geçirme: 2026-12-14. Bu dosya V2 sözleşmesinin (`docs/npmrungame-epic-nintendo-v2-cursor.md`) kayıtlarını tutar.
Bu repoda **hiçbir gerçek Epic/Nintendo hesabıyla canlı test yapılmadı**; aşağıdaki "kanıt" başkalarının yayımladığı kaynak kod/dokümandır.

## 1. V1 kısıtı ile V2'nin ilişkisi (çatışma kaydı)

- V1 ve `docs/epic-games.md` / `docs/nintendo.md`: *başka bir uygulamanın istemci kimliğini/sırrını taklit etme, kimlik doğrulamayı atlama, parola/çerez isteme yok.* Bu bir **repo tasarım kuralı**; upstream'in izni değil.
- V2: belgesiz API'lerin **araştırılması ve adapter geliştirilmesi kapsam içi**; ancak aynı V2 metni, yayımlanmış üçüncü taraf istemci kimliğini otomatik olarak kullanma hakkımız olmadığını ve erişim kontrollerinin aşılmayacağını da söyler.
- Çözüm: adapter + normalizasyon + taşıma (HTTP, bayrak arkasında) + testler yazıldı. **Doğrudan canlı bağlantı için gereken kimlik (Epic launcher / Nintendo Switch Online uygulama istemcisi) bu repoda YOK ve eklenmedi.** Doğrudan taşıma `Authorization` değerini dışarıdan (onaylı kaynak) bekler; yoksa `permission_required` döner ve **hiç ağ çağrısı yapmaz**.
- Otomatik veri yolu olarak, kullanıcının **kendi bilgisayarında zaten yetkili** kaynaktan okuyan **companion** yazıldı (parola/belirteç yüklenmez).

## 2. Kaynak tablosu (SHA'lar 2026-12-14'te `--depth 1` klonla çözüldü)

| repo | SHA | lisans | yol / sembol | yetenek | kanıt seviyesi | yetki durumu | kalan test |
|---|---|---|---|---|---|---|---|
| AniketRaj314/gaming-stats-api | `0c6dfc0129aabd3c4194c6eb8874f616a99ef02e` | MIT | `docs/epic.md` | Epic kütüphane (sayfalı), oynama süresi (sn), katalog, şifreli oturum, zamanlı senkron; **başarım yok, son oynama yok** | yayımlanmış uygulama dokümanı | Launcher oturumu kullanır → yetki **çözülmemiş** | Gerçek hesapla E3 |
| Adam-Dickinson/Trophy-Locker | `e06b9fb16f34f2b6769cf9f38f00c3b6e335e49e` | GPL-3.0 (kod kopyalanmadı) | `docs/PROVIDERS.md` (§Epic Games, 2026-09-25) | library/items, playtime/account, catalog bulk, GraphQL başarım şeması + unlock'lar; hCaptcha'lı 500, 401 JSON | yazarın canlı hesap raporu (317 öğe, 46 başarımlı oyun) | Launcher istemci kimliği → yetki **çözülmemiş** | E3/E4 kendi hesabımızla |
| legendary-gl/legendary | `170964e75affc0c04be467ec2b12879376738ef5` | GPL-3.0 (yalnızca protokol kanıtı) | `legendary/cli.py` `list --json` (`vars(game)`), `models/game.py` `catalog_item_id`/`namespace` | Kütüphane listesi; **oynama süresi yok** | kaynak kod incelemesi | Yerel, kullanıcının kendi kurulu aracı | Gerçek `legendary list --json` çıktısı ile doğrulama |
| robtme/nintendo-go (eski wolveix) | `699a12f924185b6ec81916398a0eed458d6ef391` | Apache-2.0 | `playhistory.go` (`PlayHistory`, `Title`, `Day`, `GetPlayHistory`), `nintendo_test.go` örnek şema | `play_histories`: yaşam boyu dk, ilk/son oynama (RFC3339), sistem etiketi, son günler (bare date), `hiddenTitleList` | kaynak kod + SDK'nın kendi sentetik fixture'ı | Nintendo hesabı belirteci → resmi 3. taraf izni **yok** | N3 gerçek hesapla |
| raycast/extensions `switch-game-play-history` | (belirtilen yol; klonlanmadı) | MIT (monorepo) | `src/helpers/nintendo.ts` | TS referansı | Yalnızca README düzeyinde incelendi | aynı | SHA/yol sabitlenip incelenmeli |
| samuelthomas2774/nxapi | (klonlanmadı) | AGPL-3.0 | — | Nintendo servisleri araştırma referansı | **incelenmedi** | — | — |
| JosefNemec/PlayniteExtensions EpicLibrary | (klonlanmadı) | MIT | — | Masaüstü Epic kütüphanesi | **incelenmedi** | — | Playnite dışa aktarım yolu araştırılacak |

Nintendo/Epic EULA ve kullanım şartları (V2 §9) okunmadan herkese açık yayın yapılmaz. Hesap askıya alınma riski sıfır değildir.

## 3. Uygulama durumu

Sınıflandırma: *documented* · *authorization unresolved* · *implemented/tested (fixture)* · *live verified*.

| Özellik | Kod | Fixture testi | Canlı hesap doğrulaması | Erişim / izin | Kullanıcı eylemi |
|---|---|---|---|---|---|
| Epic kimlik (doğrudan OAuth) | **Yok (bilinçli)** | — | Hayır | Onaylı istemci yok → `permission_required` (arayüzde gösterilir) | Epic'ten resmi istemci/izin |
| Epic kütüphane normalizasyonu | Evet (`shared/platforms/epic.ts`) | Evet (sayfalama, kopya artifact, DLC/motor dışı, kimlik kararlılığı, katalog eksik) | **Hayır** | Doğrudan: yetkisiz; Companion: Legendary `list --json` | Companion ile kendi kütüphaneni gönder |
| Epic oynama süresi | Evet (saniye, hesap eşleme, belirsizlik) | Evet (0 vs eksik, 3600 sn, çok artifact = belirsiz) | **Hayır** | Companion (Legendary) **oynama süresi vermez** → "bilinmiyor" | Başka onaylı kaynak (Playnite dışa aktarımı?) araştırılmalı |
| Epic başarımlar | Normalizasyon evet; **GraphQL istek metni yazılmadı** (kaynaktaki sorgu doğrulanmadan tahmin edilmedi) | Evet (XP/tarih/gizli/403≠unsupported) | **Hayır** | Yetkisiz | Sorgu metni upstream'den doğrulanmalı |
| Nintendo geçmiş | Evet (`shared/platforms/nintendo.ts` + Connector ZNEJ) | Evet (65 dk=3900 sn, Switch/Switch 2 ayrı, bilinmeyen sistem, gizli başlık okunmaz, günlük ayrı) | **Hayır** (sahip hesabıyla Connector’da denenecek) | Doğrudan sunucu: yetkisiz; **Electron Connector**: Nintendo Account PKCE → ZNEJ `play_histories` (session token yalnızca yerelde) | Panel → Nintendo → Bağla → Connector |
| Nintendo oynama süresi + konsol | Evet | Evet | **Hayır** | aynı | aynı |
| Companion (eşleştirme, CLI, yayın) | Evet | Evet (emülatör: eşleştirme, tek kullanım, süre dolumu, iptal, idempotency, 429, boş görüntü reddi, eşzamanlı yayın, bağlantı kesme, CLI uçtan uca) | CLI → gerçek sunucu mantığı → emülatör; **gerçek Firebase prod'da denenmedi** | Sunucuda Firestore yönetici kimliği gerekir | Aşağıdaki kurulum |
| Bulut otomatik senkron | **Yok** | — | — | Doğrudan erişim yetkisi olmadan açılamaz | — |

Manuel CSV/JSON içe aktarma aynen duruyor; companion kayıtları (`c_` önekli, `source=companion_sync`) manuel kayıtların üzerine yazamaz ve tersi de geçerlidir.

## 4. Mimari

- `shared/platforms/types.ts` — `Platform`, `SourceKind`, `AccessState`, `ValueState`, `Snapshot`, `ReadTransport`, `ProviderError`.
- `shared/platforms/epic.ts` / `nintendo.ts` — saf normalizasyon + adapter (taşımadan bağımsız).
- `shared/platforms/transport.ts` — `FixtureTransport`, `HttpReadTransport` (bayrak + yetkili `Authorization` + host izin listesi + mutasyon yasağı + challenge/401/403/429/5xx sınıflama + sınırlı geri çekilme), gözlemlenen rotalar.
- `shared/platforms/ingest.ts` — companion yükünü **sunucuda** normalize eder (cihazın "doğrulanmış" iddiası kabul edilmez).
- `server/utils/firestoreAdmin.ts` — `firebase-admin` olmadan Firestore REST (servis hesabı JWT veya emülatör).
- `server/utils/companion.ts` — eşleştirme, cihaz kimliği (yalnızca SHA-256 hash saklanır), yayımlama: önce yeni `syncId` belgeleri, sonra `platform_connections` belgesi iyimser önkoşulla güncellenir (**atomik yayın**), sonra eski belgeler silinir; istemci yalnızca yayımlanmış `syncId`'yi görür.
- Uç noktalar: `POST /api/companion/pair`, `POST /api/companion/redeem`, `POST /api/companion/snapshots`, `DELETE /api/companion/devices/:id`, `GET /api/platforms/:platform/status`, `POST /api/platforms/:platform/disconnect`.
- `companion/npmrungame-companion.mjs` — sıfır bağımlılık CLI (`pair`, `sync epic|nintendo`, `status`, `forget`).

## 5. Kurulum (sunucu)

1. Firebase/Google Cloud'da Firestore erişimli bir **servis hesabı** oluştur (yalnızca Cloud Datastore User); anahtarı `.env`/Vercel'e koy: `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`, (`FIREBASE_PROJECT_ID`).
2. `ENABLE_COMPANION_SYNC=true` (varsayılan kapalı).
3. `firestore.rules` dosyasını **elle** Console'a yayımla (otomatik deploy yok). Yeni: `platform_connections` (okuma sahibi, yazma yok), `user_platform_games` içinde `c_` önekli kayıtlara istemci yazamaz; `companion_pairs` / `companion_devices` istemciye tamamen kapalı.
4. İndeks gerekmiyor (cihaz sorgusu tek alanlı eşitlik).
5. Zamanlayıcı **sunucuda yok**: senkron companion tarafında tetiklenir (Windows Görev Zamanlayıcı / cron ile `sync` komutu).

## 6. Bilinen kısıtlar ve riskler

- Companion belirteci yerel dosyada (`~/.npmrungame-companion/config.json`, mod 0600) durur; OS anahtar zinciri **kullanılmıyor** (sıfır bağımlılık kısıtı).
- Bellek içi hız sınırlayıcı çok örnekli dağıtımda örnek başınadır; cihaz başına en az 60 sn senkron aralığı Firestore'da zorlanır.
- Senkron sırasında cihaz iptal edilirse yayım iptal edilir (son kontrol ile yayım arasında küçük bir yarış penceresi vardır).
- Hesap silinirse companion yazamaz (`registered_users` yoksa 403); cihaz belgeleri otomatik silinmez (sunucu uç noktası ile kullanıcı tarafından `disconnect` edilmeli).
- Manuel ve companion aynı oyunu farklı kimlikle içeriyorsa (Epic'te manuel kimlik `t-<başlık>`, companion `namespace`) ikisi de listelenir; başlığa göre birleştirme **bilerek yapılmaz**.
- Önizleme hata mesajları (manuel içe aktarma) yalnızca Türkçe.
- Geri alma, sonraki içe aktarmada üzerine yazılmış eski değeri geri getirmez.
- Doğrulanmamış: Legendary çıktı alanları gerçek bir `legendary list --json` ile denenmeli; Nintendo dosya şeması nintendo-go'nun kendi örnek fixture'ına dayanır.

## 7. "Kullanıcı hiçbir teknik şey yapmasın" araştırması (2026-12-14)

| Bulgu | Kaynak | Sonuç |
|---|---|---|
| Resmi Epic OAuth kapsamları yalnızca `basic_profile`, `friends_list`, `presence` (+ `country`); kütüphane/süre/başarım kapsamı yok | [EAS Get Started](https://dev.epicgames.com/docs/epic-online-services/accounts-and-social/eos-epic-account-services/getting-started), [EOS_EAuthScopeFlags](https://dev.epicgames.com/docs/api-ref/enums/eos-e-auth-scope-flags?lang=en-US) | Resmi giriş yalnızca kimlik (accountId) verir |
| Epic: başarım bilgisi web API'sinden alınamaz | [Epic forum yanıtı](https://forums.unrealengine.com/t/epic-games-web-api-get-players-total-xp/1138284) | Resmi başarım yolu yok |
| Exophase modeli: temel profil izni + kullanıcının HERKESE AÇIK Epic profili; yalnızca başarımlı oyunlar, **süre yok** | [Exophase duyurusu](https://forums.exophase.com/threads/epic-games-achievement-tracking-added.55201/), [limit açıklaması](https://forums.exophase.com/threads/exophase-is-not-tracking-all-epic-games.73846/) | Başarım için kullanıcı hesabına dokunmayan yol; süre Epic'te masaüstü istemciye özel |
| Legendary/Heroic/Rare için ban bildirimi bulunamadı; EULA yetkisiz yazılımı yasaklar ve hesap kapatma hakkını saklı tutar | [Epic EULA](https://legal.epicgames.com/store/eula), topluluk tartışmaları | Risk düşük ama sıfır değil → varsayılan yol yapılmaz |
| **Canlı deneme:** `store.epicgames.com/graphql` ve `www.epicgames.com/graphql` kimlik doğrulamasız POST'a Cloudflare 403 (`cf_challenge`) döndü | kendi probumuz, 2026-12-14 | V2 kuralı gereği **durduruldu**; WAF/challenge aşılmaz. Sunucudan herkese açık profil okuma Epic izni/izin listesi olmadan çalışmaz |

Karar: herkese açık profil başarımı (Katman A) Epic'in sunucu erişimine izin vermesine bağlı. Epic Developer Portal uygulaması + marka incelemesi + Epic ile iletişim (allow-list/ortaklık) gerekir. O zamana kadar çalışan yol companion'dır.

## 8. Epic oynama süresi (araştırma, 2026-12-14)

| Kaynak | Ne verir | Not |
| --- | --- | --- |
| Epic launcher kütüphane servisi `GET library-service.live.use1a.on.epicgames.com/library/api/public/playtime/account/{accountId}/all` (Bearer) | Oyun başına `artifactId` (= Legendary `app_name`) + `totalTime` (saniye) | Belgelenmemiş ama launcher'ın kendi API'si. Playnite Epic eklentisi, Obelisk ve Heroic (PR #6249, Aralık 2026 birleşti; okuma + yazma) kullanıyor. Heroic token'ı `legendary get-token --bearer` ile alıyor. |
| Aynı serviste `PUT .../playtime/account/{id}/bulk` | Süre yazar | Biz KULLANMAYACAĞIZ (yalnızca okuma). |
| Epic GraphQL `playtimeTracking` | Tek oyun süresi | Cloudflare korumalı, kullanmıyoruz. |
| Playnite yerel sayaç | Yalnızca Playnite'tan başlatılan oturumlar | `playnite_local` etiketli yedek yol. |

Son oynama tarihi bu uçta yok; Epic bunu vermiyor. UI'da gizli kalır.

Sunucu bu API'yi çağıramaz (Epic girişi sunucuda yapılamaz); okuma companion'da, kullanıcının makinesinde yapılır. Legendary kurulumu `get-token --bearer` destekliyor (v0.21.1 doğrulandı: `--bearer`, `--json`).
