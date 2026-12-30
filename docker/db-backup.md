# Veritabanı yedeği

`db-backup.sh` 6 saatte bir (Türkiye saatiyle 04:10, 10:10, 16:10, 22:10) PostgreSQL'in tam dökümünü alır (`pg_dump -Fc`), `pg_restore --list` ile doğrular, `/var/backups/npmrungame/` altına yazar (yalnızca root okur). Saklama: son 8 yedek + son 14 günün ve son 4 pazarın son yedeği (en çok 26 dosya). Sonuç Redis'te `server:backup:v1` (3 gün); **Servisler → Sunucu durumu** sayfası gösterir, alarm 13 saatten eski ya da hatalı yedekte, kopya gitmeyince ve Drive %80 dolunca posta atar.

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
Description=npmrungame veritabanı yedeği (6 saatte bir)

[Timer]
OnCalendar=*-*-* 01,07,13,19:10:00 UTC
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

## Sunucu dışı kopya (Google Drive, ücretsiz)

Yedek `rclone` ile Drive'a gider ve gitmeden önce sunucuda şifrelenir (rclone `crypt`): Google dosyanın içini göremez. rclone'un izni `drive.file`: yalnızca kendi yüklediği dosyaları görür. Ücretsiz 15 GB, Gmail ve Fotoğraflar ile ortaktır; dolarsa para çekilmez, yeni kopya gitmez ve posta gelir.

Şifre anahtarı `/root/.config/rclone/rclone.conf` içindedir. **Sunucu kaybolursa yedekler anahtarsız açılamaz**: sahibi dosyanın bir kopyasını sunucu dışında saklar.

```bash
apt install -y rclone
# Google izni tarayıcıdan: bilgisayarda  ssh -L 53682:127.0.0.1:53682 root@<sunucu>  açıkken, çıkan adrese girilir
rclone config create gdrive drive scope=drive.file --drive-use-trash=false --auth-no-open-browser
rclone config create yedek crypt remote=gdrive:npmrungame-yedek password="$(openssl rand -base64 32)" password2="$(openssl rand -base64 32)" --obscure > /dev/null
echo 'RCLONE_REMOTE=yedek:' > /etc/npmrungame-backup.env && chmod 600 /etc/npmrungame-backup.env
systemctl start npmrungame-backup.service
```

Drive'dan geri almak: `rclone lsf yedek:` → `rclone copy yedek:db-….dump .` (başka makinede önce `rclone.conf` yerine konur).

## Kaldırma

```bash
systemctl disable --now npmrungame-backup.timer
rm /etc/systemd/system/npmrungame-backup.{service,timer} /usr/local/bin/npmrungame-backup
systemctl daemon-reload
```
