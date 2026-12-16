# Yapılacaklar (kısa indeks)

- [ ] **Listeleri otomatikleştirme** (Oynadıklarım / Bitirdiklerim / Bu yıl) — plan: [`auto-lists-plan.md`](./auto-lists-plan.md)
- [ ] **Cache / kuyruk / Redis / Docker** — her girişte canlı API; kalıcı cache yok. Plan: [`infra-cache-queue.md`](./infra-cache-queue.md)

## En son kazanılan başarım

Özet + arkadaş/oyuncu profilinde: **hangi platformda olursa olsun en son açılan başarım/kupa**.

- [x] Steam/PSN/Xbox: son oynanan oyunlardan tara → en yeni unlock
- [x] Özet’te kart (`PanelLastAchievement`)
- [x] Firestore `lastAchievement` → `/oyuncu/[uid]`
- [ ] Privacy: Keşfet gizliliği / platform görünürlüğü ile uyumlu
- [ ] Keşfet feed’ine “X yeni başarım kazandı” satırı (opsiyonel)

## Epic / Ubisoft / Nintendo (araştırma notu — 2026-03)

Steam / PSN / Xbox gibi “hesabı bağla → kütüphane + başarımlar + değer kartı” **resmi API ile mümkün değil**. Üçü de farklı kısıt:

| Platform | Resmi library / achievement API? | Ne yapılabilir? |
|----------|----------------------------------|-----------------|
| **Epic** | Yok (EOS: library endpoint yok) | En fazla Epic Account OAuth = profil/kimlik rozeti; kütüphane yok |
| **Ubisoft** | Yok; reverse-engineer / launcher cache | Kırılgan + ToS/ban riski — **üretim “bağla” özelliği yapma** |
| **Nintendo** | Yok; [nxapi](https://github.com/samuelthomas2774/nxapi) = NSO presence / parental | Presence + [nlib](https://api.nlib.cc/nx/) metadata; tam kütüphane/fiyat/başarım yok |

### Önerilen ürün modeli

1. **Otomatik hub (mevcut):** Steam / PSN / Xbox — derinleştir, polish.
2. **Manuel / hibrit shelf (yeni):** Epic / Ubisoft / Switch
   - Kullanıcı oyun ekler (“bu platformda oynuyorum / bitirdim”)
   - Kapak: IGDB + Nintendo için nlib Title ID metadata
   - İsteğe bağlı “hesap bağlı” = sadece kimlik (Epic OAuth); kütüphane vaadi yok, UI’da net yaz
3. **Deneysel (sonra):** Nintendo Switch presence POC (nxapi) → Keşfet’te “Switch’te canlı”
4. **Yapma:** Ubisoft/Epic reverse-engineer ile production “library sync”

### Karar (bağlama)

- **Ubisoft “hesap bağla → kütüphane/başarım sync”:** yapılmayacak (resmi API yok; reverse-engineer = ban/ToS).
- **Nintendo “hesap bağla → tam kütüphane/başarım”:** yapılmayacak (resmi API yok).
- **Yapılacak yol:** Epic / Ubisoft / Nintendo için **manuel shelf** + Nintendo’da nlib metadata; ileride isteğe bağlı Switch presence (nxapi).

### Todo maddeleri

- [ ] **MVP:** `/dashboard/platforms/{nintendo,ubisoft,epic}` — “Yakında” yerine manuel koleksiyon shelf (oyun ekle / bitirdim / oynuyorum)
- [ ] Nintendo: `api.nlib.cc/nx` proxy (`/api/nintendo/...`) — Title ID / isim → kapak + metadata
- [ ] Nav + hesap sayfasına Nintendo / Ubisoft platform kartları (Steam/PSN gibi değil; “manuel takip” etiketi)
- [ ] (Opsiyonel) Epic Account Services — sadece profil bağlama + “kütüphane API yok” uyarısı
- [ ] (Opsiyonel / deneysel) nxapi ile Switch presence POC — Keşfet canlı
- [x] Ubisoft/Epic reverse-engineer sync **won’t do** — bu dosyada sabitlendi

## Uygulama hedefleri (PWA → native)

Sıra: önce web’i telefonda “uygulama gibi” kullanılabilir yap, sonra native.

### 1) PWA (önce)

- [x] Manifest (isim, ikonlar, theme-color, `display: standalone`) — `@vite-pwa/nuxt`
- [x] Service worker — asset + font/image runtime cache (`navigateFallback: null` SSR uyumlu)
- [x] “Ana ekrana ekle” — `PwaShellBars` install prompt (Android Chrome); iOS: Paylaş → Ana Ekrana Ekle
- [x] Viewport `viewport-fit=cover` + apple-touch meta / ikonlar (`/public/pwa/*`)
- [x] `/offline` sayfası + güncelleme / çevrimdışı-hazır barları
- [ ] Push bildirimleri (opsiyonel, sonra — arkadaş isteği / canlı)
- [ ] iOS install rehberi (küçük UI ipucu) — sonra polish

### 2) Native (ileride)

- [ ] **Mobil uygulama** (iOS + Android) — muhtemel yol: Capacitor / Tauri Mobile veya Expo wrapper; aynı Nuxt API’ye bağlanır
- [ ] **Masaüstü uygulama** (Windows / macOS / Linux) — Electron veya Tauri; panel + bildirim + sistem tray
- [ ] Ortak auth / deep link (Steam/PSN/Xbox OAuth callback native’de)
- [ ] Store yayın (App Store / Play / isteğe bağlı Microsoft Store) — ayrı checklist
