#!/usr/bin/env bash
set -euo pipefail
export GRADLE_USER_HOME="$CACHE/gradle" KONAN_DATA_DIR="$CACHE/konan"
check_root=$PWD
host_root="$RUNNER_TEMP/nyora-shared-datadriven"
git clone --no-checkout "$check_root/.ci-native/host.bundle" "$host_root"
git -C "$host_root" checkout --detach 10541ad40174c5d2d9c321e33a1fd8af621e6b9e
git clone --no-checkout "$check_root/.ci-native/sources.bundle" "$host_root/data"
git -C "$host_root/data" checkout --detach a5640d5475897bc99d5797d51c410005aad7cf50
if [[ "$(uname)" == Darwin ]]; then export JAVA_HOME=$(/usr/libexec/java_home -v 17); else export JAVA_HOME=$JAVA_HOME_17_X64; fi
export PATH="$JAVA_HOME/bin:$PATH"
trap 'mkdir -p "$OUT/native-test-results"; cp -R "$host_root/build/test-results" "$OUT/native-test-results/host" 2>/dev/null || true; cp -R "$RUNNER_TEMP/compiler/nyora-engine/mobile/android/build/test-results" "$OUT/native-test-results/android" 2>/dev/null || true' EXIT
if [[ "$1" == host-forms ]]; then
 cd "$host_root"
 TZ=Asia/Kolkata JAVA_TOOL_OPTIONS=-Duser.timezone=Asia/Kolkata ./gradlew jvmTest --tests '*DeviceFormTest' --no-daemon --console=plain -Dorg.gradle.jvmargs=-Xmx4g -Dkotlin.daemon.jvm.options=-Xmx3g
else
 git fetch "$check_root/.ci-native/compiler.bundle" refs/codex-bundle/compiler-final
 git worktree add --detach "$RUNNER_TEMP/compiler" 7d74cf0faadd893646214cdcc9eeb607af78ccdb
 cd "$RUNNER_TEMP/compiler"
 node nyora-engine/bin/nyora-engine.mjs mobile build "$1" --host "$host_root" --out "$OUT/native"
fi
