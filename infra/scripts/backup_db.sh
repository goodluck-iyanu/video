#!/usr/bin/env bash
set -euo pipefail

# PostgreSQL logical backup script for Hoberg Digital Agency SaaS
# Requires DATABASE_URL_PGDUMP (standard postgresql:// URI)

if [[ -z "${DATABASE_URL_PGDUMP:-}" ]]; then
  echo "DATABASE_URL_PGDUMP is required" >&2
  exit 1
fi

STAMP=$(date -u +"%Y%m%dT%H%M%SZ")
OUT_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$OUT_DIR"
OUT_FILE="${OUT_DIR}/clipforge_${STAMP}.dump"

pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL_PGDUMP" -f "$OUT_FILE"
echo "Backup written to $OUT_FILE"
