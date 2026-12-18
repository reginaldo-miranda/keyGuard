#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="/opt/projetos/keyguard/.env"
BACKUP_DIR="/opt/backups/keyguard"
RETENTION_DAYS=14

if [ ! -f "$ENV_FILE" ]; then
  echo "[ERRO] Arquivo .env nao encontrado em $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_FILE="$BACKUP_DIR/keyguard_${TIMESTAMP}.sql.gz"

docker exec keyguard-postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"

find "$BACKUP_DIR" -name "keyguard_*.sql.gz" -type f -mtime +"$RETENTION_DAYS" -delete

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup concluido: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"
