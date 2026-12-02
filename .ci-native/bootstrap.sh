#!/usr/bin/env bash
set -euo pipefail
export GRADLE_USER_HOME="$CACHE/gradle"
export KONAN_DATA_DIR="$CACHE/konan"
NYORA_CHECK_ROOT="$PWD"
NYORA_HOST="$RUNNER_TEMP/nyora-shared-datadriven"
git clone --no-checkout "$NYORA_CHECK_ROOT/.ci-native/host.bundle" "$NYORA_HOST"
git -C "$NYORA_HOST" checkout --detach 451073873d698c5f157f3c5423b1ddae52380ae2
git clone --no-checkout "$NYORA_CHECK_ROOT/.ci-native/sources.bundle" "$NYORA_HOST/data"
git -C "$NYORA_HOST/data" checkout --detach a5640d5475897bc99d5797d51c410005aad7cf50
if [[ "$(uname)" == Darwin ]]; then
  export NYORA_JDK_DIR="$(/usr/libexec/java_home -v 17)"
else
  export NYORA_JDK_DIR="$JAVA_HOME_17_X64"
fi
export JAVA_HOME="$NYORA_JDK_DIR"
git fetch "$NYORA_CHECK_ROOT/.ci-native/compiler.bundle" HEAD
git worktree add --detach "$RUNNER_TEMP/compiler" 6bca48eb4c24ec2473b3a3b37e867cb35f65e35f
cd "$RUNNER_TEMP/compiler"
NYORA_CHECK_ROOT="$PWD"
if [[ "$1" == android ]]; then
  "$NYORA_HOST/gradlew" -p nyora-engine/mobile/android -Phost="$NYORA_HOST" tasks --all --console=plain > "$OUT/gradle-tasks.txt"
  grep -i -E 'unitTest|hostTest|^test|^check' "$OUT/gradle-tasks.txt"
  grep -q '^testDebugUnitTest ' "$OUT/gradle-tasks.txt"
fi
trap 'mkdir -p "$OUT/native-test-results"; cp -R "$NYORA_HOST/build/test-results" "$OUT/native-test-results/host" 2>/dev/null || true; cp -R "$NYORA_CHECK_ROOT/nyora-engine/mobile/android/build/test-results" "$OUT/native-test-results/android" 2>/dev/null || true' EXIT
if [[ "$1" == ios ]]; then
  git -C "$NYORA_HOST" checkout --detach 81e829b
  set +e
  (cd "$NYORA_HOST" && TZ=Asia/Kolkata JAVA_TOOL_OPTIONS=-Duser.timezone=Asia/Kolkata ./gradlew jvmTest --tests com.nyora.ios.engine.PageRequestTest --no-daemon --console=plain -Dorg.gradle.jvmargs=-Xmx4g -Dkotlin.daemon.jvm.options=-Xmx3g) > "$OUT/page-request-red.log" 2>&1
  NYORA_RED_RESULT=$?
  set -e
  cp -R "$NYORA_HOST/build/test-results" "$OUT/page-request-red-results"
  if [[ "$NYORA_RED_RESULT" == 0 ]]; then echo 'Page request regression unexpectedly passed on the old dispatcher'; exit 1; fi
  python3 - "$OUT/page-request-red-results" <<'REPORT'
import pathlib,sys,xml.etree.ElementTree as ET
files=list(pathlib.Path(sys.argv[1]).rglob('*PageRequestTest.xml'))
assert files,'Missing PageRequestTest RED report'
for f in files:
 t=ET.parse(f).getroot();print('Page request RED:',t.attrib)
 assert int(t.attrib.get('failures','0'))>0
 for e in t.iter('failure'):print(e.attrib.get('message','')[:3000])
REPORT
  git -C "$NYORA_HOST" checkout --detach 451073873d698c5f157f3c5423b1ddae52380ae2
fi
node nyora-engine/bin/nyora-engine.mjs mobile build "$1" --host "$NYORA_HOST" --out "$OUT/native"