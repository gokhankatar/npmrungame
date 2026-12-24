# Sunucu durumu toplayıcısı

`server-status.sh` 5 dakikada bir sunucunun işlemci, bellek, disk, ağ, konteyner ve SSH güvenliği (fail2ban) bilgisini toplar, Redis'e `server:status:v1` anahtarıyla yazar (20 dk geçerli). Site bunu yalnızca sahibine gösterir: **Servisler → Sunucu durumu** (`/dashboard/sunucu`). Son 24 saatin grafiği `/var/lib/npmrungame-status/hist.json` dosyasında tutulur.

Gerekenler: `python3` (Ubuntu'da hazır), `docker`, isteğe bağlı `fail2ban` (`apt install fail2ban`; jail'i `ssh.service` günlüğünü izlemeli, bkz. aşağı).

## Kurulum (sunucuda, root)

```bash
install -m 755 /opt/npmrungame/server-status.sh /usr/local/bin/npmrungame-status

cat > /etc/systemd/system/npmrungame-status.service <<'EOF'
[Unit]
Description=npmrungame sunucu durumu
After=docker.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/npmrungame-status
Nice=10
EOF

cat > /etc/systemd/system/npmrungame-status.timer <<'EOF'
[Unit]
Description=npmrungame sunucu durumu (5 dk)

[Timer]
OnBootSec=1min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now npmrungame-status.timer
systemctl start npmrungame-status.service   # hemen bir kez
```

Kontrol: `docker exec npmrungame-redis-1 redis-cli TTL server:status:v1` (1200'e yakın bir sayı) ve `systemctl list-timers npmrungame-status.timer`.

Redis konteynerinin adı farklıysa servis dosyasına `Environment=REDIS_CONTAINER=<ad>` ekle.

## fail2ban (Ubuntu 24.04)

Ubuntu 24.04'te SSH `ssh.service` adıyla çalışır; varsayılan jail `sshd.service`'e baktığı için hiçbir şey yakalamaz. `/etc/fail2ban/jail.local`:

```ini
[DEFAULT]
bantime = 1h
findtime = 10m
maxretry = 5
bantime.increment = true
bantime.maxtime = 1w
backend = systemd
ignoreip = 127.0.0.1/8 ::1

[sshd]
enabled = true
journalmatch = _SYSTEMD_UNIT=ssh.service + _COMM=sshd
```

## Kaldırma

```bash
systemctl disable --now npmrungame-status.timer
rm /etc/systemd/system/npmrungame-status.{service,timer} /usr/local/bin/npmrungame-status
systemctl daemon-reload
```
