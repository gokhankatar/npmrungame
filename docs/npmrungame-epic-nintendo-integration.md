# npmrungame — Epic Games & Nintendo Integration

> **Cursor Agent implementation specification** | v1.0 | 2026-12-14
>
> Mevcut Steam ve PlayStation entegrasyonlarına Epic Games Store ve Nintendo Switch / Switch 2 desteği ekle. Bu doküman yeni bir proje başlatma talimatı değildir. Mevcut repo, veri tabanı, API sözleşmeleri ve UI tasarımı korunacaktır.

## 0. Cursor için çalışma emri

Bu dosyayı bir uygulama planı ve teknik kabul kriterleri olarak kullan. Sadece öneri yazmakla kalma: repoyu incele, planı kaydet, güvenli ve test edilebilir değişiklikleri uygula. Canlı servis erişimi için gerekli yetki/izin veya test hesabı yoksa mock ve import akışlarını tamamla; çalışmayan bağlantıyı başarılı olarak gösterme.

- Önce `AGENTS.md`, `.cursor/rules`, README, mevcut Steam/PSN provider'ları, auth, persistence, queue, UI, migration ve test altyapısını incele. Mevcut branch ve değişiklikleri koru; destructive git komutu çalıştırma.
- Bu belgedeki TypeScript isimleri ve yollar örnektir. Mevcut framework, ORM, backend, API ve klasör düzenine adapte et; sırf bu belgede örnek var diye yeni NestJS/Express, DB, Redis veya microservice kurma.
- Mevcut provider contract'ı varsa genişlet; paralel bir platform mimarisi yaratma. Geriye uyumluluk ve Steam/PSN regresyon testleri zorunlu.
- Kaynakları güncel olarak incele, kullanılan commit SHA/tag, lisans ve tarihleri `docs/integrations/provider-evidence.md` (veya mevcut docs düzeninde) kaydet. Kaynakların hiçbiri resmi Store API kullanım izni anlamına gelmez.
- Endpoint, field, unit veya authorization davranışını uydurma. `verified`, `documented`, `unknown`, `blocked` durumlarını ayır. Bu dokümandaki upstream bilgiler açık kaynak raporlarıdır, bizim canlı test sonuçlarımız değildir.
- Epic ve Nintendo için ayrı feature flag, test fixture, bağlantı yaşam döngüsü ve kill switch. Prod'da varsayılan kapalı. Açık, uygun yetki ve kullanım şartları doğrulanmadan gerçek kullanıcı bağlantısı/otomatik sync açma.
- Gerçek hesap şifresi, 2FA kodu, cookie, token, client secret veya auth callback'i Cursor'a, issue'ya, log'a, Git'e ya da test fixture'ına girilmemeli. Gerçek credential yalnız yetkili kullanıcının yerel güvenli ortamında kullanılmalı.
- Onaylanmış erişim yoksa üçüncü taraf istemci kimliğini taklit etme, yayınlanmış başka uygulama secret'ını kullanma, CAPTCHA/WAF/attestation/erişim kontrolünü aşma. Hesap erişiminde platform reddederse dur. Auth akışı için resmi izinli client veya kullanıcı tarafından sağlanan izinli veri export'u kullan.
- Live smoke test ayrı, düşük değerli, sahibi tarafından izin verilmiş test hesabı ile ve yalnız izinli yöntemle yapılmalı; CI asla gerçek provider hesabına bağlanmamalı.
- Her faz sonunda diff, test sonuçları, unresolved blocker, manuel adım, değişen migration ve kalan iş yaz. Kodda `TODO` varsa sebebi açık olsun. Var olan kullanıcı verisini silme.

### 0.1 İşin başarı tanımı

1. Steam + PSN mevcut işlevleri aynen çalışıyor.
2. Epic ve Nintendo platformları aynı birleşik kütüphane, oyun detayı, istatistikler, bağlantı yönetimi ve privacy modeline ekleniyor.
3. İzinli yöntemle Epic hesabı, kütüphane, oynama süresi ve desteklenen oyunlarda başarımlar bağlanabiliyor; izin/erişim eksikse import veya kapalı beta durumunda kalıyor.
4. Nintendo Switch ve Switch 2 oyun aktivitesi, süre ve son oynama bilgileri ayrıştırılabiliyor; Nintendo'nun merkezi trophy sistemi varmış gibi gösterilmiyor.
5. Veri doğruluğu ve güvenlik: kaynak, erişim durumu, son güncelleme, eksik veri ve kesinlik kullanıcıya gösteriliyor.
6. Bağlantı kesme, veri silme, hata yönetimi, backoff, idempotent sync, concurrency ve testler tamamlanıyor.

## 1. Ürün kapsamı ve gerçekçi beklentiler

Bu proje oyun platformlarını tek bir oyuncu profili ve başarı cüzdanında birleştirmeyi hedefliyor. Dört platformu desteklemek güçlü bir farklılaştırıcı olabilir; ancak dünyada ilk/tek olduğuna dair doğrulanmış kanıt yok. GameTome, GameTrack, GameSum ve Trophy Locker gibi benzer çözümler mevcut. Pazarlamada benzersizlik iddiası kullanmadan önce canlı, özellik bazında rakip analizi yap.

| Feature | Epic | Nintendo |
|---|---|---|
| Account link | Resmi EOS identity mümkün; Store data yetkisi ayrı | Hesap için izinli erişim araştırılmalı; community flow mevcut |
| Profile | Account identity; avatar garanti değil | Account identity; Mii/avatar ayrıca doğrulanmalı |
| Library | Store library kayıtları; DLC/edition ayrıştır | Play history = oynanan oyunlar; sahiplik değil |
| Playtime | Community Store API: saniye | Community ZNEJ: dakika; sistem bazlı |
| Last played | İncelenen playtime endpoint'inde yok | Tarih bilgisi kaynakta mevcut |
| Daily playtime | Doğrulanmadı; snapshot farkı yalnız tahmin | Yakın döneme ait günlük aggregate mevcut; tam geçmiş değil |
| Native achievements | Destekleyen oyunlarda Epic Store achievements | Merkezi console achievement sistemi yok |
| Unlock date / XP / tier | Desteklenen kayıt ve schema'dan | Merkezi sistem için not supported |
| Friends / presence | V2, izin ve privacy doğrulaması gerekli | V2, Coral; auth riski daha yüksek |
| Purchases | Ownership ile library ayrımını koru | Oynanma, satın alma kanıtı değildir; V2 araştırma |

