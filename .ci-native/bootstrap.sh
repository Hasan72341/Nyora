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
cd "$NYORA_HOST"
set +e
TZ=UTC ./gradlew jvmTest --tests com.nyora.ios.engine.FixtureReplayTest --no-daemon --info > "$OUT/fixture-utc.log" 2>&1
NYORA_UTC_RESULT=$?
cp -R build/test-results "$OUT/utc-results"
TZ=Asia/Kolkata JAVA_TOOL_OPTIONS=-Duser.timezone=Asia/Kolkata ./gradlew jvmTest --tests com.nyora.ios.engine.FixtureReplayTest --no-daemon --info > "$OUT/fixture-ist.log" 2>&1
NYORA_IST_RESULT=$?
cp -R build/test-results "$OUT/ist-results"
python3 - "$OUT" <<'REPORT'
import pathlib,sys,xml.etree.ElementTree as ET
root=pathlib.Path(sys.argv[1])
for zone in ('utc','ist'):
 for p in (root/(zone+'-results')).rglob('*.xml'):
  t=ET.parse(p).getroot()
  print(zone,p.name,{k:t.attrib.get(k) for k in ('tests','failures','errors')})
  for f in t.iter('failure'):print(f.attrib.get('message','')[:10000])
REPORT
printf 'UTC fixture exit: %s; IST fixture exit: %s\n' "$NYORA_UTC_RESULT" "$NYORA_IST_RESULT"
exit "$NYORA_IST_RESULT"
