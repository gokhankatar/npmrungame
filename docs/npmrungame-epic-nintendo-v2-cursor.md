# npmrungame — Epic + Nintendo: live integration recovery plan (V2)

**Cursor Agent implementation contract · 2026-12-14**

This is an amendment to `npmrungame-epic-nintendo-integration.md` (V1), not a replacement for the existing application. Read V1 for the domain model, security and tests. V2 changes the delivery priorities and the definition of completion. The project owner wants actual account-backed data and recurring synchronization, not another CSV upload screen. Do not confuse the absence of a public API with evidence of technical impossibility. Equally, technical feasibility does not establish permission to use a platform's private services.

## 0. Instructions to Cursor — read before touching code

- Read `AGENTS.md`, `.cursor/rules`, `docs/epic-games.md`, `docs/nintendo.md`, `docs/integrations/provider-evidence.md`, and existing Steam/PSN implementation, current working tree and tests. Identify the exact restrictive wording from V1 and repository docs; record the conflict and distinguish a repository design rule from actual upstream authorization or legal limitations. V2 clarifies that researching and developing adapters for undocumented APIs is within scope; it does not authorize bypassing access controls or silently overriding higher-priority security rules. Ask the owner only for a concrete policy/permission decision if it is truly required; meanwhile implement everything that does not depend on that decision.
- The current state according to the owner's report: Epic/Nintendo CSV/JSON import already exists, Firestore collection `user_platform_games/{uid}/{platform}/…`, dashboard pages `/dashboard/platforms/epic` and `/dashboard/platforms/nintendo`, 18 Firestore rule tests and 11 new parser tests. Verify in code; do not assume the report is the entire architecture. Keep the import feature as a fallback; do not replace it or repeat the work.
- Deliver code, not just a research report. Add functioning transport-independent provider adapters, schema validation, source-aware persistence, secure connection lifecycle, synchronization job, integration UI and tests. Live verification is its own milestone, not a prerequisite to writing testable code. A failed live auth test must not invalidate unrelated implementation work.
- Study upstream implementations, preferably at pinned commits. Use existing supported interfaces or legitimate developer credentials where available. Do not treat a published client secret or another application's OAuth identity as a credential we are automatically entitled to reuse. Do not circumvent OAuth consent, CAPTCHA, WAF, attestation, privacy restrictions, entitlement checks, rate limits or a 401/403 denial. Do not collect passwords, 2FA codes, cookies or raw browser sessions. No proxy/token farming, device-ID spoofing or automated credential extraction. Account owner consent is necessary, but not sufficient to establish platform authorization.
- Research community clients as actual engineering references, not as reasons to return `blocked` before implementing anything. If the documented client can be used in an authorized context, validate it locally with the owner's test account. If authorization remains unresolved, implement adapters and automated data transfer from an approved local source, keep direct upstream transport behind an explicit disabled flag, and report the exact blocker. Do not falsely claim a live connection. Manual imports alone are not the requested result.
- Preserve existing Steam/PSN behavior, data, UI, APIs, Firestore rules and uncommitted changes. No destructive Git operation, no production deploy, no commit/push without instruction.

## 1. Evidence — actual implementations to inspect first

Evidence checked from public source/docs on 2026-12-14. These are independently published implementation reports, not our own live API tests. Resolve current default branches and inspect licenses, commit SHAs and relevant code before integrating. If a link redirects, record the new URL. Do not copy code incompatible with project licensing.

