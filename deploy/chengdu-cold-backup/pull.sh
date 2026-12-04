#!/usr/bin/env bash
# Chengdu cold read-only node: pull the previous day's disaster artifact and
# verify it against the manifest checksum. Never writes to the primary region.
set -euo pipefail

: "${COLD_BACKUP_DIR:=/srv/powlshaw-cold}"
: "${RCLONE_REMOTE:=r2backups}"
: "${R2_BUCKET_BACKUPS:?R2_BUCKET_BACKUPS is required}"
DATE_KEY="${1:-$(TZ=Asia/Shanghai date +%Y%m%d)}"

TARGET="${COLD_BACKUP_DIR}/${DATE_KEY}"
CAS_DIR="${COLD_BACKUP_DIR}/cas"
mkdir -p "${TARGET}" "${CAS_DIR}"

rclone copy "${RCLONE_REMOTE}:${R2_BUCKET_BACKUPS}" "${TARGET}" \
  --include "manifest-${DATE_KEY}.json" \
  --include "disaster-${DATE_KEY}.tar.*" \
  --immutable --checksum --retries 5 --low-level-retries 10

# The encrypted CAS pool is shared across dates and only grows; --immutable keeps
# existing content-addressed objects untouched and copies just new ones.
rclone copy "${RCLONE_REMOTE}:${R2_BUCKET_BACKUPS}/cas" "${CAS_DIR}" \
  --include "*.age" \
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

# The cold node deliberately has no age identity, so it proves CAS presence and
# non-zero size for every media object the manifest references.
while IFS= read -r CAS_KEY; do
  test -n "${CAS_KEY}" || continue
  if [[ ! "${CAS_KEY}" =~ ^cas/[0-9a-f]{64}\.age$ ]]; then
    echo "cold backup invalid CAS key: ${CAS_KEY}" >&2
    exit 1
  fi
  if [ ! -s "${CAS_DIR}/$(basename "${CAS_KEY}")" ]; then
    echo "cold backup missing CAS object: ${CAS_KEY}" >&2
    exit 1
  fi
done < <(jq -r '.media[].casKey // empty' "${MANIFEST}")
CAS_TOTAL="$(find "${CAS_DIR}" -maxdepth 1 -type f -name '*.age' | wc -l | tr -d ' ')"

# Persist a proof file for the 03:00 gate and for operators.
printf '{"dateKey":"%s","artifact":"%s","sha256":"%s","casObjects":%s,"verifiedAt":"%s"}\n' \
  "${DATE_KEY}" "${ARTIFACT}" "${ACTUAL}" "${CAS_TOTAL}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  > "${TARGET}/verified.json"

echo "cold backup verified: ${TARGET}/${ARTIFACT}"
