# Veritabanı yedeği

`db-backup.sh` her gece 04:10'da (Türkiye saati) PostgreSQL'in tam dökümünü alır (`pg_dump -Fc`), `pg_restore --list` ile doğrular, `/var/backups/npmrungame/` altına yazar (yalnızca root okur). Saklama: son 7 gün + son 4 pazar. Sonuç Redis'te `server:backup:v1` (3 gün); **Servisler → Sunucu durumu** sayfası gösterir, alarm 26 saatten eski ya da hatalı yedekte posta atar.

Yedek aynı diskte durur: yanlış silme, bozuk göç ya da hatalı betiğe karşı korur, **diskin kendisi giderse korumaz**. Bunun için sunucu dışı kopya (aşağıda) açılmalı.

## Kurulum (sunucuda, root)

```bash
install -m 755 /opt/npmrungame/db-backup.sh /usr/local/bin/npmrungame-backup

cat > /etc/systemd/system/npmrungame-backup.service <<'EOF'
[Unit]
Description=npmrungame veritabanı yedeği
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/npmrungame-backup
Nice=10
IOSchedulingClass=idle
EOF

cat > /etc/systemd/system/npmrungame-backup.timer <<'EOF'
[Unit]
Description=npmrungame veritabanı yedeği (her gece)

[Timer]
OnCalendar=*-*-* 01:10:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now npmrungame-backup.timer
systemctl start npmrungame-backup.service   # hemen bir kez
```

Kontrol: `ls -lh /var/backups/npmrungame/` ve `docker exec npmrungame-redis-1 redis-cli GET server:backup:v1`.

## Geri yükleme

Önce siteyi durdur (yazma olmasın), sonra:

```bash
cd /opt/npmrungame && docker compose stop web api worker
F=/var/backups/npmrungame/db-YYYYMMDD-HHMM.dump
docker exec -i npmrungame-postgres-1 pg_restore -U npmrungame -d npmrungame --clean --if-exists --no-owner < "$F"
docker compose up -d --wait api worker web
```

Tek tablo: `pg_restore … -t tablo_adi`. Denemek için ayrı bir veritabanına yükle: `createdb -U npmrungame deneme` → `pg_restore -d deneme …`.

## Sunucu dışı kopya (isteğe bağlı, ücretsiz)

`rclone` herhangi bir depoya kopyalar. Ücretsiz seçenekler: Cloudflare R2 (10 GB), Backblaze B2 (10 GB), Google Drive (15 GB). Hesabı ve erişim anahtarını sahibi açar; betik şifre görmez.

```bash
apt install -y rclone
rclone config                      # ör. "yedek" adında bir uzak tanımla
echo 'RCLONE_REMOTE=yedek:npmrungame-db' > /etc/npmrungame-backup.env && chmod 600 /etc/npmrungame-backup.env
systemctl start npmrungame-backup.service
```

Uzaktaki 35 günden eski dosyalar silinir.

## Kaldırma

```bash
systemctl disable --now npmrungame-backup.timer
rm /etc/systemd/system/npmrungame-backup.{service,timer} /usr/local/bin/npmrungame-backup
systemctl daemon-reload
```
