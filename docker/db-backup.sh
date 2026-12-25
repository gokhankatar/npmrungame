#!/usr/bin/env bash
# Veritabanı yedeği: her gece (systemd zamanlayıcısı) PostgreSQL'in tam dökümünü alır, doğrular, eskileri siler
# ve sonucu Redis'e "server:backup:v1" anahtarıyla yazar (Sunucu durumu sayfası + alarm okur).
# Saklama: son 7 gün + son 4 pazar. İsteğe bağlı sunucu dışı kopya: /etc/npmrungame-backup.env içinde
# RCLONE_REMOTE=uzak:klasor (rclone kurulu ve ayarlı olmalı). Kurulum: docker/db-backup.md
set -uo pipefail

PG="${PG_CONTAINER:-npmrungame-postgres-1}"
REDIS="${REDIS_CONTAINER:-npmrungame-redis-1}"
DIR="${BACKUP_DIR:-/var/backups/npmrungame}"
[ -f /etc/npmrungame-backup.env ] && . /etc/npmrungame-backup.env
mkdir -p "$DIR" && chmod 700 "$DIR"

STAMP=$(date -u +%Y%m%d-%H%M)
FILE="$DIR/db-$STAMP.dump"
START=$(date +%s)
OK=1
ERR=""

# -Fc: sıkıştırılmış özel biçim (pg_restore ile tek tablo da geri yüklenebilir)
if docker exec "$PG" pg_dump -U npmrungame -d npmrungame -Fc -Z 6 > "$FILE.tmp" 2> "$DIR/last-error.log"; then
  # Doğrulama: dosya okunabiliyor ve içinde tablo var
  if docker exec -i "$PG" pg_restore --list < "$FILE.tmp" 2>> "$DIR/last-error.log" | grep -q "TABLE DATA"; then
    mv "$FILE.tmp" "$FILE" && chmod 600 "$FILE"
  else
    OK=0; ERR="doğrulama başarısız"
  fi
else
  OK=0; ERR="pg_dump başarısız"
fi
[ "$OK" = 1 ] || rm -f "$FILE.tmp"

# Saklama: son 7 dosya + pazar günü alınanlardan son 4'ü
cd "$DIR"
KEEP=$( { ls -1t db-*.dump 2>/dev/null | head -7; for f in $(ls -1t db-*.dump 2>/dev/null); do d=${f:3:8}; [ "$(date -d "$d" +%u 2>/dev/null)" = 7 ] && echo "$f"; done | head -4; } | sort -u)
for f in db-*.dump; do [ -e "$f" ] || continue; echo "$KEEP" | grep -qx "$f" || rm -f "$f"; done

# Sunucu dışı kopya (ayarlıysa)
OFFSITE="off"
if [ "$OK" = 1 ] && [ -n "${RCLONE_REMOTE:-}" ] && command -v rclone >/dev/null; then
  if rclone copy "$FILE" "$RCLONE_REMOTE" --quiet 2>> "$DIR/last-error.log" \
    && rclone delete "$RCLONE_REMOTE" --min-age 35d --quiet 2>> "$DIR/last-error.log"; then
    OFFSITE="ok"
  else
    OFFSITE="fail"
  fi
fi

SIZE=$( [ "$OK" = 1 ] && stat -c %s "$FILE" || echo 0 )
COUNT=$(ls -1 db-*.dump 2>/dev/null | wc -l)
TOTAL=$(du -cb db-*.dump 2>/dev/null | tail -1 | cut -f1)
LAST_OK=$(ls -1t db-*.dump 2>/dev/null | head -1)
LAST_OK_MS=$( [ -n "$LAST_OK" ] && echo $(( $(stat -c %Y "$LAST_OK") * 1000 )) || echo 0 )
NOW_MS=$(( $(date +%s) * 1000 ))
TOOK=$(( $(date +%s) - START ))

printf '{"atMs":%s,"ok":%s,"error":"%s","file":"%s","size":%s,"count":%s,"total":%s,"lastOkMs":%s,"tookS":%s,"offsite":"%s"}' \
  "$NOW_MS" "$( [ "$OK" = 1 ] && echo true || echo false )" "$ERR" "$( [ "$OK" = 1 ] && basename "$FILE" )" \
  "$SIZE" "$COUNT" "${TOTAL:-0}" "$LAST_OK_MS" "$TOOK" "$OFFSITE" \
  | docker exec -i "$REDIS" redis-cli -x SETEX server:backup:v1 259200 > /dev/null

[ "$OK" = 1 ]
