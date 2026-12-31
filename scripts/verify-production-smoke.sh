#!/usr/bin/env bash
# Public, non-mutating acceptance probes shared by deployment and independent verification.
set -euo pipefail
probe_dir="$(mktemp -d)"
trap 'rm -rf -- "$probe_dir"' EXIT
check() {
  local url="$1"
  local expected="$2"
  local code=""
  for attempt in 1 2 3 4 5; do
    code="$(curl --silent --show-error --location --output /dev/null --write-out '%{http_code}' --connect-timeout 10 --max-time 20 "$url" || true)"
    if printf '%s' "$code" | grep -Eq "$expected"; then
      echo "OK $url -> $code"
      return 0
    fi
    echo "Attempt $attempt: $url -> ${code:-network-error}"
    sleep $((attempt * 5))
  done
  echo "::error::Production smoke test failed for $url (last status ${code:-network-error})"
  exit 1
}
assert_redirect() {
  local url="$1"
  local expected_path="$2"
  local expected_status="${3:-308}"
  local headers="$probe_dir/redirect-headers"
  local code=""
  code="$(curl --silent --show-error --connect-timeout 10 --max-time 20 --max-redirs 0 --dump-header "$headers" --output /dev/null --write-out '%{http_code}' "$url" || true)"
  if [[ "$code" != "$expected_status" ]] || ! tr -d '\r' < "$headers" | grep -Fxqi "location: https://otya.site$expected_path"; then
    echo "::error::Expected HTTP $expected_status redirect from $url to https://otya.site$expected_path (received $code)"
    exit 1
  fi
  echo "OK redirect $url -> https://otya.site$expected_path"
}

check "https://otya.site/" "^(200|301|302|307|308)$"
check "https://otya.site/docs/" "^200$"
check "https://otya.site/status/" "^200$"
check "https://space.otya.site/" "^200$"
assert_redirect "https://www.otya.site/" "/"
assert_redirect "https://docs.otya.site/" "/docs/"
assert_redirect "https://status.otya.site/" "/status/"
assert_redirect "https://otya.site/download" "/apps/" 302
assert_redirect "https://otya.site/download/" "/apps/" 302
check "https://otya.site/apps/" "^200$"
check "https://api.otya.site/download" "^410$"
check "https://otya.site/download?legacy=1" "^410$"
# Source changes and the live release are separate: require the precise expected
# state, never accept both. Release review sets the independent live baseline
# after a successful deployment (and resets it if rollback restores old pages).
case "${OTYA_VERIFY_RETIRED_MEDIA_V1:-false}" in
  true)
    check "https://otya.site/download/omy-play" "^410$"
    check "https://otya.site/omy-play/" "^410$"
    check "https://otya.site/download/omy-play/" "^410$"
    check "https://otya.site/docs/online-music/" "^410$"
    ;;
  false)
    check "https://otya.site/download/omy-play" "^200$"
    check "https://otya.site/omy-play/" "^200$"
    check "https://otya.site/download/omy-play/" "^200$"
    ;;
  *)
    echo "::error::Invalid retired-media release baseline"
    exit 1
    ;;
esac
check "https://otya.site/opoint" "^(200|301|302|307|308)$"

check "https://api.otya.site/v1/auth/me" "^401$"
check "https://otya.site/api/auth/telegram/status" "^410$"
check "https://api.otya.site/v1/opoint/products" "^401$"
if [[ "${OTYA_VERIFY_ATLAS_CANONICAL:-false}" == "true" ]]; then
  check "https://api.otya.site/v1/atlas/products" "^401$"
fi
check "https://api.otya.site/v1/omy-play/health" "^410$"
check "https://api.otya.site/v1/omy/releases/latest" "^410$"
check "https://api.otya.site/v1/omy-play/releases/latest" "^410$"
check "https://api.otya.site/omy-play/health" "^410$"
check "https://api.otya.site/api/omy-play/health" "^410$"
check "https://api.otya.site/omy-play/latest" "^410$"
check "https://otya.site/api/omy-play/latest" "^410$"
check "https://api.otya.site/api/opoint/v1/products" "^401$"
check "https://otya.site/api/security/turnstile/config" "^200$"
# Invalid-token probe confirms the public EgoSMS callback reaches OID without sending a message.
egosms_webhook_status="$(curl --silent --show-error --request POST --header 'content-type: application/json' --data '{}' --output /dev/null --write-out '%{http_code}' --connect-timeout 10 --max-time 20 --max-redirs 0 'https://api.otya.site/v1/webhooks/egosms?token=invalid' || true)"
test "$egosms_webhook_status" = "401" || {
  echo "::error::EgoSMS webhook route returned ${egosms_webhook_status:-network-error}; expected 401 for an invalid callback token."
  exit 1
}

# Probe the actual POST callback handler without a synthetic event.
# Missing Svix headers must be rejected immediately; do not follow redirects.
webhook_status="$(curl --silent --show-error --request POST --output /dev/null --write-out '%{http_code}' --connect-timeout 10 --max-time 20 --max-redirs 0 https://otya.site/webhooks/ || true)"
test "$webhook_status" = "401" || {
  echo "::error::Resend webhook route returned ${webhook_status:-network-error}; expected 401 without Svix headers."
  exit 1
}

curl --fail --silent --show-error --location --connect-timeout 10 --max-time 20 "https://otya.site/.well-known/security.txt" --output "$probe_dir/security.txt"
grep -Fxq "Contact: mailto:support@otya.site" "$probe_dir/security.txt"
grep -Fxq "Canonical: https://otya.site/.well-known/security.txt" "$probe_dir/security.txt"

curl --fail --silent --show-error --location --connect-timeout 10 --max-time 20 "https://otya.site/api/status" --output "$probe_dir/status.json"
jq -e '
  (.status == "operational" or .status == "degraded") and
  (.checkedAt | type == "string" and length > 0) and
  ((.components | keys | sort) == ["O", "accounts", "website"]) and
  all(.components[]; . == "operational" or . == "degraded")
' "$probe_dir/status.json" >/dev/null

turnstile_config="$(curl --fail --silent --show-error --location --connect-timeout 10 --max-time 20 "https://otya.site/api/security/turnstile/config")"
printf '%s' "$turnstile_config" | jq -e '.turnstile == true and (.siteKey | type == "string" and length > 0)' >/dev/null
echo "Core public trust surfaces are healthy and privacy-bounded; Opoint and Turnstile are verified."
