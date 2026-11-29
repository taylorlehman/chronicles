#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$(cd "${SCRIPT_DIR}/../web" && pwd)"
RESOURCES_WWW_DIR="${SCRIPT_DIR}/Eldermere/Resources/www"

echo "[sync-web] Building Eldermere/web with VITE_BASE=/ ..."
(
  cd "${WEB_DIR}"
  VITE_BASE=/ npm run build
)

echo "[sync-web] Syncing dist/ -> ${RESOURCES_WWW_DIR} (excluding source maps) ..."
rm -rf "${RESOURCES_WWW_DIR}"
mkdir -p "${RESOURCES_WWW_DIR}"
rsync -a --exclude='*.map' --exclude='.DS_Store' "${WEB_DIR}/dist/" "${RESOURCES_WWW_DIR}/"

FILE_COUNT=$(find "${RESOURCES_WWW_DIR}" -type f | wc -l | tr -d ' ')
echo "[sync-web] Synced ${FILE_COUNT} files into ${RESOURCES_WWW_DIR}"