**MVP:** Epic identity + library + playtime + achievements; Nintendo play history + playtime + date + console family. Bunların yalnız yetki ve canlı doğrulama sağlanan alt kümeleri açılır. Friends, presence, game-specific Nintendo stats ve npmrungame milestones ayrı faz.

## 2. Mimari ve domain modeli

```mermaid
flowchart TD
    U[Existing web/mobile UI] --> B[Existing backend API]
    B --> L[Account linking service]
    B --> R[Provider registry]
    L --> V[Encrypted token vault]
    R --> S[Steam - existing]
    R --> P[PlayStation - existing]
    R --> E[Epic adapter]
    R --> N[Nintendo adapter]
    R --> I[User file import adapter]
    E --> H[Approved upstream HTTP client]
    N --> H
    H --> Q[Sync orchestration]
    I --> Q
    Q --> M[Validation and normalization]
    M --> D[Existing DB and aggregates]
    D --> B
```

Provider'lar UI veya başka bir provider ile doğrudan iletişim kurmamalı. Token vault, HTTP transport, retry policy, capability mapping, normalization ve sync scheduling ortak olmalı. Provider'a ait schema ve endpoint'leri provider içinde izole et.

```ts
// Adapt to existing types; do not create a second incompatible core.
type Platform = 'steam' | 'playstation' | 'epic' | 'nintendo';
type Support = 'supported' | 'unsupported' | 'unknown';
type Availability = 'available' | 'private' | 'not_authorized' | 'temporarily_unavailable' | 'unknown';
type Capability = { support: Support; availability: Availability };
type CapabilityKey = 'profile' | 'ownedLibrary' | 'playedLibrary' | 'playtime' |
  'lastPlayed' | 'dailyPlaytime' | 'nativeAchievements' | 'achievementXP' | 'friends' | 'presence';
type Capabilities = Record<CapabilityKey, Capability>;

type DataStatus = 'complete' | 'partial' | 'unsupported' | 'unavailable' | 'not_authorized';
type Provenance = { source: string; fetchedAt: string; precision?: 'second' | 'minute' | 'day' | 'estimated' };
type ReadResult<T> = { status: DataStatus; data: T | null; provenance: Provenance; nextCursor?: string };
interface ProviderContext { connectionId: string; ownerId: string; signal?: AbortSignal }
interface ProviderAdapter {
  readonly platform: Platform;
  getCapabilities(ctx: ProviderContext): Promise<Capabilities>;
  getProfile(ctx: ProviderContext): Promise<ReadResult<ProviderProfile>>;
  listGames(ctx: ProviderContext, cursor?: string): Promise<ReadResult<ProviderGame[]>>;
  getPlaytime(ctx: ProviderContext): Promise<ReadResult<ProviderPlaytime[]>>;
  getAchievementDefinitions(ctx: ProviderContext, gameKey: string): Promise<ReadResult<AchievementDefinition[]>>;
  getAchievementProgress(ctx: ProviderContext, gameKey: string): Promise<ReadResult<AchievementProgress[]>>;
}
// Auth lifecycle is separate: begin/complete (where officially supported), refresh, validate, disconnect.
```

`ProviderProfile`, `ProviderGame`, vb. mevcut domain modelleriyle eşleştir. `unsupported` ile `available but zero` eşit değildir. `not_authorized` ile provider down ayrıştırılır. API'de null değer gerçek sıfırla değiştirilmez. Native achievement ile app milestone farklı source/type taşır.

### 2.1 Veri modeli (mevcut şemaya uyarlanacak)

| Logical entity | Alanlar / constraints |
|---|---|
| PlatformConnection | id, userId, platform, providerAccountId (opaque), status, consentVersion, grantedScopes, authMode, lastSuccessfulSyncAt, lastAttemptAt, syncGeneration; unique(userId, platform, providerAccountId) |
| EncryptedCredential | connectionId, ciphertext, keyVersion, expiry, credentialType; yalnız backend erişimi; plaintext yok |
| PlatformGame | platform, externalGameKey, title, imageUrl, metadataSource; unique(platform, externalGameKey) |
| ExternalGameAlias | platformGameId, aliasType, aliasValue (namespace/appName/catalog id/title id/system), unique scoped alias; collision kayıtları |
| CanonicalGame | mevcut birleşik katalog ID'si; manual override ve mapping confidence |
| UserPlatformGame | connectionId, platformGameId, ownershipStatus (owned/played/unknown), totalPlaytimeSeconds nullable, firstPlayedDate nullable, lastPlayedDate nullable, precision, source, dataStatus |
| DevicePlaytime | connectionId, platformGameId, systemKey, seconds, datePrecision, observedAt; yalnız kaynak gerçekten ayırıyorsa |
| DailyPlaytime | connectionId, platformGameId, sourceDate, timezone nullable, systemKey nullable, seconds, origin (reported/estimated); unique stable key |
| AchievementDefinition | platformGameId, externalAchievementId, name, description, hidden, locked/unlockedIcon, xp nullable, tier nullable, rarityPercent nullable, source |
| AchievementProgress | connectionId, definitionId, state (unlocked/locked/unknown), unlockedAt nullable, progress nullable, observedAt; unique(connectionId, definitionId) |
| SyncRun | connectionId, generation, idempotencyKey, stage, status, counts, errorCode, startedAt, endedAt, cursor (nonsecret) |
| AppMilestone | versioned ruleId, userId, progress, unlockedAt, origin=app; native counts'tan ayrı |

Migration additive olmalı. Foreign keys, unique indexes, tenant isolation, pagination index, query performansı ve rollback planı ekle. Tek bir platform hesabının birden çok site hesabına bağlanması konusunda mevcut politikayı koru; açık bir policy yoksa güvenli default + migration planı öner. Upstream IDs numeric görünse bile string/opaque olarak sakla; JS integer precision'a güvenme.

### 2.2 Game identity / cross-platform dedup

- Epic: `namespace`/sandbox, `catalogItemId`, `appName`/`artifactId`, `productId` farklı anlam taşır. Base game, DLC, editor, engine, demo, edition ayrımı. Bir namespace'i otomatik olarak tek bir base game sayma; mapping kanıtını kaydet.
- Nintendo: title ID, system ID/family ve katalog ID ayrımını koru. Switch oyunu Switch 2 üzerinde oynanmış olabilir; çalıştırılan cihaz ile oyunun native platform sürümünü karıştırma.
- Platformlar arasında mevcut canonical catalog/IGDB varsa external mapping kullan; yalnız title eşitliğiyle merge etme. Remaster, remake, demo, edition, bundle, regional naming ve roman rakamları için güvenli fallback.
- Canonical unique game sayısı ile platform game count ayrı. Native achievement'lar platform bazında; aynı oyunun Steam ve Epic başarımları tek kazanım gibi birleştirilmesin.
- Cross-platform toplam süreyi yalnız doğrulanmış, birbirinden bağımsız kaynaklar için topla; cihaz aggregate ve account aggregate aynı süreyi iki kez eklemesin. Source overlap bilinmiyorsa göster ve toplamı partial olarak işaretle.

