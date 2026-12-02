#!/usr/bin/env bash
# Chengdu cold read-only node: pull the previous day's disaster artifact and
# verify it against the manifest checksum. Never writes to the primary region.
set -euo pipefail

: "${COLD_BACKUP_DIR:=/srv/powlshaw-cold}"
: "${RCLONE_REMOTE:=r2backups}"
: "${R2_BUCKET_BACKUPS:?R2_BUCKET_BACKUPS is required}"
DATE_KEY="${1:-$(TZ=Asia/Shanghai date +%Y%m%d)}"

TARGET="${COLD_BACKUP_DIR}/${DATE_KEY}"
mkdir -p "${TARGET}"

rclone copy "${RCLONE_REMOTE}:${R2_BUCKET_BACKUPS}" "${TARGET}" \
  --include "manifest-${DATE_KEY}.json" \
  --include "disaster-${DATE_KEY}.tar.*" \
  --immutable --checksum --retries 5 --low-level-retries 10

MANIFEST="${TARGET}/manifest-${DATE_KEY}.json"
test -s "${MANIFEST}"

ARTIFACT="$(jq -r '.artifact.name // empty' "${MANIFEST}")"
EXPECTED="$(jq -r '.artifact.sha256 // empty' "${MANIFEST}")"
test -n "${ARTIFACT}"
test -n "${EXPECTED}"
test -s "${TARGET}/${ARTIFACT}"

ACTUAL="$(sha256sum "${TARGET}/${ARTIFACT}" | awk '{print $1}')"
if [ "${ACTUAL}" != "${EXPECTED}" ]; then
  echo "cold backup checksum mismatch: ${ARTIFACT}" >&2
  exit 1
fi

# Persist a proof file for the 03:00 gate and for operators.
printf '{"dateKey":"%s","artifact":"%s","sha256":"%s","verifiedAt":"%s"}\n' \
  "${DATE_KEY}" "${ARTIFACT}" "${ACTUAL}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  > "${TARGET}/verified.json"

echo "cold backup verified: ${TARGET}/${ARTIFACT}"