| Source | What is demonstrated | What is not demonstrated |
|---|---|---|
| [gaming-stats-api Epic provider](https://github.com/AniketRaj314/gaming-stats-api/blob/main/docs/epic.md) | Backend-only Epic owner connection, claimed PC games (including uninstalled), playtime, encrypted rotating session, scheduled sync and cached API | General multi-tenant permission; its documented initial Epic scope excludes achievements |
| [Trophy Locker provider evidence](https://github.com/Adam-Dickinson/Trophy-Locker/blob/main/docs/PROVIDERS.md#epic-games-p1-verified-2026-09-25-feasible) | Author reports live Epic account test on 2026-09-25: 317 library items, 209 namespaces, 46 achievement-enabled games, 66 unlocks across 2 games; endpoint/data semantics | Permission to reuse its OAuth credentials; our own success today |
| [Legendary](https://github.com/legendary-gl/legendary) · [CLI](https://github.com/legendary-gl/legendary/blob/master/legendary/cli.py) | Real alternative Epic launcher with account auth, game listing and achievement commands | All games have achievements or playtime in every CLI response |
| [Heroic Games Launcher](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher) · [Epic library manager](https://github.com/Heroic-Games-Launcher/HeroicGamesLauncher/blob/main/src/backend/storeManagers/legendary/library.ts) | TypeScript integration with Legendary; reads and manages Epic library | All locally recorded playtime is Epic-reported or synchronized back to Epic |
| [Playnite EpicLibrary](https://github.com/JosefNemec/PlayniteExtensions/blob/master/source/Libraries/EpicLibrary/EpicLibrary.cs) | Desktop Epic library integration; useful companion reference | An officially supported general-purpose Epic Store API |
| [Raycast Switch Game Play History](https://www.raycast.com/kvdo2/switch-game-play-history) · [TypeScript source](https://github.com/raycast/extensions/blob/main/extensions/switch-game-play-history/src/helpers/nintendo.ts) | Published working extension design for history, first/last played and playtime; optional Notion sync | Permission or compatibility of an arbitrary server-side Nintendo client today |
| [Nintendo Go SDK](https://github.com/robtme/nintendo-go) · [Go package](https://pkg.go.dev/github.com/wolveix/nintendo-go) | ZNEJ read model, per-system histories, daily aggregates, ordinary Nintendo Account access token; no Coral f-token dependency for history | General developer API; full purchased library or native achievements |
| [Nintendo Switch Box](https://github.com/sigming/nintendo-switch-box/blob/master/src/nintendo.py) | Independent implementation of ZNEJ history read | All capabilities or current live availability |
| [nxapi](https://github.com/samuelthomas2774/nxapi) | Research reference for Nintendo-specific services | Necessary dependency for basic history; do not start with Coral/attestation |
| [Nintendo official Play Activity guide](https://en-americas-support.nintendo.com/app/answers/detail/a_id/68647/p/1128) | Official app displays history since account linked | API permission for third parties |

**Important correction:** the Go repository link formerly `wolveix/nintendo-go` currently redirects to `robtme/nintendo-go`; verify module path/version and use a pinned revision. Raycast provides a TypeScript reference suited to the existing project, so adding a Go microservice is not automatically required.

Competitive context: [Exophase](https://www.exophase.com/faq/) already lists Epic and Nintendo along with Steam/PSN. [GameTrack](https://gametrack.app/) advertises cross-platform synchronization. Do not claim to be the world's only service; compare actual feature quality and reliability.

### 1.1 Source inspection commands

Run from the repo; clone into a temporary directory outside the application's Git tree. These commands inspect public code, not accounts. If network access is unavailable, note it and inspect cached/public documentation; do not invent code paths.

```bash
REFS=$(mktemp -d)
git clone --depth 1 https://github.com/AniketRaj314/gaming-stats-api.git "$REFS/gaming-stats-api"
git clone --depth 1 https://github.com/Adam-Dickinson/Trophy-Locker.git "$REFS/trophy-locker"
git clone --depth 1 https://github.com/legendary-gl/legendary.git "$REFS/legendary"
git clone --depth 1 https://github.com/robtme/nintendo-go.git "$REFS/nintendo-go"
for repo in "$REFS"/*; do git -C "$repo" rev-parse HEAD; done
rg -n 'playtime/account|library/api/public/items|productAchievementsRecordBySandbox|playerAchievementGameRecordsBySandbox|totalTime' "$REFS/gaming-stats-api" "$REFS/trophy-locker" "$REFS/legendary"
rg -n 'play_histories|totalPlayedMinutes|recentPlayHistories|firstPlayed|lastPlayed|GetPlayHistory' "$REFS/nintendo-go"
```

For Raycast, inspect only the specific extension folder on GitHub or use a sparse checkout; no need to clone the entire large project. Find transport calls, models, error handling, pagination, unit conversion and tests. Do not print any credential material that may be present in source. Record a table with `repo`, `SHA`, `license`, `path/symbol`, `capability`, `evidence level`, `authorization status`, and `remaining test` in `provider-evidence.md`.

## 2. Architecture: direct provider + automated local source, not manual-only

Use the existing repo's patterns (likely Firebase/Firestore based on the owner report; verify exact runtime). No new infrastructure unless necessary. Define a transport boundary so authorization-specific code does not contaminate normalization or UI.

```ts
// Illustrative names; adapt to existing provider contract.
type Platform = 'epic' | 'nintendo';
type SourceKind = 'provider_api' | 'companion_sync' | 'manual_import';
type AccessState = 'unconfigured' | 'permission_required' | 'connected' |
  'reauth_required' | 'temporarily_unavailable' | 'disabled';
type ValueState = 'known' | 'unknown' | 'unsupported' | 'unavailable';
interface Snapshot<T> {
  platform: Platform;
  source: SourceKind;
  observedAt: string;
  complete: boolean;
  records: T[];
}
interface ReadTransport {
  read<T>(operation: string, args: Record<string, unknown>): Promise<T>;
}
interface PlatformAdapter {
  getCapabilities(): Record<string, ValueState>;
  readGames(): Promise<Snapshot<ProviderGame>>;
  readAchievements?(gameId: string): Promise<Snapshot<ProviderAchievement>>;
}
```

`ProviderGame`/`ProviderAchievement` refer to existing models or explicitly define them in the repo; sample is architectural, not paste-ready code. Split `EpicAdapter`, `NintendoAdapter`, fixture transports and authorized HTTP transport. HTTP transport can be implemented and tested against fixtures without contacting real accounts. Production activation requires proper client access and owner approval. A companion can use an already-authorized source on the user's own machine and upload **only normalized gaming records** using npmrungame authentication. The web app never receives the upstream credential in that mode.

Connection lifecycle: `unconfigured -> pending consent -> connected -> syncing -> ready`, with explicit `permission_required`, `reauth_required`, `stale`, `disconnected`. An empty successful snapshot and an error are different. Do not set connected merely because the user linked an identity or uploaded a file.

## 3. Epic implementation: work items and data contract

### 3.1 Identity and access

Official EOS may be used for identity in an appropriately registered app, but Store library and cross-product achievements are a different authorization scope. See [EOS achievements setup](https://dev.epicgames.com/docs/epic-games-store/services/epic-achievements/achievements-setup) and [EOS achievements reference](https://dev.epicgames.com/docs/epic-online-services/player-and-game-data/achievements-interface/achievements-reference). Do not substitute EOS product-specific achievements for the user's whole Epic library. Inspect the community reference's connection/session refresh logic and implement the abstract connection interface with valid credentials for the authorized client. No embedded third-party client secrets or authentication bypasses. For a user-facing OAuth redirect use approved redirect URI, state, PKCE where supported, short-lived single-use transaction, server-side token exchange and verified account binding; if the actual service does not offer these for our client, report the capability as not authorized rather than invent a redirect.

### 3.2 Documented Store read operations (unofficial research evidence)

The following URLs and identifiers are from Trophy Locker and gaming-stats-api documentation. They are not a grant of access; exercise only with appropriate authorization. Implement transport operations and response schema tests now. Verify latest source before wiring live transport.

| Operation | Observed upstream route / query | Normalization |
|---|---|---|
| Library | `GET https://library-service.live.use1a.on.epicgames.com/library/api/public/items` | Follow continuation until complete; preserve namespace/catalog item/artifact mapping; don't equate number of items to games |
| Playtime | `GET https://library-service.live.use1a.on.epicgames.com/library/api/public/playtime/account/{accountId}/all` | Records include `artifactId`, `totalTime` (seconds); account match; unknown if absent; no reliable last-played timestamp from this response |
| Catalog | `GET https://catalog-public-service-prod06.ol.epicgames.com/catalog/api/shared/namespace/{namespace}/bulk/items` | Use verified catalog mapping, localized title and art; classify base game/DLC/edition; handle missing metadata |
| Achievement definitions | `POST https://launcher.store.epicgames.com/graphql` — `Achievement.productAchievementsRecordBySandbox` | Achievement identifier, XP, tier, locked/unlocked text/icon, hidden flag, rarity if returned |
| Player unlocks | Same GraphQL host — `PlayerAchievement.playerAchievementGameRecordsBySandbox` | Join by sandbox + achievement identifier, unlock state/date, XP if provided; distinguish no record from a failed query |

Never call mutation endpoints, unlock trophies, modify playtime or game entitlements. GraphQL operation names and endpoint are evidence; inspect upstream query definitions and response fixtures for exact variables/shape, not guesses. No introspection brute force or private scope escalation. Public metadata may be available independently of player-specific data; classify each operation separately. Stop on authorization failure or security challenge. Do not mislabel Epic account profile stats as native achievements if obtained from a different source.

### 3.3 Mapping and sync

- Raw ownership identity and artifact playtime ID are different. Build explicit join map, handle multiple artifacts per base game and missing catalog. Avoid counting DLC or multiple editions as multiple games unless intentional. Unknown mapping => do not merge by title alone.
- Store integer `playtimeSeconds` internally. E.g. raw `3600` => 1 h. Zero only when upstream explicitly provides zero or a documented complete response guarantees it; otherwise null/unknown. Never add lifetime totals across repeated snapshots.
- Cache achievement definitions per sandbox/locale independently of player unlocks. Combine successful schema and player result; locked is inferred only for a complete, supported schema and complete unlock list. Hidden descriptions stay hidden. Keep unsupported and unavailable separate. Do not assume all games offer EGS achievements, or that all EOS achievements are EGS achievements.
- Use last-known-good snapshot on transient errors, mark stale, do not overwrite with empty data. Prefer conservative initial sync interval (12–24 h chosen as an engineering default, not a documented rate limit), manual sync cooldown and per-account concurrency of 1. Backoff on 429/5xx with bounded jitter and retry budget; never retry 401/403 repeatedly. Stop on challenge HTML even if HTTP status is 200/500. Validate content type, GraphQL errors, and response limits.

### 3.4 Epic acceptance milestones

E1: existing fixture or sanitized sample proves a complete paginated library, catalog and seconds mapping.
E2: achievement definitions and unlocks are joined and have correct XP, date, locked/hidden and unsupported states.
E3: authorized local test account or approved source yields real library and playtime. Compare with official launcher for 3 games (including an uninstalled title where possible), document differences.
E4: at least one supported game with known unlocks matches user-visible Epic achievement state.
E5: repeat sync updates existing records, survives restart and disconnect, and never exposes credentials. If direct access is blocked, achieve E3/E4 through a legitimate companion if available and label accordingly. Do not mark E3/E4 complete on mock data.

## 4. Nintendo implementation: start with ZNEJ, not Coral

The Go SDK and Raycast evidence identify a read-only history backend independent of Coral's f-token path. There is no reason to make friend/presence integration a blocker for simple history. Do not add attestation services, certificate bypasses or modify Switch/Switch 2 software.

### 4.1 Operations and fields

Community-documented history operation: `GET https://app-api.znej.nintendo.com/api/v2.0/users/me/play_histories`.

Treat the following as schema expectations to validate against pinned SDK/docs and approved data:

- `playHistories`: lifetime records; `titleId`, `titleName`, `platform`, `imageUrl`, `totalPlayedMinutes`, first/last played date fields (verify exact spelling from code).
- `recentPlayHistories`: limited daily data, `playedDate`, `dailyPlayHistories`; not a complete lifetime daily timeline.
- Source reports whole minutes and distinct entries by system. Keep Switch / Switch 2 distinct using validated platform mapping, preserve unknown platform values instead of silently guessing. `65` minutes => `3900` seconds => 1 h 5 min.
- Do not expose hidden/private titles. Read only records that the account's approved access intentionally returns for this use. Preserve bare date values as date-only (avoid timezone day shifts). Nintendo played games are not necessarily owned or purchased.
- No system-wide achievement API. Capability `nativeAchievements: unsupported`; no empty medal count or fake trophy data. Game-specific APIs and custom milestones are future distinct features.

Authentication: research SDK public interfaces and official account authorization options for our use. ZNEJ access in these references does not require Coral f-token generation, but this does not imply an arbitrary OAuth client is granted that scope. Keep session lifecycle separate from history parsing. Use an approved user sign-in flow, handle revocation, store only required credentials in encrypted server-only storage (or local keychain if companion). Do not ask the user to paste tokens into Cursor or store long-lived credentials in browser storage. If platform permission for direct integration is unresolved, complete the fixture adapter and approved companion path, not a fake successful login.

### 4.2 Nintendo acceptance milestones

N1: fixture maps history, daily entries, date-only semantics and unknown system; tests include a title played on both consoles.
N2: UI shows lifetime hours, recent available daily activity and first/last played dates with correct source. Daily aggregates are not added to lifetime totals.
N3: authorized account or approved source returns real history; compare three titles and console labels against official Nintendo Store Play Activity. Missing titles or delayed updates are reported rather than filled in.
N4: repeat sync produces no duplicates, respects privacy, and reconnect/disconnect works. Native achievements remain unavailable by design.

## 5. Automated companion — fallback that is actually automatic

Implement this if direct cloud access is not available; it is a product feature, not a manual CSV screen. It does not remove the upstream tool's own terms or account risk. Verify upstream license and permitted export/automation. Use only documented local data or a supported interface with explicit user consent. Do not automatically launch private login flows or read another app's secret/token files.

Epic: investigate Playnite's SDK/library export capabilities and Legendary's documented CLI output as local sources. A reference project may expose JSON or cached records; verify actual commands and formats in the pinned version (`legendary --help`, `legendary list-games --help`, `legendary achievements --help` are discovery commands). Do not assume playtime appears in `list-games --json`; if the selected authorized source lacks it, mark missing or use a verified separate export. For Playnite, distinguish locally tracked playtime from Epic-reported playtime. An installed launcher manifest alone is not evidence of full account ownership.

Nintendo: investigate Raycast's documented Notion export / locally exposed history and the Nintendo Go SDK output for an authorized local integration. If no approved machine-readable export is available, explicitly mark that upstream source as unavailable. Do not advertise a local Nintendo client that has never successfully produced a real snapshot.

Implementation choices: a small Node/TypeScript companion or an existing desktop extension, reusing the project's current runtime wherever possible. Start with a CLI, not a new Electron app. User pairs device using a short-lived one-time npmrungame code; server issues a revocable least-privilege credential scoped to that account/platform and `sync:write`. Store it in OS keychain when available. A scheduled local job reads approved source and pushes sanitized normalized snapshots over TLS. The user can initiate sync from companion; web UI displays source, last successful sync and companion last seen. No upstream passwords/tokens are uploaded. The desktop may need to be online; explicitly show this limitation. Cloud background sync is a distinct feature.

Suggested app endpoints (adapt to existing routing, do not create duplicates): `POST /api/companion/pair`, `POST /api/companion/snapshots`, `GET /api/platforms/:platform/status`, `DELETE /api/companion/devices/:id`. Every write checks authenticated owner and scope; validate size, schema, source and idempotency key, use server timestamp, per-device rate limits. Device self-reported data is not equivalent to server-verified native data and cannot qualify for verified leaderboards by default. Revoke device on disconnect; account deletion removes device and snapshots. No local credential harvesting. Do not send arbitrary commands from server to companion.

## 6. Firestore, backend and UI implementation checklist

- Inspect current collection path and security rules. Keep existing manual records intact. Store source-aware identities to prevent manual overwriting verified/companion data; define deterministic unique key (owner/platform/external game ID/system/source as appropriate). Use existing schema migration strategy. Do not trust a client-supplied UID, source verification state, or role. Only backend can mark a record server-verified. Preserve private-by-default settings; opt-in public aggregate separate from raw account data.
- Credential storage isolated from user-readable documents. Use existing secret manager/KMS or authenticated encryption with server-only key and version; never store encryption key beside ciphertext. No raw credential, authorization code, email, callback, or provider payload in logs/analytics. Redact errors. Handle token rotation atomically, concurrent sync lock and reconnect generation. Delete local and server sessions on disconnect; use approved upstream revocation where available.
- Implement real normalized sync route/job, single writer per account, pagination staging, atomic publication or equivalent completed snapshot semantics. If using Firestore batched writes, respect runtime limits; avoid exposing partially written snapshot. Unlinked accounts cannot schedule jobs; stale status visible. Add feature flags for Epic/Nintendo direct and companion separately; direct disabled by default pending authorization, companion also opt-in. No hidden production rollout.
- UI: separate `Connect account (experimental)` only when valid authorized transport is configured, `Pair companion` when that source is available, `Import CSV/JSON` fallback. Status with last sync, disconnect, retry, privacy and source badges. Disabled direct connect must explain concrete missing permission, not promise a working OAuth login. `Sync now` calls real job and reports results; no success toast for a mock/empty error. A user should see hours and native achievement records from real data if available, not a CSV re-upload instruction.
- Preserve import rollback limitation in UI or fix independently if in scope; source-aware merge must not worsen it. Do not deploy updated Firestore rules automatically. Document exact rules, indexes, env names (no secrets), scheduler setup and deployment steps.

## 7. Testing and completion gates

Use existing test runner and emulator. Add fixtures generated from the documented schema (explicitly synthetic) or sanitized approved account samples. No real credentials in CI. Do not substitute existing import parser tests for provider tests.

| Test | Expected |
|---|---|
| Epic paginated library + duplicate artifacts | complete only after last page, stable identities |
| Epic 3600 seconds vs Nintendo 60 minutes | both normalize to 3600 seconds |
| Missing vs zero playtime | distinct values and UI |
| Epic missing catalog or ambiguous join | no title-only merge or invented time |
| Epic schema without achievements | unsupported only when confirmed; 403 is not unsupported |
| Epic unlock join and hidden schema | correct XP/date/visibility, no fake unlock |
| Epic GraphQL partial errors / HTML challenge | no publication of false complete snapshot |
| Nintendo Switch vs Switch 2 same title | separate records and correct totals |
| Nintendo limited daily history | no fabricated dates, no double count |
| Retry, timeout, 429, 5xx, 401, 403 | bounded backoff, auth errors stop and require action |
| Concurrent jobs and disconnect during sync | no duplicates, stale generation cannot publish |
| Cross-user Firestore/companion writes | denied |
| Companion replay, expired pair, revoked device | denied or idempotent, scoped properly |
| Manual record vs verified source | no privilege escalation or unintentional overwrites |
| Account deletion | data, jobs, credentials and devices removed |
| Steam/PSN regression | all existing features and tests still pass |

Live smoke tests are separate from CI, require valid authorized access and the owner's test account. Never use a high-value account as the default test subject. Report sanitized counts, three comparison examples per platform, source, time checked and exact remaining issue. Do not claim ban risk is zero. No live test performed here by ChatGPT.

## 8. Ordered implementation plan — execute in one agent session as far as possible

1. Audit repo and evidence; create a small task checklist with real files and resolved SHAs. Reclassify `blocked` into `technically documented`, `authorization unresolved`, `implemented/tested`, `live verified` as applicable. Do not remove real limitations.
2. Implement common source-aware adapter contract, schema validators, fixture transport, data model extensions and safe persistence. Make tests pass.
3. Implement Epic library and playtime adapter first, then achievements. Implement Nintendo ZNEJ history adapter separately. Add HTTP transport behind authorization/feature gate; no secret hardcoding. Add unit + integration tests using sanitized fixtures.
4. Implement connection lifecycle, secure secret boundary, sync scheduling and UI. If authorized direct credentials are available, run test account smoke; if not, keep direct transport inactive and give precise actionable request to owner for approval/access. Do not wait to implement unrelated components.
5. Implement automated companion path using an approved source if direct access is blocked. Test pairing and ingest end-to-end, and verify source availability. If live data cannot be acquired even here, clearly say only infrastructure is ready. Keep manual import unchanged.
6. Run build, lint, typecheck, provider tests, Firestore emulator rules and Steam/PSN regression. Record command outputs. Do not claim tests passed unless actually run.
7. Return concrete handoff: diff, feature-by-feature table, real source test evidence, flags/config, security risks, exact user steps and remaining blockers. Do not commit/push or deploy.

### Completion report template

| Feature | Code implemented? | Fixture tests? | Live account verified? | Access/permission | User action |
|---|---|---|---|---|---|
| Epic identity | | | | | |
| Epic library | | | | | |
| Epic playtime | | | | | |
| Epic achievements | | | | | |
| Nintendo history | | | | | |
| Nintendo playtime + console | | | | | |
| Automated companion | | | | | |
| Cloud automatic sync | | | | | |

A generic answer saying only “official API does not exist, CSV import implemented” fails the V2 deliverable. A specific authorization limitation can legitimately prevent real access, but the surrounding adapter, tests and product work must still proceed. Do not misrepresent fixture data, companion data, or unresolved platform permission as a verified live direct integration.

## 9. Risk and authorization references

- [Epic Games Store EULA](https://legal.epicgames.com/store/eula) includes restrictions on reverse engineering and unauthorized use. Check current region-specific terms and obtain appropriate authorization before offering a public integration.
- [Nintendo Terms of Use](https://www.nintendo.com/us/terms-of-use/) and [Nintendo Switch 2 user agreement](https://en-americas-support.nintendo.com/app/answers/detail/a_id/68586/~/nintendo-switch%26nbsp%3B2%3A-user-agreement) include restrictions; Nintendo Account terms applicable to account region should also be reviewed. Read-only access, open-source code and opt-in do not automatically guarantee authorization or account safety.
- Existing implementations establish strong evidence of engineering feasibility, not an official partnership or immunity to suspension. An approved client or an authorized data source may be necessary. Public beta/production must not begin until access rights, security, data handling and rate policies are settled.
- Prioritize account security over a successful demo. Use documented legitimate interfaces, no attempts to defeat service protections. No credentials in the Cursor prompt or repo.
