#!/usr/bin/env bash
set -euo pipefail
tool_dir="${RUNNER_TEMP:?}/nyora-maestro"
mkdir -p "$tool_dir"
curl --fail --location --retry 3 --silent --show-error https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.10.0/maestro.zip -o "$tool_dir/maestro.zip"
(cd "$tool_dir" && echo '29b675e10cc12080e445e9bfb2e2b4e4dfb9c0f2e30d5884120d258b5e1cd991  maestro.zip' | shasum -a 256 -c - && unzip -qo maestro.zip)
device=$1
smoke_dir="$PWD/build/smoke"
export MAESTRO_CLI_NO_ANALYTICS=1
if [[ "$device" == emulator-* ]]; then
  export MAESTRO_DRIVER_STARTUP_TIMEOUT="${MAESTRO_DRIVER_STARTUP_TIMEOUT:-120000}"
else
  export MAESTRO_DRIVER_STARTUP_TIMEOUT="${MAESTRO_DRIVER_STARTUP_TIMEOUT:-600000}"
fi
finish_smoke() {
  local result=$?
  if declare -F restore_radios >/dev/null; then restore_radios || true; fi
  if [[ -d "$HOME/.maestro/tests" ]]; then
    mkdir -p "$smoke_dir/driver"
    cp -R "$HOME/.maestro/tests/." "$smoke_dir/driver/" || true
  fi
  return "$result"
}
trap finish_smoke EXIT
run_flow() {
  local name=$1
  shift
  local output="$smoke_dir/$name"
  mkdir -p "$output"
  local result
  if "$tool_dir/maestro/bin/maestro" --device "$device" test \
    --test-output-dir "$output" --debug-output "$output" "$@" "tests/$name.yaml"; then
    return 0
  else
    result=$?
  fi
  # XCTest can abort its HTTP driver when Simulator's screenshot service times out.
  # Preserve that failure and restart the simulator once; app assertion failures never retry.
  if [[ "$device" == emulator-* ]] || ! grep -R -F -q \
      'Failed to get screenshot: Timed out while requesting screenshot' "$output"; then
    return "$result"
  fi
  mv "$output" "$smoke_dir/$name-driver-failure"
  mkdir -p "$output"
  echo 'XCTest screenshot service failed; restarting the simulator for one driver retry.'
  xcrun simctl shutdown "$device"
  xcrun simctl boot "$device"
  xcrun simctl bootstatus "$device" -b
  "$tool_dir/maestro/bin/maestro" --device "$device" test \
    --test-output-dir "$output" --debug-output "$output" "$@" "tests/$name.yaml"
}
repository_url=""
if [[ "$device" == emulator-* ]]; then
  apk="${NYORA_SMOKE_APK:-build/android-native/Nyora.apk}"
  if [[ ! -f "$apk" ]]; then apk="../native-review/Nyora.apk"; fi
  source_commit=$(python3 - "$apk" <<'PY'
import json,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    print(json.loads(apk.read("assets/nyora-sdk/manifest.json"))["provenance"]["sourceCommit"])
PY
)
  repository_url="${NYORA_SMOKE_REPOSITORY_URL:-https://raw.githubusercontent.com/Nyora-Manga/nyora-data-driven/$source_commit/catalogue.json}"
fi
run_flow guest-reading -e SOURCE_ID="${NYORA_SMOKE_SOURCE:-data:mangadex}" -e SOURCE_REPOSITORY_URL="$repository_url"

if [[ "$device" == emulator-* ]]; then
  wifi=$(adb -s "$device" shell settings get global wifi_on | tr -d '\r')
  data=$(adb -s "$device" shell settings get global mobile_data | tr -d '\r')
  restore_radios() {
    if [[ "$wifi" != 0 ]]; then adb -s "$device" shell svc wifi enable; fi
    if [[ "$data" != 0 ]]; then adb -s "$device" shell svc data enable; fi
  }
  adb -s "$device" shell svc wifi disable
  adb -s "$device" shell svc data disable
  for _ in {1..20}; do
    if adb -s "$device" shell dumpsys connectivity | grep -E 'Active default network: (none|null)' >/dev/null; then break; fi
    sleep 1
  done
  adb -s "$device" shell dumpsys connectivity | grep -E 'Active default network: (none|null)' >/dev/null
fi
run_flow downloaded-reading
