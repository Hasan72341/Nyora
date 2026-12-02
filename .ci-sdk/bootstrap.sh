#!/usr/bin/env bash
set -euo pipefail
platform=${1:?android or ios}
origin=$PWD
emulator_pid=''
http_pid=''
mkdir -p "$OUT/native-app"
run_bound() {
  python3 - "$@" <<'PY'
import subprocess,sys
try:
    raise SystemExit(subprocess.run(sys.argv[2:],timeout=int(sys.argv[1])).returncode)
except subprocess.TimeoutExpired:
    print('Timed out:',sys.argv[2:],flush=True)
    raise SystemExit(124)
PY
}
copy_outputs() {
  cp nyora-mobile/engine-sdk.lock.json "$OUT/native-app/" 2>/dev/null || true
  cp -R nyora-mobile/build/smoke "$OUT/native-app/" 2>/dev/null || true
  cp -R "$HOME/.maestro/tests" "$OUT/native-app/maestro-debug" 2>/dev/null || true
  if [[ "$platform" == ios ]]; then
    cp nyora-mobile/ios/Podfile.lock "$OUT/native-app/" 2>/dev/null || true
  else
    run_bound 10 adb logcat -d > "$OUT/native-app/android-logcat.txt" 2>/dev/null || true
    cp "$RUNNER_TEMP/nyora-emulator.log" "$OUT/native-app/" 2>/dev/null || true
    if [[ -n "$emulator_pid" ]]; then kill "$emulator_pid" 2>/dev/null || true; fi
  fi
  if [[ -n "$http_pid" ]]; then kill "$http_pid" 2>/dev/null || true; fi
  if [[ -f "$RUNNER_TEMP/nyora-shipping-entry.js" ]]; then cp "$RUNNER_TEMP/nyora-shipping-entry.js" nyora-mobile/index.js; fi
}
trap copy_outputs EXIT
export CI=1 MAESTRO_CLI_NO_ANALYTICS=1
npm ci --no-audit --no-fund
export SDK_TAG=$(node -e 'const m=require("./.ci-sdk/manifest.json");console.log("mobile-sdk-"+[m.provenance.sourceCommit,m.provenance.hostCommit,m.provenance.compilerCommit].join("-"))')
export SDK_SHA=$(node -p 'require("./.ci-sdk/engine-sdk.lock.json").manifestSha256')
export GITHUB_REPOSITORY=Hasan72341/Nyora SDK_CANDIDATE="$origin/.ci-sdk"
if [[ "$platform" == android ]]; then export JAVA_HOME=$JAVA_HOME_17_X64; else export JAVA_HOME=$(/usr/libexec/java_home -v 17); fi
export PATH="$JAVA_HOME/bin:$PATH"
npm run bootstrap -w nyora-mobile
npm run prebuild -w nyora-mobile -- --platform "$platform"
cp nyora-mobile/index.js "$RUNNER_TEMP/nyora-shipping-entry.js"
python3 -m http.server 17892 --bind 0.0.0.0 --directory nyora-mobile/assets > "$OUT/native-app/http-server.log" 2>&1 &
http_pid=$!
for n in {1..20}; do curl --fail --silent --head http://127.0.0.1:17892/icon.png >/dev/null && break; sleep 1; done
if [[ "$platform" == android ]]; then
  export GRADLE_USER_HOME="$CACHE/app-gradle"
  mkdir -p "$GRADLE_USER_HOME"
  printf '\norg.gradle.jvmargs=-Xmx5g -XX:MaxMetaspaceSize=1g\norg.gradle.workers.max=3\n' >> nyora-mobile/android/gradle.properties
  set +o pipefail
  yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null
  set -o pipefail
  "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" 'platforms;android-37.0' 'build-tools;37.0.0'
  (cd nyora-mobile/android && ./gradlew :app:assembleRelease --stacktrace)
  apk=nyora-mobile/android/app/build/outputs/apk/release/app-release.apk
  python3 nyora-mobile/tests/compiled-network.py "$apk" --aapt2 "$ANDROID_HOME/build-tools/37.0.0/aapt2"
  cp "$apk" "$OUT/native-app/Nyora.apk"
  export EXPO_PUBLIC_NYORA_HTTP_PROBE_URL=http://10.0.2.2:17892/icon.png
  printf "import './tests/http-image-probe';\n" > nyora-mobile/index.js
  (cd nyora-mobile/android && ./gradlew :app:assembleRelease --stacktrace)
  cp "$apk" "$OUT/native-app/Nyora-verification.apk"
  sudo apt-get update -qq
  sudo apt-get install -y --no-install-recommends libpulse0
  if [[ ! -x "$ANDROID_HOME/emulator/emulator" ]]; then "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" emulator; fi
  "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" 'system-images;android-35;default;x86_64'
  sudo chmod 666 /dev/kvm
  export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
  echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd --force --name NyoraCI --package 'system-images;android-35;default;x86_64' --device pixel_7
  emulator -version
  emulator -avd NyoraCI -no-window -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect -memory 2048 -cores 2 > "$RUNNER_TEMP/nyora-emulator.log" 2>&1 &
  emulator_pid=$!
  run_bound 240 adb wait-for-device
  for n in {1..120}; do
    [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]] && break
    sleep 2
  done
  [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
  adb shell settings put global window_animation_scale 0
  adb shell settings put global transition_animation_scale 0
  adb shell settings put global animator_duration_scale 0
  adb shell input keyevent 82
  adb install "$apk"
  (cd nyora-mobile && run_bound 900 bash scripts/maestro.sh "$(adb get-serialno)")
  for n in {1..20}; do
    adb shell dumpsys connectivity | grep -E 'Active default network: [0-9]+' >/dev/null && break
    sleep 1
  done
  adb shell dumpsys connectivity | grep -E 'Active default network: [0-9]+' >/dev/null
  (cd nyora-mobile/build/smoke && run_bound 180 "$RUNNER_TEMP/nyora-maestro/maestro/bin/maestro" --device "$(adb get-serialno)" test ../../tests/http-image.yaml)
else
  xcodebuild -version
  printf '127.0.0.1 nyora-http-ci.test\n' | sudo tee -a /etc/hosts >/dev/null
  (cd nyora-mobile/ios && pod install)
  (cd nyora-mobile && xcodebuild -workspace ios/Nyora.xcworkspace -scheme Nyora -configuration Release -destination 'generic/platform=iOS' -derivedDataPath build/device CODE_SIGNING_ALLOWED=NO build)
  device_app=nyora-mobile/build/device/Build/Products/Release-iphoneos/Nyora.app
  python3 nyora-mobile/tests/compiled-network.py "$device_app"
  ditto -c -k --sequesterRsrc --keepParent "$device_app" "$OUT/native-app/Nyora-device.zip"
  export EXPO_PUBLIC_NYORA_HTTP_PROBE_URL=http://nyora-http-ci.test:17892/icon.png
  printf "import './tests/http-image-probe';\n" > nyora-mobile/index.js
  device=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; r=json.load(sys.stdin)["devices"];print(next(d["udid"] for key in reversed(sorted(r)) for d in r[key] if ".iOS-" in key and d["name"].startswith("iPhone")))')
  xcrun simctl boot "$device" || true
  run_bound 240 xcrun simctl bootstatus "$device" -b
  (cd nyora-mobile && xcodebuild -workspace ios/Nyora.xcworkspace -scheme Nyora -configuration Release -destination "id=$device" -derivedDataPath build/simulator CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES build)
  simulator_app=nyora-mobile/build/simulator/Build/Products/Release-iphonesimulator/Nyora.app
  python3 nyora-mobile/tests/compiled-network.py "$simulator_app"
  ditto -c -k --sequesterRsrc --keepParent "$simulator_app" "$OUT/native-app/Nyora-simulator-verification.zip"
  xcrun simctl install "$device" "$simulator_app"
  (cd nyora-mobile && run_bound 900 bash scripts/maestro.sh "$device")
  (cd nyora-mobile/build/smoke && run_bound 180 "$RUNNER_TEMP/nyora-maestro/maestro/bin/maestro" --device "$device" test ../../tests/http-image.yaml)
  cp "$RUNNER_TEMP/nyora-shipping-entry.js" nyora-mobile/index.js
  unset EXPO_PUBLIC_NYORA_HTTP_PROBE_URL
  (cd nyora-mobile && xcodebuild -workspace ios/Nyora.xcworkspace -scheme Nyora -configuration Release -destination "id=$device" -derivedDataPath build/simulator CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES build)
  python3 nyora-mobile/tests/compiled-network.py "$simulator_app"
  ditto -c -k --sequesterRsrc --keepParent "$simulator_app" "$OUT/native-app/Nyora-simulator.zip"
fi
grep -E '"GET /icon.png HTTP/[0-9.]+" 200' "$OUT/native-app/http-server.log"
echo 'Native HTTP image decode, real source reading, and persisted downloaded reading passed.'
