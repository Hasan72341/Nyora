#!/usr/bin/env bash
set -euo pipefail
export JAVA_HOME=$JAVA_HOME_17_X64 CI=1 MAESTRO_CLI_NO_ANALYTICS=1
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
mkdir -p "$OUT/native-app"
emulator_pid='' http_pid=''
run_bound() {
  python3 - "$@" <<'PY'
import subprocess,sys
try: raise SystemExit(subprocess.run(sys.argv[2:],timeout=int(sys.argv[1])).returncode)
except subprocess.TimeoutExpired:
    print('Timed out:',sys.argv[2:],flush=True)
    raise SystemExit(124)
PY
}
finish() {
  cp -R nyora-mobile/build/smoke "$OUT/native-app/" 2>/dev/null || true
  cp -R "$HOME/.maestro/tests" "$OUT/native-app/maestro-debug" 2>/dev/null || true
  run_bound 10 adb logcat -d > "$OUT/native-app/android-logcat.txt" 2>/dev/null || true
  if [[ -n "$emulator_pid" ]]; then kill "$emulator_pid" 2>/dev/null || true; fi
  if [[ -n "$http_pid" ]]; then kill "$http_pid" 2>/dev/null || true; fi
}
trap finish EXIT
python3 - <<'PY'
import json,hashlib,pathlib,zipfile
root=pathlib.Path('.ci-apk');receipt=json.loads((root/'receipt.json').read_text())
for name,expected in receipt['artifacts'].items():
    path=root/name
    if not path.exists():
        with path.open('wb') as output:
            for part in receipt['chunks'][name]:output.write((root/part).read_bytes())
    assert hashlib.sha256(path.read_bytes()).hexdigest()==expected
    with zipfile.ZipFile(path) as z:
        names=[n for n in z.namelist() if n.endswith('.json') and 'nyora' in n.lower() and 'manifest' in n.lower()]
        assert len(names)==1,names
        assert hashlib.sha256(z.read(names[0])).hexdigest()==receipt['sdkManifestSha256']
print('Exact previously compiled APKs and embedded paired SDK verified:',receipt)
PY
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends libpulse0
if [[ ! -x "$ANDROID_HOME/emulator/emulator" ]]; then "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" emulator; fi
set +o pipefail
yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null
set -o pipefail
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" 'system-images;android-35;default;x86_64'
env LD_LIBRARY_PATH="$ANDROID_HOME/emulator/lib64:$ANDROID_HOME/emulator/lib64/qt/lib" ldd "$ANDROID_HOME/emulator/qemu/linux-x86_64/qemu-system-x86_64" > "$OUT/native-app/emulator-libraries.txt"
if grep 'not found' "$OUT/native-app/emulator-libraries.txt"; then exit 1; fi
sudo chmod 666 /dev/kvm
export ANDROID_AVD_HOME="$RUNNER_TEMP/nyora-avd" ANDROID_USER_HOME="$RUNNER_TEMP/nyora-android-user"
mkdir -p "$ANDROID_AVD_HOME" "$ANDROID_USER_HOME"
echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd --force --name NyoraCI --path "$ANDROID_AVD_HOME/NyoraCI.avd" --package 'system-images;android-35;default;x86_64' --device pixel_7
find "$ANDROID_AVD_HOME" -maxdepth 2 -name '*.ini' -print
emulator -list-avds
emulator -version
emulator -avd NyoraCI -no-window -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect -memory 2048 -cores 2 > "$OUT/native-app/emulator.log" 2>&1 &
emulator_pid=$!
run_bound 240 adb wait-for-device
for n in {1..120}; do [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]] && break; sleep 2; done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb shell input keyevent 82
python3 -m http.server 17892 --bind 0.0.0.0 --directory nyora-mobile/assets > "$OUT/native-app/http-server.log" 2>&1 &
http_pid=$!
adb install .ci-apk/Nyora-verification.apk
tool_dir="$RUNNER_TEMP/nyora-maestro"
mkdir -p "$tool_dir"
curl --fail --location --retry 3 --silent --show-error https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.10.0/maestro.zip -o "$tool_dir/maestro.zip"
(cd "$tool_dir" && echo '29b675e10cc12080e445e9bfb2e2b4e4dfb9c0f2e30d5884120d258b5e1cd991  maestro.zip' | shasum -a 256 -c - && unzip -qo maestro.zip)
mkdir -p nyora-mobile/build/smoke/http-image
(cd nyora-mobile && run_bound 180 "$tool_dir/maestro/bin/maestro" --device "$(adb get-serialno)" test --test-output-dir "$PWD/build/smoke/http-image" --debug-output "$PWD/build/smoke/http-image" tests/http-image.yaml)
grep -E '"GET /icon.png HTTP/[0-9.]+" 200' "$OUT/native-app/http-server.log"
echo 'Native HTTP PNG decoding passed against the exact original APK and paired SDK.'
