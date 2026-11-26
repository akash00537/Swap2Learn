#!/usr/bin/env sh
set -eu
umask 077

project_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
backup_dir=${BACKUP_DIR:-"$project_dir/backups"}
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
db_tmp="$backup_dir/.database-$timestamp.dump.tmp"
uploads_tmp="$backup_dir/.uploads-$timestamp.tar.gz.tmp"
db_backup="$backup_dir/database-$timestamp.dump"
uploads_backup="$backup_dir/uploads-$timestamp.tar.gz"

cleanup() {
  rm -f "$db_tmp" "$uploads_tmp"
}
trap cleanup EXIT HUP INT TERM

mkdir -p "$backup_dir"
cd "$project_dir"

docker compose exec -T db sh -c \
  'pg_dump --format=custom --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  > "$db_tmp"
docker compose exec -T app tar -C /app/public/uploads -czf - . > "$uploads_tmp"

test -s "$db_tmp"
test -s "$uploads_tmp"
mv "$db_tmp" "$db_backup"
mv "$uploads_tmp" "$uploads_backup"

trap - EXIT HUP INT TERM
printf 'Created backups:\n%s\n%s\n' "$db_backup" "$uploads_backup"