## 3. Epic Games — araştırma ve uygulama

### 3.1 Resmi / unofficial erişim ayrımı

Epic Online Services (EOS) Auth, kendi Developer Portal uygulaması ile kullanıcı identity sağlayabilir [E1]. EOS achievement API kendi product/sandbox/deployment kapsamındaki başarımlar içindir [E2]. EOS ile bütün Epic Store oyunlarının library/playtime/achievement erişimi varsayılmaz.

Epic Store EULA reverse engineering ve yetkisiz kullanım konusunda kısıtlamalar içerir [L1]. Platform sahibi izni, uygulanabilir bölgesel şartlar ve veri işleme kapsamı doğrulanmadan canlı Store adapter'ı yayınlama. Kullanıcının consent'i tek başına platform yetkisi sağlamaz. Gerekirse platforma partner/API access talebi gönder. Ürün için resmi identity bağlantısı ve kullanıcı tarafından verilen import, Store access'ten bağımsız çalışsın.

### 3.2 Kaynak kodları (öncelikli)

- [E3] Legendary: https://github.com/legendary-gl/legendary — Python Store client, auth/lifecycle, library pagination, metadata, achievement queries. `legendary/api/egs.py`, `legendary/core.py`, `legendary/utils/` içindeki query definitions ve CLI `achievements` komutu. Güncel repo'da exact path'i ara.
- [E4] Heroic: https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher — TypeScript desktop launcher. Epic playtime integration ve process/storage mimarisi için referans; local tracking ile remote total ayrımını kontrol et.
- [E5] Trophy Locker: https://github.com/Adam-Dickinson/Trophy-Locker/blob/main/docs/PROVIDERS.md — Epic spike, field mapping, error modes ve token rotation. 2026-09-25 tarihli canlı test iddiaları maintainer'a aittir, bizim testimiz değil.
- [E6] Playnite SuccessStory: https://github.com/Lacro59/playnite-successstory-plugin — Epic achievements implementasyonunu ara. Kaynak lisansı ve dependency lisanslarını kontrol et.

### 3.3 Auth implementation (approved client only)

1. Mevcut site oturumundan ayrı `connect` transaction üret. Tek kullanımlık state, owner binding, expiry ve destekleniyorsa PKCE. Resmi Epic login ekranına yönlendir; şifre/2FA uygulamaya girilmez.
2. Kendi uygulaman için kayıtlı redirect URI ve izinli grant kullan. Callback state/issuer/redirect/owner doğrula; authorization code tek kullanımlık. Code exchange yalnız backend'de. Account identity verify ile `providerAccountId` ve token scope doğrulanır.
3. Access/refresh token, expiry, scope ve refresh rotation'ı encrypted vault'a atomik kaydet. Tek connection için refresh lock; eski refresh token ile yarışan worker'ları önle. Provider token ömrünü hardcode etme; response'tan al.
4. Refresh öncesi güvenli expiry buffer. `invalid_grant`, revoked token -> `reauth_required`, sync durur. CAPTCHA veya 403 -> `blocked`/`not_authorized`, otomatik workaround yok. Logout/disconnect mevcut provider yetkili revocation desteğine göre; yalnız bu uygulamanın yetkisini hedefle.
5. Resmi client token'ı Store endpoint'lerine erişim vermiyorsa bunu `not_authorized` yap. Başka client secret, launcher identity veya browser cookie kullanarak scope yükseltme. Maintainer'ların unofficial auth ayrıntılarını production credential olarak alma.

### 3.4 Store API reference map (community documented, NOT public contract)

Aşağıdaki endpoint'ler kaynakların belgelediği adaylardır. Yalnız uygun yetkiyle çağrılabilir; exact host/path/query/scope, region ve API davranışları uygulama öncesi yeniden kontrol edilmeli. POST GraphQL yalnız allowlist edilmiş read query olabilir; mutation yasak.

| Capability | Observed endpoint / operation | Notes |
|---|---|---|
| Account token | `POST https://account-public-service-prod03.ol.epicgames.com/account/api/oauth/token` | İzinli client/grant; token scope kontrolü |
| Verify | `GET /account/api/oauth/verify` (account service) | Yalnız kendi session |
| Library | `GET https://library-service.live.use1a.on.epicgames.com/library/api/public/items` | `includeMetadata=true`; `responseMetadata.nextCursor` |
| Playtime | `GET https://library-service.live.use1a.on.epicgames.com/library/api/public/playtime/account/{accountId}/all` | `artifactId`, `totalTime` (seconds); accountId backend'de session'dan |
| Catalog | `GET https://catalog-public-service-prod06.ol.epicgames.com/catalog/api/shared/namespace/{namespace}/bulk/items` | `id`, locale/country; title/cover; missing catalog possible |
| Achievement schema | `POST https://launcher.store.epicgames.com/graphql` — `Achievement.productAchievementsRecordBySandbox` | sandboxId, locale; catalog definitions, XP/tier/rarity |
| Player progress | same GraphQL — `PlayerAchievement.playerAchievementGameRecordsBySandbox` | epicAccountId, sandboxId; unlocked records |

Önemli: `store.epicgames.com/graphql` ve launcher GraphQL aynı host değildir; topluluk testinde ilkinde erişim engeli gözlenmiştir. Engeli aşma; authorized path yoksa feature kapalı. Kaynaklarda public schema sorgusu görülebilir, ancak anon erişim üretim kullanım izni anlamına gelmez.

### 3.5 Epic response normalization

Aşağıdaki JSON'lar **sentetik fixture** örnekleridir; tüm upstream schema'yı temsil etmez.

```json
{"responseMetadata":{"nextCursor":"demo-page-2"},"records":[{"namespace":"demo-sandbox","catalogItemId":"demo-catalog","appName":"demo-artifact","sandboxName":"Example Game","productId":"demo-product","recordType":"APPLICATION"}]}
```

```json
[{"accountId":"demo-account","artifactId":"demo-artifact","totalTime":5400}]
```

