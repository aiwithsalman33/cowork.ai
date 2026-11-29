#!/bin/sh
# Tests for backup.sh (run from the repo root with the local db up: `docker compose up -d db`):
#   sh docker/backup/test-backup.sh
# Starts a throwaway S3 server (rclone serve s3) on the compose network and checks that:
#   1. a pg_dump failure (wrong password) exits non-zero and uploads nothing
#   2. a good run uploads a readable .dump
#   3. retention keeps the newest 7 dumps even when they are all old, and deletes older extras
set -u
export MSYS_NO_PATHCONV=1
NET="${NET:-coworkai-local_default}"
DIR="$(cd "$(dirname "$0")" && pwd)"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) DIR="$(cygpath -w "$DIR")" ;; esac
S3=bk-test-s3
fail() { echo "FAIL: $*"; docker rm -f "$S3" > /dev/null 2>&1; exit 1; }

docker rm -f "$S3" > /dev/null 2>&1
docker run -d --name "$S3" --network "$NET" alpine:3.22 sh -c \
  "apk add --no-cache rclone > /dev/null && mkdir -p /data/bk && rclone serve s3 --auth-key testkey,testsecret123 --addr :9000 --dir-cache-time 1s /data" > /dev/null
sleep 8

run() { # $1 = postgres password, rest = extra env
  pw="$1"; shift
  docker run --rm --network "$NET" -v "$DIR:/backup:ro" \
    -e PGHOST=db -e POSTGRES_USER=cowork -e POSTGRES_PASSWORD="$pw" -e POSTGRES_DB=cowork \
    -e BACKUP_S3_ENDPOINT="http://$S3:9000" -e BACKUP_S3_BUCKET=bk -e BACKUP_S3_ACCESS_KEY_ID=testkey \
    -e BACKUP_S3_SECRET_ACCESS_KEY=testsecret123 -e BACKUP_S3_REGION=us-east-1 -e BACKUP_RETENTION_DAYS=14 \
    "$@" --entrypoint /bin/sh postgres:16-alpine /backup/backup.sh --now
}
objects() { docker exec "$S3" sh -c 'ls /data/bk/db 2>/dev/null' ; }

# 1. failure must be loud and upload nothing
if run wrong-password > /tmp/bk1.log 2>&1; then fail "backup with a wrong password exited 0"; fi
grep -q "pg_dump failed" /tmp/bk1.log || fail "no pg_dump error logged"
[ -z "$(objects)" ] || fail "something was uploaded after a failed dump: $(objects)"
echo "ok 1 - pg_dump failure exits non-zero and uploads nothing"

# 2. a good run uploads a .dump that pg_restore can read
run cowork > /tmp/bk2.log 2>&1 || { cat /tmp/bk2.log; fail "good backup failed"; }
good=$(objects | grep -E '^coworkai-.*\.dump$' | head -1)
[ -n "$good" ] || fail "no .dump uploaded"
echo "ok 2 - good run uploads $good"

# 3. retention: 9 old dumps (+ the fresh one) → newest 7 by name are kept, older extras deleted
docker exec "$S3" sh -c 'cd /data/bk/db && for d in 01 02 03 04 05 06 07 08 09; do echo x > coworkai-202501${d}-2100.dump; done'
run cowork > /tmp/bk3.log 2>&1 || { cat /tmp/bk3.log; fail "retention run failed"; }
count=$(objects | grep -c '\.dump$')
[ "$count" -eq 7 ] || fail "expected 7 dumps after pruning, found $count: $(objects | tr '\n' ' ')"
objects | grep -q 'coworkai-20250109-2100.dump' || fail "a newest-7 old dump was deleted"
objects | grep -q 'coworkai-20250101-2100.dump' && fail "the oldest extra dump was not deleted"
echo "ok 3 - retention keeps the newest 7 and deletes older extras"

# 4. a failed run never deletes anything, even when old dumps are past retention
before=$(objects | grep -c '\.dump$')
docker exec "$S3" sh -c 'cd /data/bk/db && echo x > coworkai-20240101-2100.dump'
if run wrong-password > /tmp/bk4.log 2>&1; then fail "failing run exited 0"; fi
after=$(objects | grep -c '\.dump$')
[ "$after" -eq $(( before + 1 )) ] || fail "a failed run deleted dumps ($before+1 before, $after after)"
echo "ok 4 - a failed run deletes nothing"

# 5. restore.sh restores the new .dump format into a scratch database
latest=$(objects | grep -E '^coworkai-2026.*\.dump$' | sort | tail -1)
docker run --rm --network "$NET" -v "$DIR:/backup:ro" \
  -e PGHOST=db -e POSTGRES_USER=cowork -e POSTGRES_PASSWORD=cowork -e POSTGRES_DB=cowork \
  -e BACKUP_S3_ENDPOINT="http://$S3:9000" -e BACKUP_S3_BUCKET=bk -e BACKUP_S3_ACCESS_KEY_ID=testkey \
  -e BACKUP_S3_SECRET_ACCESS_KEY=testsecret123 -e BACKUP_S3_REGION=us-east-1 \
  --entrypoint /bin/sh postgres:16-alpine /backup/restore.sh "db/$latest" > /tmp/bk5.log 2>&1 || { cat /tmp/bk5.log; fail "restore failed"; }
grep -q "User rows:" /tmp/bk5.log || fail "restore did not report row counts"
scratch=$(sed -n 's/.*restored into database "\([^"]*\)".*/\1/p' /tmp/bk5.log)
docker compose exec -T db psql -U cowork -d cowork -qc "DROP DATABASE IF EXISTS \"$scratch\"" > /dev/null 2>&1
echo "ok 5 - restore.sh restores $latest into a scratch database"

docker rm -f "$S3" > /dev/null
echo "all backup tests passed"
