#!/usr/bin/env bash
# Veritabanı yedeği: 6 saatte bir (systemd zamanlayıcısı) PostgreSQL'in tam dökümünü alır, doğrular, eskileri siler
# ve sonucu Redis'e "server:backup:v1" anahtarıyla yazar (Sunucu durumu sayfası + alarm okur).
# Saklama (sunucuda ve dışarıda aynı): son 8 yedek + son 14 günün son yedeği + son 4 pazar. İsteğe bağlı sunucu dışı kopya: /etc/npmrungame-backup.env içinde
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
  # Doğrulama: dosya okunabiliyor ve içinde tablo var (grep -q erken kapanır, pipefail sağlam yedeği bozuk sayardı)
  if docker exec -i "$PG" pg_restore --list < "$FILE.tmp" 2>> "$DIR/last-error.log" | grep "TABLE DATA" > /dev/null; then
    mv "$FILE.tmp" "$FILE" && chmod 600 "$FILE"
  else
    OK=0; ERR="doğrulama başarısız"
  fi
else
  OK=0; ERR="pg_dump başarısız"
fi
[ "$OK" = 1 ] || rm -f "$FILE.tmp"

# Adları okur (db-YYYYMMDD-HHMM.dump), saklanacakları yazar: son 8 yedek, son 14 günün ve son 4 pazarın son yedeği
keep_list() {
  local f d day="" n=0 days=0 sundays=0 keep
  while read -r f; do
    [[ "$f" =~ ^db-([0-9]{8})-[0-9]{4}\.dump$ ]] || continue
    d=${BASH_REMATCH[1]}; keep=0; n=$((n + 1))
    [ "$n" -le 8 ] && keep=1
    if [ "$d" != "$day" ]; then
      day=$d; days=$((days + 1))
      [ "$days" -le 14 ] && keep=1
      if [ "$(date -d "$d" +%u)" = 7 ]; then sundays=$((sundays + 1)); [ "$sundays" -le 4 ] && keep=1; fi
    fi
    [ "$keep" = 1 ] && echo "$f"
  done < <(sort -r)
}

cd "$DIR" || exit 1
KEEP=$(ls -1 db-*.dump 2>/dev/null | keep_list)
for f in db-*.dump; do [ -e "$f" ] || continue; grep -qxF "$f" <<< "$KEEP" || rm -f "$f"; done

# Sunucu dışı kopya (ayarlıysa). Çöp kutusu da alandan yer: silinen eski yedek doğrudan gider
OFFSITE="off"; OFF_USED=0; OFF_TOTAL=0; OFF_COUNT=0
if [ "$OK" = 1 ] && [ -n "${RCLONE_REMOTE:-}" ]; then
  OFFSITE="fail"
  RC=(rclone --config "${RCLONE_CONF:-/root/.config/rclone/rclone.conf}" --quiet --timeout 60s --retries 3 --drive-use-trash=false)
  if "${RC[@]}" copy "$FILE" "$RCLONE_REMOTE" 2>> "$DIR/last-error.log" \
    && REMOTE=$("${RC[@]}" lsf "$RCLONE_REMOTE" 2>> "$DIR/last-error.log") \
    && grep -qxF "$(basename "$FILE")" <<< "$REMOTE"; then
    OFFSITE="ok"
    KEEP=$(keep_list <<< "$REMOTE")
    OFF_COUNT=$(grep -c . <<< "$KEEP")
    while read -r f; do
      [[ "$f" == db-*.dump ]] && ! grep -qxF "$f" <<< "$KEEP" && "${RC[@]}" deletefile "$RCLONE_REMOTE/$f" < /dev/null 2>> "$DIR/last-error.log"
    done <<< "$REMOTE"
  fi
  # Alan: dolmaya yaklaşınca site sahibine posta gider (serverAlarm.ts)
  ABOUT=$("${RC[@]}" about "$RCLONE_REMOTE" --json 2>> "$DIR/last-error.log" | tr -d ' \n\t')
  num() { grep -oE "\"$1\":[0-9]+" <<< "$ABOUT" | head -1 | grep -oE '[0-9]+$' || echo 0; }
  OFF_TOTAL=$(num total); OFF_FREE=$(num free)
  [ "$OFF_TOTAL" -gt 0 ] && OFF_USED=$((OFF_TOTAL - OFF_FREE))
fi

SIZE=$( [ "$OK" = 1 ] && stat -c %s "$FILE" || echo 0 )
COUNT=$(ls -1 db-*.dump 2>/dev/null | wc -l)
TOTAL=$(du -cb db-*.dump 2>/dev/null | tail -1 | cut -f1)
LAST_OK=$(ls -1t db-*.dump 2>/dev/null | head -1)
LAST_OK_MS=$( [ -n "$LAST_OK" ] && echo $(( $(stat -c %Y "$LAST_OK") * 1000 )) || echo 0 )
NOW_MS=$(( $(date +%s) * 1000 ))
TOOK=$(( $(date +%s) - START ))

printf '{"atMs":%s,"ok":%s,"error":"%s","file":"%s","size":%s,"count":%s,"total":%s,"lastOkMs":%s,"tookS":%s,"offsite":"%s","offUsed":%s,"offTotal":%s,"offCount":%s}' \
  "$NOW_MS" "$( [ "$OK" = 1 ] && echo true || echo false )" "$ERR" "$( [ "$OK" = 1 ] && basename "$FILE" )" \
  "$SIZE" "$COUNT" "${TOTAL:-0}" "$LAST_OK_MS" "$TOOK" "$OFFSITE" "$OFF_USED" "$OFF_TOTAL" "$OFF_COUNT" \
  | docker exec -i "$REDIS" redis-cli -x SETEX server:backup:v1 259200 > /dev/null

[ "$OK" = 1 ]