- `5400` saniye = 90 dakika. Minutes veya milliseconds kabul etme. Nonnegative safe integer kontrolü; bozuk kayıt -> quarantine/partial result.
- Library pagination cursor opaque; max pages, repeated-cursor guard, checkpoint; yalnız başarılı complete sweep ile reconciliation. Partial page sonucu eski library verisini silmemeli.
- `artifactId` -> `appName` mapping; unknown key için unresolved record, sessizce drop etme. Catalog title eksikse fallback; `sandboxName` bazen codename'dir. Metadata cache locale/country-aware olsun.
- Bir oyunun library'de bulunması `played` olduğu anlamına gelmez. Playtime endpoint'inde kayıt yoksa null/unknown; sıfır yalnız kaynak açıkça sıfır bildirirse.
- Son oynama tarihi bu endpoint'te belgelenmemiş. `lastPlayedAt` için `fetchedAt`, acquisition date veya sync zamanı yazma. Snapshot farkından çıkarım yapılırsa `estimated` olarak ayrı sakla ve UI'da belirt.

### 3.6 Epic achievements join algorithm

1. Unique eligible sandbox setini oluştur. Schema query'yi global cache'den oku (locale + sandbox scoped). Catalog metadata ile mapping yap.
2. `Achievement.productAchievementsRecordBySandbox` içindeki `achievements[].achievement` ile definition üret; source ID `name`, XP, tier, rarity, hidden/locked/unlocked display text/icons varsa normalize et.
3. `PlayerAchievement.playerAchievementGameRecordsBySandbox` içindeki `records` ve `playerAchievements[].playerAchievement` kayıtlarını `achievementName` -> definition `name` ile join et. `unlockDate`, progress ve XP kaynakta varsa kaydet.
4. GraphQL HTTP 200 olsa bile `errors` ve null branches kontrol edilir. Schema null -> support unknown/unsupported (kaynak cevabının anlamı doğrulanmalı). `records: null` -> unlocked=0 gibi görünse bile yalnız kesin olarak unplayed/complete response semantiği doğrulanırsa locked kabul et. Unauthorized/private/error -> unknown; eski unlock verisini silme.
5. Unlocked-only response'un eksik achievement'larını locked olarak üretmek için schema ve progress read'lerinin ikisi de eksiksiz/authoritative olmalı. Unknown durum UI'da ayrı.
6. Hidden locked text boşsa spoiler açığa çıkarma. Unlock olduktan sonra sağlayıcının izinli text/icon'u göster. XP ve tier source-based; rarity 0–100, percent scaling test edilir. Platinium/platinum gibi tahmini tier üretme; kaynaktaki değerleri normalize et, bilinmeyeni unknown bırak. XP toplamına app milestone veya farklı platform puanı katma.
7. `first sync` historical unlocks için bildirim spam'i oluşturmasın. Sonraki sync'te yeni unlock için idempotent notification; aynı achievement ikinci kez bildirilmeyecek.

```ts
// Conceptual only: use actual validated schemas and existing types.
for (const definition of definitions) {
  const record = unlockedById.get(definition.externalAchievementId);
  const state = record?.unlocked === true ? 'unlocked' :
    progressIsAuthoritative && schemaIsComplete ? 'locked' : 'unknown';
  // Preserve previously known unlocks on transient/partial failures.
  upsertProgress({ definition, state, unlockedAt: record?.unlockDate ?? null });
}
```

## 4. Nintendo Switch / Switch 2 — araştırma ve uygulama

### 4.1 Doğru veri kaynağını seç

Nintendo'nun resmi Switch App ve Store App uygulamaları oyun aktivitesi sunuyor [N1][N2]. Topluluk ZNEJ backend'ine erişimi belgelemiş. Bu genel üçüncü taraf developer API'si değildir. MVP için ZNEJ play history odaklı ilerle. Coral (NSO), Moon (parental controls), Zelda/SplatNet gibi özel servisler ayrı risk, authorization ve privacy kapsamı gerektirir. MVP'de zorunlu değiller.

