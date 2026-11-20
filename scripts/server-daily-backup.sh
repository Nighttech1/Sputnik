#!/usr/bin/env bash
# Daily single backup for Sputnik data + Cortana memory.
# Overwrites one "latest" archive each run.

set -euo pipefail

ROOT_DIR="${ROOT_DIR:-/root/Sputnik}"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/backend/.env}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
LATEST_ARCHIVE="${LATEST_ARCHIVE:-$BACKUP_DIR/sputnik_backup_latest.tar.gz}"
LATEST_MANIFEST="${LATEST_MANIFEST:-$BACKUP_DIR/sputnik_backup_latest.json}"

# Load .env values when present (without executing arbitrary code).
if [[ -f "$ENV_FILE" ]]; then
  MEMORY_STORAGE_PATH_FROM_ENV="$(sed -n 's/^MEMORY_STORAGE_PATH=//p' "$ENV_FILE" | tail -n 1 | tr -d '\r')"
  SPUTNIK_DB_PATH_FROM_ENV="$(sed -n 's/^SPUTNIK_DB_PATH=//p' "$ENV_FILE" | tail -n 1 | tr -d '\r')"
else
  MEMORY_STORAGE_PATH_FROM_ENV=""
  SPUTNIK_DB_PATH_FROM_ENV=""
fi

DB_PATH="${SPUTNIK_DB_PATH:-${SPUTNIK_DB_PATH_FROM_ENV:-$ROOT_DIR/sputnik_data.db}}"
MEMORY_PATH="${MEMORY_STORAGE_PATH:-${MEMORY_STORAGE_PATH_FROM_ENV:-$ROOT_DIR/memory_storage}}"

mkdir -p "$BACKUP_DIR"
TMP_DIR="$(mktemp -d)"
STAGE_DIR="$TMP_DIR/stage"
mkdir -p "$STAGE_DIR"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

# Copy DB snapshot when present.
if [[ -f "$DB_PATH" ]]; then
  mkdir -p "$STAGE_DIR/db"
  cp "$DB_PATH" "$STAGE_DIR/db/sputnik_data.db"
else
  echo "WARN: DB not found at $DB_PATH" >&2
fi

# Copy full Cortana memory tree when present.
if [[ -d "$MEMORY_PATH" ]]; then
  mkdir -p "$STAGE_DIR/memory"
  cp -a "$MEMORY_PATH/." "$STAGE_DIR/memory/"
else
  echo "WARN: Memory path not found at $MEMORY_PATH" >&2
fi

UTC_NOW="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
TMP_ARCHIVE="$TMP_DIR/sputnik_backup_latest.tar.gz"
tar -C "$STAGE_DIR" -czf "$TMP_ARCHIVE" .
mv -f "$TMP_ARCHIVE" "$LATEST_ARCHIVE"

DB_SIZE=0
if [[ -f "$DB_PATH" ]]; then
  DB_SIZE="$(stat -c%s "$DB_PATH" 2>/dev/null || stat -f%z "$DB_PATH")"
fi

MEMORY_FILES=0
if [[ -d "$MEMORY_PATH" ]]; then
  MEMORY_FILES="$(find "$MEMORY_PATH" -type f | wc -l | tr -d ' ')"
fi

ARCHIVE_SIZE="$(stat -c%s "$LATEST_ARCHIVE" 2>/dev/null || stat -f%z "$LATEST_ARCHIVE")"
cat > "$LATEST_MANIFEST" <<EOF
{
  "createdAtUtc": "$UTC_NOW",
  "rootDir": "$ROOT_DIR",
  "dbPath": "$DB_PATH",
  "memoryPath": "$MEMORY_PATH",
  "dbSizeBytes": $DB_SIZE,
  "memoryFiles": $MEMORY_FILES,
  "archivePath": "$LATEST_ARCHIVE",
  "archiveSizeBytes": $ARCHIVE_SIZE
}
EOF

echo "OK: backup updated at $LATEST_ARCHIVE"
