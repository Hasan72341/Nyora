#!/usr/bin/env bash
set -euo pipefail
export JAVA_HOME=$(/usr/libexec/java_home -v 17) CI=1 MAESTRO_CLI_NO_ANALYTICS=1
export PATH="$JAVA_HOME/bin:$PATH"
mkdir -p "$OUT/native-app"
http_pid=''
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
  if [[ -n "$http_pid" ]]; then kill "$http_pid" 2>/dev/null || true; fi
}
trap finish EXIT
python3 - <<'PY'
import json,hashlib,pathlib,zipfile
r=json.loads(pathlib.Path('.ci-ios/receipt.json').read_text());p=pathlib.Path('.ci-ios/Nyora-simulator-verification.zip')
assert hashlib.sha256(p.read_bytes()).hexdigest()==r['artifactSha256']
with zipfile.ZipFile(p) as z:
    names=[n for n in z.namelist() if n.endswith('/manifest.json') and 'NyoraMobileEngine' in n]
    assert len(names)==1,names
    assert hashlib.sha256(z.read(names[0])).hexdigest()==r['sdkManifestSha256']
print('Exact prebuilt simulator app and embedded paired SDK verified:',r)
PY
ditto -x -k .ci-ios/Nyora-simulator-verification.zip "$RUNNER_TEMP/nyora-simulator"
app="$RUNNER_TEMP/nyora-simulator/Nyora.app"
python3 nyora-mobile/tests/compiled-network.py "$app"
printf '127.0.0.1 nyora-http-ci.test\n' | sudo tee -a /etc/hosts >/dev/null
device=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; r=json.load(sys.stdin)["devices"];print(next(d["udid"] for key in reversed(sorted(r)) for d in r[key] if ".iOS-" in key and d["name"].startswith("iPhone")))')
xcrun simctl boot "$device" || true
run_bound 240 xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
python3 -m http.server 17892 --bind 0.0.0.0 --directory nyora-mobile/assets > "$OUT/native-app/http-server.log" 2>&1 &
http_pid=$!
for n in {1..20}; do curl --fail --silent --head http://127.0.0.1:17892/icon.png >/dev/null && break; sleep 1; done
(cd nyora-mobile && run_bound 900 bash scripts/maestro.sh "$device")
(cd nyora-mobile/build/smoke && run_bound 180 "$RUNNER_TEMP/nyora-maestro/maestro/bin/maestro" --device "$device" test --test-output-dir "$PWD/http-image" --debug-output "$PWD/http-image" ../../tests/http-image.yaml)
grep -E '"GET /icon.png HTTP/[0-9.]+" 200' "$OUT/native-app/http-server.log"
echo 'Native source reading, downloaded-page relaunch and real HTTP image decode passed.'
