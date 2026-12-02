#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_KEYSTORE_B64:?}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_STORE_PASSWORD:?}" "${ANDROID_KEY_PASSWORD:?}" "${RUNNER_TEMP:?}"
umask 077
keystore=$(mktemp "$RUNNER_TEMP/nyora-signing.XXXXXX")
trap 'rm -f "$keystore"' EXIT
printf %s "$ANDROID_KEYSTORE_B64" | base64 --decode > "$keystore"
tools_dir=$(find "$ANDROID_HOME/build-tools" -maxdepth 2 -name apksigner | sort -V | tail -1)
mkdir -p build/distribution
"$tools_dir" sign --ks "$keystore" --ks-key-alias "$ANDROID_KEY_ALIAS" --ks-pass env:ANDROID_STORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD --out build/distribution/Nyora.apk android/app/build/outputs/apk/release/app-release.apk
"$tools_dir" verify --verbose build/distribution/Nyora.apk
