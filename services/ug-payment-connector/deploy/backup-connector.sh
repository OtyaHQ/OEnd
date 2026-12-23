#!/usr/bin/env bash
# Operator-run only. Produces encrypted PostgreSQL archive locally; never uploads or restores.
set -euo pipefail
umask 077
if [[ $# != 2 ]]; then
  echo "Usage: $0 EXISTING_PRIVATE_OUTPUT_DIRECTORY VERIFIED_GPG_RECIPIENT_FINGERPRINT" >&2
  exit 2
fi
output=$1
recipient=$2
[[ -d "$output" && ! -L "$output" ]] || { echo "Private output directory required" >&2; exit 2; }
[[ "$recipient" =~ ^([[:xdigit:]]{40}|[[:xdigit:]]{64})$ ]] || { echo "Full recipient fingerprint required" >&2; exit 2; }
[[ "${PGSERVICE:-}" == otya_connector_backup ]] || { echo "Set PGSERVICE=otya_connector_backup using reviewed libpq service configuration" >&2; exit 2; }
for cmd in pg_dump gpg sha256sum mktemp stat; do command -v "$cmd" >/dev/null; done
[[ $(stat -c '%a' "$output") == 700 && -O "$output" ]] || { echo "Output directory must be owned by operator with mode 0700" >&2; exit 2; }
archive_dir=$(mktemp -d "$output/connector-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
success=false
trap 'if [[ "$success" != true ]]; then rm -f -- "$archive_dir/connector.dump.gpg" "$archive_dir/SHA256SUMS"; rmdir -- "$archive_dir"; fi' EXIT
# No plaintext SQL/custom archive is written to disk. Credentials come from the
# reviewed libpq service/passfile, not command arguments or committed secrets.
pg_dump --dbname="service=otya_connector_backup" --format=custom --no-owner --no-privileges --no-password \
  | gpg --batch --no-tty --recipient "$recipient" --encrypt --output "$archive_dir/connector.dump.gpg"
test -s "$archive_dir/connector.dump.gpg"
(cd "$archive_dir" && sha256sum connector.dump.gpg > SHA256SUMS)
success=true
printf 'Encrypted archive created (not uploaded or restore-certified): %s\n' "$archive_dir"
