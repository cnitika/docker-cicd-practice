#!/bin/bash
# Timestamped pg_dump backup, keeps the last 7.
#   bash backup.sh                      -> dump from the Docker "db" container
#   BACKUP_FROM=host bash backup.sh     -> dump from PostgreSQL on the host (needs pg_dump in PATH)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
FILE="backups/appdb_$(date +%F_%H-%M-%S).sql.gz"
if [ "${BACKUP_FROM:-docker}" = "host" ]; then
  DB_PASSWORD="${DB_PASSWORD:-$(grep '^DB_PASSWORD=' .env | cut -d= -f2- | tr -d '\r')}"
  PGPASSWORD="$DB_PASSWORD" pg_dump -U appuser -h localhost appdb | gzip > "$FILE"
else
  docker compose exec -T db pg_dump -U appuser appdb | gzip > "$FILE"
fi
ls -1t backups/appdb_*.sql.gz | tail -n +8 | xargs -r rm --
echo "Backup created: $FILE"
