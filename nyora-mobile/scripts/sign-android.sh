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
bundle=$(mktemp "$RUNNER_TEMP/nyora-bundle.XXXXXX")
trap 'rm -f "$keystore" "$bundle"' EXIT
# Gradle's generated release configuration can contain a debug JAR signer.
# Remove those signatures before adding exactly the persistent upload signer.
python3 - android/app/build/outputs/bundle/release/app-release.aab "$bundle" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as src, zipfile.ZipFile(sys.argv[2],'w') as out:
    for entry in src.infolist():
        name=entry.filename.upper()
        if name == 'META-INF/MANIFEST.MF' or (name.startswith('META-INF/') and name.endswith(('.SF','.RSA','.DSA','.EC'))):
            continue
        out.writestr(entry,src.read(entry))
PY
jarsigner -keystore "$keystore" -storepass:env ANDROID_STORE_PASSWORD -keypass:env ANDROID_KEY_PASSWORD \
  -sigalg SHA256withRSA -digestalg SHA-256 -signedjar build/distribution/Nyora.aab "$bundle" "$ANDROID_KEY_ALIAS"
jarsigner -verify -strict -keystore "$keystore" -storepass:env ANDROID_STORE_PASSWORD \
  build/distribution/Nyora.aab "$ANDROID_KEY_ALIAS"
