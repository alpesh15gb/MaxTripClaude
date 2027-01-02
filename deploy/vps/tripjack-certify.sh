#!/usr/bin/env bash
# Runs TripJack's certification test cases inside the running MaxTravel app, against TripJack's TEST
# servers, and copies the logs out for sending.
#
#   sudo bash tripjack-certify.sh all        every case, then cancel the test bookings
#   sudo bash tripjack-certify.sh rerun      only what failed, was skipped or was left in progress
#   sudo bash tripjack-certify.sh check      a day or more later: record that the left hold was cancelled
#   sudo bash tripjack-certify.sh hotel 3    one case again (also: flight 8, flights, hotels, cancel)
#
# The first run only writes the settings file for you to fill in. The app must be built from a release
# that has scripts/tripjack-certify.ts.
set -euo pipefail

APP="${APP:-maxtravel-v2-app-1}"
CONF="${CONF:-/opt/maxtravel-v2/secrets/tripjack-certify.json}"
OUT="${OUT:-/root/tripjack-logs}"
ZIP="${ZIP:-/root/tripjack-logs.zip}"

die() { echo "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "Run this with sudo."
[[ $# -ge 1 ]] || die "Say what to run: all | rerun | flights | hotels | flight <n> | hotel <n> | check | cancel"
docker exec "$APP" test -f scripts/tripjack-certify.ts || die "$APP doesn't have the certification script. Build and cut over to the new release first."

umask 077
if [[ ! -f "$CONF" ]]; then
  docker exec "$APP" cat scripts/tripjack-certify.example.json >"$CONF"
  echo "Fill in $CONF (contact email and phone first), then run this again."
  exit 0
fi

mkdir -p "$OUT"
# The settings and earlier logs go in, and come back out even if the run fails half way.
docker exec "$APP" sh -c 'rm -rf /tmp/tripjack-logs && mkdir -m 700 /tmp/tripjack-logs'
tar -C "$OUT" -cf - . | docker exec -i "$APP" tar -C /tmp/tripjack-logs -xf -
docker exec -i "$APP" sh -c 'umask 077; cat >/tmp/tripjack-certify.json' <"$CONF"

finish() {
  docker exec "$APP" tar -C /tmp/tripjack-logs -cf - . | tar -C "$OUT" --no-same-owner -xf - && docker exec "$APP" rm -rf /tmp/tripjack-logs
  docker exec "$APP" rm -f /tmp/tripjack-certify.json
  local parts=()
  for p in flights hotels README.md; do [[ -e "$OUT/$p" ]] && parts+=("$p"); done
  if [[ ${#parts[@]} -gt 0 ]]; then
    rm -f "$ZIP"
    (cd "$OUT" && python3 -m zipfile -c "$ZIP" "${parts[@]}")
    echo "Logs: $OUT   To send TripJack: $ZIP"
    echo "They hold any PAN and passport number from the settings file, so send them only to TripJack."
  fi
}
trap finish EXIT

docker exec -e TRIPJACK_CERTIFY_CONFIG=/tmp/tripjack-certify.json -e TRIPJACK_CERTIFY_OUT=/tmp/tripjack-logs "$APP" \
  node_modules/.bin/tsx --conditions=react-server scripts/tripjack-certify.ts "$@"
