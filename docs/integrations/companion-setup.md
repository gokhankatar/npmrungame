# Companion kurulumu (Epic) — tek seferlik kurulum, sonra arka planda

Bu araç **senin bilgisayarında** çalışır. Epic parolasını/belirtecini okumaz, göndermez. Sunucuya yalnızca
küçültülmüş oyun/başarım/süre kayıtları gider.

## 1. Bir kere kur
1. Node 18+ ve Python kurulu olmalı.
2. `pip install legendary-gl`
3. `legendary auth` — Epic girişini **sen** yaparsın (Legendary kendi dosyasında saklar; bu araç o dosyayı okumaz).
4. Panel → Epic Games → **Companion eşleştir** → çıkan `pair` komutunu çalıştır.
5. Kontrol: `node companion/npmrungame-companion.mjs doctor`

## 2. Senkron
```
node companion/npmrungame-companion.mjs sync epic --achievements
```
- Kütüphane: `legendary list --json`
- Başarımlar: `legendary achievements <oyun> --json` (oyun başına bir çağrı, ~0.6 sn aralık; `--max-ach 300` ile sınırla)
- Başarımı olmayan oyun → "yok/desteklenmiyor", alınamayan → "alınamadı" (ikisi de 0 başarım demek değildir).

## 3. Arka planda otomatik (Windows)
```
node companion/npmrungame-companion.mjs install-task --platform epic --time 04:00
node companion/npmrungame-companion.mjs uninstall-task --platform epic
```
Her gün belirtilen saatte `sync epic --achievements` çalışır (bilgisayar açıkken). Diğer sistemlerde araç
crontab satırını yazdırır.

## 4. Süre (opsiyonel) — Playnite yerel sayacı
Legendary Epic'in oynama süresini vermez. Playnite kuruluysa, kendi sayacı kullanılabilir.
**Bu Epic'in bildirdiği süre değildir**; arayüzde "Playnite" etiketiyle gösterilir. Playnite yalnızca Epic'te
oynadıklarını değil Playnite üzerinden başlatılanları sayar.

Playnite dışa aktarımı (alan adları `Game` nesnesinden alınmıştır; **sürümünde doğrula**, canlı Playnite ile
test edilmedi):
```powershell
$out = $PlayniteApi.Database.Games | ForEach-Object {
  [pscustomobject]@{ app_name = $_.GameId; playtime_seconds = [int64]$_.Playtime; last_played = $_.LastActivity }
}
$out | ConvertTo-Json | Set-Content "$env:USERPROFILE\playnite-playtime.json"
```
Sonra: `sync epic --achievements --playtime-file C:\Users\<sen>\playnite-playtime.json`.
Araç yalnızca Legendary listesindeki `app_name`'lerle eşleşen kayıtları gönderir; gerisi bilgisayarında kalır.
`GameId`'nin Legendary `app_name`'i ile eşleşmediği oyunlarda süre "bilinmiyor" kalır.

## Sınırlar
- Herkese tek tıkla bağlanma yok: bu, Epic'in resmi OAuth uygulaması gerektirir. Companion teknik kullanıcılar içindir.
- Nintendo için aynı otomasyon yok; `sync nintendo --file` kullanıcının kendi ürettiği dosyayı okur.
