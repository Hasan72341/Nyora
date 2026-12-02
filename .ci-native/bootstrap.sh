#!/usr/bin/env bash
set -euo pipefail
export GRADLE_USER_HOME="$CACHE/gradle"
export KONAN_DATA_DIR="$CACHE/konan"
NYORA_CHECK_ROOT="$PWD"
NYORA_HOST="$RUNNER_TEMP/nyora-shared-datadriven"
git clone --no-checkout "$NYORA_CHECK_ROOT/.ci-native/host.bundle" "$NYORA_HOST"
git -C "$NYORA_HOST" checkout --detach 0cdaabb
git clone --no-checkout "$NYORA_CHECK_ROOT/.ci-native/sources.bundle" "$NYORA_HOST/data"
git -C "$NYORA_HOST/data" checkout --detach 8bfb07b
if [[ "$(uname)" == Darwin ]]; then
  export NYORA_JDK_DIR="$(/usr/libexec/java_home -v 17)"
else
  export NYORA_JDK_DIR="$JAVA_HOME_17_X64"
fi
export JAVA_HOME="$NYORA_JDK_DIR"
node nyora-engine/bin/nyora-engine.mjs mobile build "$1" --host "$NYORA_HOST" --out "$OUT/native"
