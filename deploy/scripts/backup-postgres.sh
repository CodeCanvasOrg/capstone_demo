#!/usr/bin/env bash
# Dump the bundled compose postgres to a timestamped, compressed custom-format file and prune old ones.
# Cron example (daily 02:30):  30 2 * * * /opt/capstone/deploy/scripts/backup-postgres.sh >> /var/log/capstone-backup.log 2>&1
# Env: BACKUP_DIR (default /var/backups/capstone), RETENTION_DAYS (default 14), ENV_FILE, COMPOSE_FILE.
# Restore: docker compose ... exec -T postgres pg_restore -U capstone -d capstone --clean --if-exists < file.dump
# Also back up APP_KEY (.env.prod) and the minio_data volume (or your S3 bucket) separately.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT/deploy/compose/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-$ROOT/deploy/compose/.env.prod}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/capstone}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

compose() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" --profile bundled "$@"; }

mkdir -p "$BACKUP_DIR"
umask 077
out="$BACKUP_DIR/capstone-$(date -u +%Y%m%dT%H%M%SZ).dump"

# -T: no TTY (cron). Credentials come from the container's own POSTGRES_* env.
compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$out.partial"
mv "$out.partial" "$out"
echo "backup written: $out ($(du -h "$out" | cut -f1))"

find "$BACKUP_DIR" -maxdepth 1 -name 'capstone-*.dump' -mtime "+$RETENTION_DAYS" -print -delete