Nintendo Switch 2 merkezi kupa/achievement sistemi sunmuyor (Nintendo'nun basına açıklaması [N7]); gelecekte platform desteği değişirse capability güncellenir. Oyun içi achievement veya Zelda Notes madalyası merkezi trophy anlamına gelmez. Nintendo Gold/Platinum Points native achievement değildir.

### 4.2 Kaynaklar

- [N3] https://github.com/robtme/nintendo-go — güncel repo; eski `wolveix/nintendo-go` adresi bu repoya yönleniyor. Go implementasyonu; README, login/token, play history types, system enum ve date/unit dönüşümleri. Apache-2.0 olarak listelenmiş; kullanılacak commit'te doğrula.
- [N4] https://pkg.go.dev/github.com/robtme/nintendo-go — package docs; `NewLoginRequest`, `ExchangeCallback`, `GetPlayHistory`, `System`, `Playtime` alanlarını incele.
- [N5] https://github.com/samuelthomas2774/nxapi — TypeScript Coral/Moon ve oyun özel API'ler; `docs/lib/` ve `docs/cli.md`. V2 için incele; f-token gibi mekanizmalar zorunlu olursa gerekli yetki yokken dur, attestation taklidi veya üçüncü taraf token servisi kullanma.
- [N6] https://github.com/okou-ai/okou/issues/20608 — Play Activity endpoint aileleri ve alternatif client referansları; issue kanıt seviyesi community report. Tek başına doğrulanmış API contract değil.

### 4.3 Authentication — izinli akış ve sınırlar

Nintendo hesabı resmi Nintendo sayfasında oturum açar. Community Go kütüphanesi bir browser authorization adımı, PKCE code verifier ve session token'dan kısa ömürlü token elde etme akışını tarif ediyor. Session token uzun ömürlü olabilir; özellikle hassas kabul edilir. Ancak bu akış Nintendo'nun bizim uygulamamıza verdiği resmi client yetkisi değildir.

- Cursor, kaynakları okuyup auth sözleşmesini modelleyebilir; gerçek Nintendo app client'ı yerine kendi onaylı client/redirect/scope kullanılmalı. Nintendo böyle bir yetki vermiyorsa canlı auth `not_authorized` ve import fallback.
- Siteye kullanıcıdan Nintendo şifresi, browser cookie, deep link içindeki secret veya uzun ömürlü session token yapıştırmasını isteme. Üretim UI'sı başka uygulamanın redirect'ini ele geçirmemeli.
- Supported flow varsa state, PKCE, one-time transaction, owner/issuer/redirect doğrulama, server-side exchange, account binding, encrypted token vault ve refresh lifecycle ortak auth servisiyle uygulanır.
- Token TTL response'a dayanır; kaynaktaki yaklaşık iki yıl garantili değildir. Revoke/expiry/OAuth 400 semantiğini kontrol et; revoked ise sync'i durdur ve tekrar bağlanmayı öner.
- Account profile id/nickname/avatar verisi play history token'ıyla gerçekten erişilebilir mi ayrı doğrula; yoksa null. Coral auth sadece avatar için zorunlu hale getirilmemeli.

### 4.4 Nintendo API reference map

| Capability | Candidate endpoint | Verification |
|---|---|---|
| Play history | `GET https://app-api.znej.nintendo.com/api/v2.0/users/me/play_histories` | Community sources, N3/N6; exact path/version/token audience validate |
| Alternative play history | `GET https://mypage-api.entry.nintendo.co.jp/api/v1/users/me/play_histories` | Community report only, region/account applicability unknown |
| Account profile | Nintendo Account service; approved scope-dependent | exact authorized endpoint unknown |
| Daily aggregates | ZNEJ history recent section | recent window, not lifetime daily history |
| Coral | NSO app services, N5 | out of MVP, separate authorization |
| Moon | parental controls, N5 | out of scope; do not access children/family data |

Do not blindly failover between endpoints after 403/authorization error. Alternative only if documented, explicitly authorized and configured for the correct region/issuer. ZNEJ and Coral token scopes must not be mixed.

### 4.5 Play history normalization

`nintendo-go` reports account-wide titles, recent daily title data, minute-level duration and separate entries when the same title was played on multiple systems. Read actual Go JSON tags at pinned commit before defining runtime schema. Never assume Go property names match JSON keys.

```ts
// Internal normalized fixture shape, NOT raw upstream JSON.
interface NintendoHistoryNormalized {
  titles: Array<{
    titleId: string; titleName: string; systemKey: string;
    playtimeMinutes: number; firstPlayedDate: string | null;
    lastPlayedDate: string | null; imageUrl: string | null;
  }>;
  recent: Array<{
    sourceDate: string;
    titles: Array<{ titleId: string; systemKey: string | null; playtimeMinutes: number }>;
  }>;
}
```

- Minutes -> seconds = minutes * 60. `precision=minute`; date-only values remain `YYYY-MM-DD` with `precision=day` rather than fabricated midnight UTC timestamp.
- Nintendo activity can lag and starts from linking Nintendo Account to console per official help. Not every older/ offline session will be present. No promise of complete lifetime history.
- Keep titleId and systemKey distinct. PlatformFamily `switch`, `switch2`, `unknown` derived only from documented system enum. No guessing via game title.
- Test same title on both Switch and Switch 2. Aggregate independent device/system entries only after semantics confirmed; if upstream also returns total, avoid duplicate sum. Daily aggregates are not added to lifetime total.
- `recent` array reports only source window. Persist historical observed daily rows using unique date/title/system key. Upstream corrections replace the same row instead of incrementing it. Missing day is unknown, not 0. Don't invent timezone; preserve source calendar date.
- Owned library and purchase history are different from play history. Show Nintendo `Played games`, not `Owned games`. Cartridge/shared games, demos and deleted games may appear. No claim of purchase from activity alone.
- Empty history may be valid (fresh account, no linked console); clearly distinguish 200/valid empty and schema mismatch/auth error.
- A decrease in total may mean upstream correction or coverage change; store audit and flag anomaly, don't silently sum previous totals or force monotonic values.

### 4.6 Nintendo milestones (optional, separate from native)

Design npmrungame-native milestones to fill the cross-platform UX gap without misrepresenting Nintendo:

| Rule ID | Example | Requirement |
|---|---|---|
| nintendo.explorer.v1 | Nintendo Explorer | 10 distinct confirmed played Nintendo titles |
| nintendo.veteran.v1 | Nintendo Veteran | 500h confirmed Nintendo playtime |
| nintendo.dedicated.v1 | Dedicated Gamer | 100h confirmed for one title |
| crossplatform.explorer.v1 | Cross-platform Explorer | confirmed activity on all four platforms |

Version rules and thresholds; user opt-in public visibility. `origin=app`, label `npmrungame milestone`, exclude from Nintendo native achievements, Epic XP or PSN trophy totals. Unknown/incomplete data never triggers speculative unlock. User imports labelled self-reported; decide independently whether imported activity qualifies for public rankings (default no).

## 5. Data import fallback (implement even if live integration blocked)

Provide a local user-initiated JSON/CSV import using existing upload validation. No scraping restricted pages or extracting secrets. Support a documented format and a sample downloadable fixture. Users can enter values manually based on their official app history or supply legitimately obtained exports. Do not claim Nintendo or Epic provides this exact export format.

```csv
platform,external_game_id,title,system,playtime_seconds,last_played_date
nintendo,demo-n1,Example Nintendo Game,switch2,3600,2026-12-01
epic,demo-e1,Example Epic Game,,7200,
```

Validate file size, encoding, row count, enum, max safe duration, dates, identity ownership, duplicate rows, CSV formula injection on re-export. Preview before commit. Explicit source `manual_import`, import batch hash and owner scoping. User can undo an import without touching other platform data. No tokens or credentials accepted by import. Keep imported/official values separate unless user confirms conflict resolution.

## 6. Sync orchestration, error recovery and load control

Use existing job infra. If none, build minimal in-process/manual sync for dev; don't introduce distributed infrastructure without repo need. Production multi-instance needs durable jobs and locking.

1. `connect` -> validate capability -> enqueue initial sync (only approved enabled modes).
2. Profile, library, playtime, catalog, achievements definitions, player progress as separate stages with status. Epic achievement work batched by eligible sandbox; cache schema. Nintendo account-wide history one read where source supports.
3. Acquire per-connection lease with fencing/generation; deduplicate duplicate requests. Check active connection/consent/generation at start and before writes. Cancellation/disconnect invalidates in-flight jobs. Atomic staged upserts; snapshot `complete` only after full success.
4. Schedule conservatively as local policy, not platform-approved limit: Nintendo default 24h; Epic library/playtime/progress 12–24h; schema/catalog cache 24h–7d. Manual refresh cooldown e.g. 30 min. Start upstream concurrency 1 per provider/connection; global caps and daily budget with measured tuning. Provider terms/limits override these defaults. No near-real-time polling.
5. 429 respect `Retry-After`, bounded exponential backoff + jitter for retryable network/5xx. 401 allow at most one authorized refresh then retry safe read. 403/CAPTCHA/attestation failure -> halt and mark blocked. No proxy rotation, fingerprint spoofing or security bypass. HTTP 200 GraphQL errors are real errors. Validate content type/response size; fail closed on HTML challenge.
6. Cache successful last known data and display stale timestamp; don't erase on failed sync. No user-facing provider error dump.
7. Disconnect cancels jobs, invalidates generation, revokes own grant when supported, deletes token, optionally deletes synced user data per clear UI choice and documented retention. Account deletion cascades all personal data subject to policy. No attempt to delete data from original platform.

```text
Connection states:
DISCONNECTED -> CONNECTING -> CONNECTED -> SYNCING -> CONNECTED
                                    |          |
                                    |          -> DEGRADED / STALE
                                    -> REAUTH_REQUIRED / BLOCKED
Any state -> DISCONNECTING -> DISCONNECTED
```

| Error code | Behavior |
|---|---|
| AUTH_EXPIRED / AUTH_REVOKED | Reauth needed; pause jobs |
| PERMISSION_DENIED / CAPTCHA / ATTESTATION_REQUIRED | Stop; no bypass; blocked status |
| RATE_LIMITED | Retry-After; bounded queue delay |
| UPSTREAM_UNAVAILABLE / TIMEOUT | Backoff; retain previous data |
| SCHEMA_CHANGED / INVALID_PAYLOAD | Quarantine sanitized diagnostic; disable affected capability |
| PRIVATE_DATA / NOT_SUPPORTED | Distinguish from 0/empty; no repeated probing |
| PARTIAL_SYNC | Keep valid records + previous data; no destructive reconciliation |

## 7. Security, privacy, legal and operational gates

- Threat model: credential exfiltration, account takeover, CSRF/OAuth mix-up, cross-tenant IDOR, SSRF via artwork, log leakage, stale job write after disconnect, malicious imports, compromised third-party dependency, rate limit and upstream account enforcement.
- Backend-only tokens, encrypted at rest (envelope encryption/KMS or existing secret manager), per-record nonce/authenticated encryption, key rotation, least privilege, encrypted backups. Never localStorage, plaintext DB, session cookie payload, frontend bundle or logs.
- Authorization transaction with random state, short TTL, one-time completion, secure HttpOnly SameSite cookies where appropriate, PKCE per provider support, strict redirect allowlist, CSRF protection and session ownership checks. Don't trust client-supplied upstream account IDs.
- HTTP transport: TLS verification on, no redirects to unexpected hosts, endpoint/host allowlist, no generic upstream proxy route, query allowlist (read only), timeout/max response, safe retry. For remote artwork use allowlisted HTTPS CDN/validated proxy and block private IP/rebinding/oversize; respect image licenses.
- Logging redaction case-insensitive for auth headers, tokens, cookies, redirect codes, user PII; never dump entire upstream payload. Metrics aggregate or pseudonymize. Keep raw fixtures synthetic/sanitized.
- Consent separate for each platform: purpose, imported categories, sync frequency, unofficial status if applicable, risks, disconnect/delete, public profile opt-in, visibility default private. Do not imply provider partnership. Use platform names/logos per applicable branding rules.
- GDPR/KVKK where applicable: legal basis, retention, deletion/access/export, processor/subprocessor and cross-border assessment; no unnecessary DOB/email/family/friends data. Consent to data processing does not waive platform terms. Seek appropriate review for public/commercial release.
- Review Epic Store EULA [L1] and applicable Nintendo Account User Agreement at https://accounts.nintendo.com/ plus region/product terms [L2]. US console agreement is not automatically the Turkish/European account agreement. Open source licenses do not grant access to upstream services. Record written platform authorization or legally reviewed permitted route before enabling live adapters beyond local authorized research. If blocked: import mode, not evasion.
- No ban-free guarantee. Separate test account reduces exposure of main purchases but does not grant permission or eliminate ban risk. No fake accounts for bypass, no security circumvention.
- Dependency license review, SBOM/lockfile, audit; copy code only within license obligations. Do not reproduce app keys from source. Keep unofficial research behind feature flags.

### 7.1 Environment configuration (adapt names)

```dotenv
FEATURE_EPIC_PROVIDER=false
FEATURE_NINTENDO_PROVIDER=false
FEATURE_EPIC_LIVE_SYNC=false
FEATURE_NINTENDO_LIVE_SYNC=false
FEATURE_PLATFORM_IMPORT=true
# Approved client credentials injected by secret manager, never committed
EPIC_CLIENT_ID=
EPIC_CLIENT_SECRET=
NINTENDO_CLIENT_ID=
# Only if approved application credentials are issued
NINTENDO_CLIENT_SECRET=
PROVIDER_SYNC_MIN_INTERVAL_SECONDS=1800
PROVIDER_HTTP_TIMEOUT_MS=15000
```

Flags default off for live; validate credentials only when approved live feature explicitly enabled. Separate dev/staging/prod credentials. No secret example values. Add kill switch that stops new jobs and prevents queued jobs from upstream access. Add role-gated admin controls if existing admin architecture supports.

## 8. Backend API and UX integration

Adapt to existing REST or GraphQL contract; do not expose upstream URLs or tokens to browser. Example logical REST endpoints:

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/platforms/capabilities` | UI feature availability |
| POST | `/api/platforms/:platform/connect` | start approved auth transaction / import choice |
| GET/POST | `/api/platforms/:platform/callback` | provider-documented callback only |
| GET | `/api/platforms/connections` | current user status, last sync, capabilities |
| POST | `/api/platforms/:connectionId/sync` | authenticated, rate-limited enqueue; 202 job ID |
| GET | `/api/platforms/:connectionId/sync-status` | stage/status/counters, no secrets |
| DELETE | `/api/platforms/:connectionId` | disconnect with explicit data retention choice |
| POST | `/api/platforms/import/preview` | sanitized parsed preview |
| POST | `/api/platforms/import/commit` | owner-bound preview confirmation |
| GET | `/api/me/games?platform=epic` | normalized paginated games |
| GET | `/api/me/games/:id/achievements` | definitions + progress with support status |

Existing API versioning and clients remain compatible. If GraphQL use equivalent mutations/queries with resolver auth. WebSocket not required for upstream sync; use existing event mechanism or bounded polling only for own backend job status, not upstream. All routes tenant scoped and authenticated; callback state ties initiating user. Public profile endpoints return only consented, normalized fields.

### UI checklist

- Settings -> Connected accounts: Steam/PlayStation unchanged, Epic and Nintendo cards with clear connection availability, supported categories, import option, status, sync timestamp, disconnect. Disabled live feature must say unavailable/coming soon, not simulate connection.
- Epic dashboard: library count, known playtime, supported achievement games, unlocked/total known, Epic XP, rarity/tier if sourced; platform filters and per-game detail. Unknown count excluded or clearly indicated. No assumption all games have achievements.
- Nintendo dashboard: played title count, total known hours, Switch vs Switch 2 console split if source confirmed, recent daily activity and first/last played where available. Achievement tab shows `Nintendo does not provide system-wide achievements`; app milestones labelled separately.
- Global dashboard: platform attribution chips, unique canonical games vs platform entries, total recorded time with coverage, native achievements by source, app milestones separately. Do not sum XP across incompatible systems.
- First sync progress, partial state, stale badge, reconnect, private data, provider blocked, rate limited and retry UI states. Loading skeleton + empty state. Localize via existing i18n (TR/EN), accessible colors/labels and date/time format.
- Do not call unofficial adapters from UI, send credentials in URLs or analytics, or expose source account IDs unnecessarily.

## 9. Test strategy and release acceptance

Use repo's existing test runner (Jest/Vitest/etc.), HTTP mocks and DB test fixtures. Unit tests never require live credentials. Fixture payloads invented or carefully sanitized; no production account IDs, URLs with secrets or raw user data. Validate using existing runtime validator (e.g. Zod) and typed mappers.

| Test ID | Scenario | Expected |
|---|---|---|
| CORE-01 | Existing Steam & PSN contract | No behavioral regression; existing test suite green |
| CORE-02 | Unknown / unsupported / known zero | Distinct API response and UI state |
| CORE-03 | Same canonical title on multiple platforms | Distinct source records; no duplicate canonical game count |
| EPIC-01 | 5400 sec playtime | 1.5 h, not 90 h or 5.4 sec |
| EPIC-02 | Multi-page library, repeated cursor, second-page error | Bounded pagination; partial does not delete old records |
| EPIC-03 | DLC + edition + base game + engine entry | Correct ownership/eligible game handling; unresolved preserved |
| EPIC-04 | Artifact without appName match | Unmapped state, no invented game/time |
| EPIC-05 | Schema 3 achievements + 1 known unlocked | 1 unlocked; 2 locked only if authoritative; otherwise unknown |
| EPIC-06 | HTTP 200 GraphQL error; null schema; partial progress | Correct state; previous known unlocks retained |
| EPIC-07 | Hidden locked achievement | No spoiler metadata exposed |
| EPIC-08 | Missing last-played date | Null, not sync date |
| EPIC-09 | Concurrent refresh and rotated refresh token | One refresh; atomic new credential |
| NINT-01 | 90 minutes | 5400 seconds; precision minute |
| NINT-02 | Same title across two device/system entries | Preserve breakdown; aggregate only non-overlap |
| NINT-03 | Date-only, recent 7 days, missing day | No fake timestamp, no lifetime daily claims, missing != 0 |
| NINT-04 | Empty account vs invalid payload | Valid empty separate from failure |
| NINT-05 | Nintendo achievements unsupported | Not 0/0 and no native trophy count |
| NINT-06 | Duplicate recent day and corrected total | Upsert not additive; anomaly recorded |
| NINT-07 | Revoked session / OAuth 400 | Reauth or correct classified failure; no endless retry |
| AUTH-01 | Expired/replayed state, wrong account, redirect mismatch | Reject; no token retained |
| AUTH-02 | Client A reads account B connection | 403/404; no information leakage |
| AUTH-03 | User logs out or disconnects during sync | Generation mismatch prevents later writes |
| AUTH-04 | Logs/analytics/errors | No secrets or unneeded PII |
| HTTP-01 | 429, 503, timeout, 401, 403, HTML captcha | Retry only allowed cases; halt on denial/challenge |
| HTTP-02 | Malicious URL, redirect, giant payload | Reject and limit resource use |
| SYNC-01 | Same job executed twice | Same record count; no duplicated XP/time |
| SYNC-02 | Provider off / kill switch on mid-queue | No new upstream request |
| SYNC-03 | Failed sync with previous good data | Old data + stale status preserved |
| IMPORT-01 | CSV invalid dates, bad units, formula, duplicates, oversized file | Validation/preview; no partial unintended write |
| IMPORT-02 | Import and live overlap | Separate provenance; no double count |
| PRIV-01 | Private profile / public toggle / deletion | Explicit consent; no unauthorized exposure; cascade verified |

### 9.1 Manual smoke test (only with approved access)

- Prepare separate test account(s) with known game records; do not use valuable main account. A test account with no owned/played games cannot prove playtime and achievements behavior. Avoid making purchases solely for testing.
- Epic: official account identity match, one known owned game, one known played game, one game with unlocked achievements and one unsupported game. Compare library, known playtime and XP with official UI. Document mismatch and units. Disconnect/reconnect verify.
- Nintendo: account linked to a Switch/Switch 2, known play history in official Nintendo Store/Switch app. Compare title, minute total, first/last date and available daily entries. If only one system is available, mark multi-system live test not executed, while fixture test required.
- Record test date, provider/client authorization evidence, region, observed categories (no secrets), source revision, limitations, screenshots sanitized, request budget. A mock-only pass is not live verification.
- If upstream denies or authorization unavailable: stop live test; report blocker and keep live disabled. Do not broaden scope to bypass.

## 10. Implementation phases and completion checklist

### Phase 0 — Repository discovery and evidence

- [ ] Identify existing provider, DB, auth, API, frontend components, test tooling and supported platform enum.
- [ ] Baseline build/lint/test; record existing failures separately.
- [ ] Pin reference commits; verify license, endpoint, exact raw field names, types, units and authorization status. Note source differences. Create evidence matrix and TODO list.
- [ ] Plan migrations and public/commercial approval gate. No upstream traffic at this stage.

### Phase 1 — Shared foundation

- [ ] Extend registry, capability/status/provenance model and platform enum compatibly.
- [ ] Add encrypted credential abstraction or reuse existing secure vault, safe auth state, sync job, locking, redaction, feature flags and kill switch.
- [ ] Add additive migrations, unique constraints, tenant scoping, canonical mappings and fixture-based tests.
- [ ] Implement JSON/CSV import preview/commit/undo; public visibility and source labels.

### Phase 2 — Epic (priority)

- [ ] Implement official authorized account connection if available; otherwise expose import and unavailable live state.
- [ ] Implement library mapper, cursor loop, catalog mapping, playtime unit conversion and unknown handling using fixtures.
- [ ] Implement achievement schema/progress read adapters, runtime validators, join algorithm, XP, hidden handling, cache and tests.
- [ ] Implement UI and aggregate integration. Verify native achievement support per game.
- [ ] If approved upstream access exists, enable in dev only; live smoke test and evidence. If no access, do not substitute another application's credentials.

### Phase 3 — Nintendo

- [ ] Implement approved identity connection if available, or import fallback.
- [ ] Implement ZNEJ adapter contract + fixture mapper (title/system/daily/date/units), verify exact upstream shape from source.
- [ ] Implement device attribution, played library semantics, date precision, incremental daily snapshot, unsupported native achievement state.
- [ ] Integrate UI and aggregate logic. No Coral/Moon dependency for MVP.
- [ ] Approved dev live smoke test if available; otherwise explicitly mark blocked, keep live off.

### Phase 4 — Reliability and beta

- [ ] Complete test matrix, migrations dry-run, rollback, security review and privacy review.
- [ ] Validate full app build, lint, type checks, all existing provider tests, realistic large-library sync performance.
- [ ] Document operations/runbook, safe retry policy, kill switch, credential rotation and provider incident response.
- [ ] Legal/authorization approval for public/commercial release, provider terms, third-party license compliance, user consent UI. Explicit release approval required. No blanket ban-free statement.

### Phase 5 — Optional expansion

- [ ] App milestones with versioned rules, provenance and opt-in leaderboard.
- [ ] Game-specific Nintendo achievements only with verified allowed APIs and separate adapter/capabilities. No save file tampering or access to unauthorized account data.
- [ ] Friends/presence separately assess necessity and permissions; not required for four-platform MVP.
- [ ] Future Xbox/GOG/other adapters should use same contract, not duplicate core.

## 11. Suggested repository layout (only if consistent with existing architecture)

```text
<existing-backend>/
  providers/
    core/                 # existing registry, types, transport
    steam/                # existing, preserve
    playstation/          # existing, preserve
    epic/
      epic.provider.ts
      epic.auth.ts
      epic.client.ts
      epic.queries.ts
      epic.schemas.ts
      epic.mapper.ts
    nintendo/
      nintendo.provider.ts
      nintendo.auth.ts
      nintendo.znej.ts
      nintendo.schemas.ts
      nintendo.mapper.ts
    import/
  sync/                   # existing jobs/orchestration
  tests/fixtures/
    epic/                 # synthetic/sanitized JSON
    nintendo/
<existing-frontend>/
  <existing-connected-accounts-components>/
  <existing-game-and-achievement-components>/
docs/integrations/
  provider-evidence.md
  epic.md
  nintendo.md
  operations.md
```

Do not add empty placeholder files just to match this tree. Use project conventions and actual functional code. Any API methods not implemented must return explicit typed `unsupported`/`not_authorized`, not fabricated payloads.

## 12. Sources (reviewed 2026-12-14)

Live upstream access was not tested by the author of this specification. Endpoint facts are community reports; official docs below establish product features and official scope, not third-party API permissions. Cursor must refresh evidence before implementation. Pin exact commit refs for source use; links to branches can change.

### Epic

- **[E1] Official EOS Auth** — https://dev.epicgames.com/docs/epic-online-services/accounts-and-social/eos-epic-account-services/auth-interface/auth-guide/auth-intro
- **[E2] Official EOS achievements reference** — https://dev.epicgames.com/docs/epic-online-services/player-and-game-data/achievements-interface/achievements-reference
- **[E3] Legendary source** — https://github.com/legendary-gl/legendary ; API implementation: https://github.com/legendary-gl/legendary/blob/master/legendary/api/egs.py
- **[E4] Heroic source** — https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher
- **[E5] Trophy Locker provider evidence** — https://github.com/Adam-Dickinson/Trophy-Locker/blob/main/docs/PROVIDERS.md ; project: https://github.com/Adam-Dickinson/Trophy-Locker
- **[E6] Playnite SuccessStory** — https://github.com/Lacro59/playnite-successstory-plugin (additional reference; exact implementation path/license to be verified)
- Official EGS achievements overview — https://dev.epicgames.com/docs/epic-games-store/services/epic-achievements/overview
- Developer Portal — https://dev.epicgames.com/portal/

### Nintendo

- **[N1] Official Switch 2 Play Time and Usage Activity** — https://en-americas-support.nintendo.com/app/answers/detail/a_id/68301
- **[N2] Official Nintendo Store app FAQ** — https://en-americas-support.nintendo.com/app/answers/detail/a_id/68648
- **[N3] Nintendo Go implementation** — https://github.com/robtme/nintendo-go
- **[N4] Nintendo Go package reference** — https://pkg.go.dev/github.com/robtme/nintendo-go
- **[N5] nxapi source** — https://github.com/samuelthomas2774/nxapi ; library docs https://github.com/samuelthomas2774/nxapi/blob/main/docs/lib/index.md
- **[N6] Play Activity community investigation** — https://github.com/okou-ai/okou/issues/20608
- **[N7] Nintendo's statement on system-wide achievements, reported by VGC** — https://www.videogameschronicle.com/news/switch-2-wont-have-achievements-nintendo-confirms/
- Nintendo Account — https://accounts.nintendo.com/
- Nintendo UK Store App FAQ — https://www.nintendo.com/en-gb/Support/Purchases-Subscriptions/Nintendo-Store-App-Overview-and-FAQ-2954197.html

### Legal / product differentiation

- **[L1] Epic Games Store EULA** — https://legal.epicgames.com/store/eula
- **[L2] Nintendo Switch User Agreement (US example, not necessarily applicable to Turkish accounts)** — https://en-americas-support.nintendo.com/app/answers/detail/a_id/48058
- Applicable Nintendo Account User Agreement: review actual account region agreement via https://accounts.nintendo.com/ ; do not treat console agreement as a substitute.
- GameTome — https://gametome.app/ ; GameTrack — https://gametrack.app/ ; GameSum — https://gamesum.info/ ; Trophy Locker — https://github.com/Adam-Dickinson/Trophy-Locker. Competitor capabilities and exact integration depth require verification; no claim of worldwide exclusivity.

## 13. Cursor final report format

When implementation is complete (or blocked), produce:

```md
### Implemented
- ...
### Modified files / migrations
- ...
### Source evidence and pinned commits
- ...
### Tests executed
- Command, pass/fail counts, known baseline failures
### Capability matrix
- Epic: identity/library/playtime/achievements (mock-tested / live-tested / blocked)
- Nintendo: identity/history/playtime/daily activity (mock-tested / live-tested / blocked)
### Security and release gates
- ...
### Manual setup and remaining blockers
- ...
```

**Never say Epic or Nintendo is live-ready if only fixture tests passed or permissions are missing.** Deliver an incremental, production-quality foundation that can be enabled when approved connectivity is proven. Existing Steam and PlayStation must continue working throughout.
