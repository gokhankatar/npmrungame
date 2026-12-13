# TODO

## Optimizasyon / mimari düzen (bir ara yapılacak)

### `app/utils` ve `app/composables` kök dizinleri çok kalabalık

Şu an: `app/utils` kökünde 42, `app/composables` kökünde 29 dosya var. Konuya göre alt klasörlere ayrılacak.

Önerilen yapı (taslak, taşırken gözden geçir):

**`app/utils/`**
- `site/` - `siteSchema`, `siteSeo`, `appVersion`, `releaseNotes`, `productRoadmap`, `Navbar_List`, `Footer_Links`, `Feature_Card`, `featureAnnouncements`
- `i18n/` - `i18nMessages`, `notifTime`
- `games/` - `channelOwnerGames`, `upcomingGames`, `gameYear`, `Game_Categories_List`, `Game_Genres`, `exportGames`, `openGameDetail`, `portraitCoverFit`, `steamCover`, `steamMatch`, `gameBuddy`
- `player/` - `playerCardScore`, `playerCardTitle`, `psnYearScore`, `rankScore`, `lastAchievement`, `monthlyGoal`, `yearlyGoal`, `platformYearTouch`
- `social/` - `friendSocial`, `discoverFeed`, `discoverPrivacy`, `xboxPublicShowcase`
- `panel/` - `panelNav`, `panelActivity`, `UserDashboard`, `Admin`, `managerOps`, `userRoles`
- `auth/` - `steamOpenId`, `isAbortError` (veya `core/`)

**`app/composables/`**
- `auth/` - `useFirebaseAuth`, `usePsnAuth`, `useXboxAuth`, `useAuthReady`, `useAdminRememberMe`, `useUserProfile`
- `platforms/` - `useSteamHub`, `useSteamInsights`, `useRadarPrices`
- `social/` - `useDiscoverSocial`, `useDiscoverModeration`, `useFriendInbox`, `useGameBuddy`, `useTop10`
- `panel/` - `usePanelBulkEdit`, `usePanelListPagination`, `usePanelStreak`, `useQuickAccess`, `useDashboardSpotlight`, `useSuggestionDismissals`, `useOwnerPlayerStats`
- `site/` - `useSiteSeo`, `useFeatureAnnouncements`, `useSiteFeatureAnnouncements`, `useProductRoadmap`, `useLiveReleaseCountdown`
- `ui/` - `useAppLocale`, `useAppTheme`, `useCountUp`
- Mevcut `admin/`, `core/`, `data/` klasörleri kalır.

### Taşırken dikkat

- Nuxt auto-import sadece `composables/` ve `utils/` **kök** dizinindeki dosyaları tarar. Alt klasördekiler için ya `nuxt.config.ts` içinde `imports.dirs` (ör. `composables/**`, `utils/**`) eklenmeli ya da import'lar açıkça yazılmalı. Mevcut `composables/admin|core|data` klasörlerinin nasıl import edildiği kontrol edilmeli.
- Dosya adı = auto-import adı kalmalı; çakışma olmasın.
- Taşıma sonrası: tüm `~/utils/...` ve `~/composables/...` import yolları güncellenmeli, `npm run build` + ReadLints ile doğrulanmalı.
- `scripts/add-release-note.mjs` `releaseNotes.ts` yolunu kullanıyor; taşınırsa script de güncellenmeli.
- Tek seferde değil, klasör klasör taşı ve her adımda build al.

## Güvenlik

- [ ] `registered_users` içindeki PSN/Xbox/YouTube token'larını `registered_users/{uid}/private/...` alt koleksiyonuna taşı, sonra `firestore.rules` içinde `registered_users` okumasını `signedIn()` yap (landing'deki misafir okumasını `site_settings` veya public bir özet dokümanına çevir).
