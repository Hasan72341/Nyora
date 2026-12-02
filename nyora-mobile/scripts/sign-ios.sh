#!/usr/bin/env bash
# Intended for a disposable GitHub macOS runner, after the unsigned device build and simulator smoke.
set -euo pipefail
mode=${NYORA_IOS_DISTRIBUTION:-$(node -p 'require("./distribution.json").ios')}
if [[ "$mode" == sideload ]]; then
  python3 scripts/package-ios-sideload.py build/device/Build/Products/Release-iphoneos/Nyora.app build/distribution/Nyora.ipa
  exit 0
fi
[[ "$mode" == apple-adhoc ]] || { echo 'Unsupported iOS distribution mode'; exit 1; }
: "${APPLE_P12_B64:?}" "${APPLE_P12_PASSWORD:?}" "${APPLE_PROFILE_B64:?}" "${RUNNER_TEMP:?}"
private_dir=$(mktemp -d "$RUNNER_TEMP/nyora-signing.XXXXXX")
keychain="$private_dir/nyora.keychain-db"
secret=$(openssl rand -hex 24)
profile_path=''
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  if [[ -n "$profile_path" ]]; then rm -f "$profile_path"; fi
  rm -rf "$private_dir"
}
trap cleanup EXIT
umask 077
printf %s "$APPLE_P12_B64" | base64 -D > "$private_dir/certificate.p12"
printf %s "$APPLE_PROFILE_B64" | base64 -D > "$private_dir/profile.mobileprovision"
security cms -D -i "$private_dir/profile.mobileprovision" > "$private_dir/profile.plist"
profile_uuid=$(/usr/libexec/PlistBuddy -c 'Print UUID' "$private_dir/profile.plist")
team=$(/usr/libexec/PlistBuddy -c 'Print TeamIdentifier:0' "$private_dir/profile.plist")
profile_name=$(/usr/libexec/PlistBuddy -c 'Print Name' "$private_dir/profile.plist")
bundle=xyz.nyora.reader.mobile
test "$(/usr/libexec/PlistBuddy -c 'Print Entitlements:application-identifier' "$private_dir/profile.plist")" = "$team.$bundle"
mkdir -p "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
profile_path="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles/$profile_uuid.mobileprovision"
cp "$private_dir/profile.mobileprovision" "$profile_path"
security create-keychain -p "$secret" "$keychain"
security unlock-keychain -p "$secret" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security import "$private_dir/certificate.p12" -k "$keychain" -P "$APPLE_P12_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$secret" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
export NYORA_TEAM="$team" NYORA_PROFILE="$profile_name"
ruby -rxcodeproj -e '
  project=Xcodeproj::Project.open("ios/Nyora.xcodeproj")
  target=project.targets.find { |t| t.name=="Nyora" } or abort "Missing app target"
  target.build_configurations.select { |c| c.name=="Release" }.each do |c|
    c.build_settings.merge!({"CODE_SIGN_STYLE"=>"Manual","DEVELOPMENT_TEAM"=>ENV.fetch("NYORA_TEAM"),
      "PROVISIONING_PROFILE_SPECIFIER"=>ENV.fetch("NYORA_PROFILE"),"CODE_SIGN_IDENTITY"=>"Apple Distribution"})
  end
  project.save'
python3 - "$private_dir/export.plist" "$team" "$bundle" "$profile_name" <<'PY'
import plistlib, sys
path,team,bundle,profile=sys.argv[1:]
with open(path,'wb') as output:
    plistlib.dump(dict(method='release-testing',signingStyle='manual',teamID=team,
                       provisioningProfiles={bundle:profile}),output)
PY
xcodebuild -workspace ios/Nyora.xcworkspace -scheme Nyora -configuration Release -destination 'generic/platform=iOS' -archivePath build/Nyora.xcarchive archive
xcodebuild -exportArchive -archivePath build/Nyora.xcarchive -exportPath build/distribution -exportOptionsPlist "$private_dir/export.plist"
test -s build/distribution/Nyora.ipa
