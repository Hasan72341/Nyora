#!/usr/bin/env bash
set -euo pipefail
device=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; runtimes=json.load(sys.stdin)["devices"]; print(next(d["udid"] for key in reversed(sorted(runtimes)) for d in runtimes[key] if ".iOS-" in key and d["name"].startswith("iPhone")))')
mkdir -p build/logs
# Compile before booting so the simulator and compiler do not compete for runner memory.
xcodebuild -workspace ios/Nyora.xcworkspace -scheme Nyora -configuration Release -destination "id=$device" -derivedDataPath build/simulator -jobs 3 CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES build 2>&1 | tee build/logs/ios-simulator.log
xcrun simctl boot "$device" || xcrun simctl bootstatus "$device" -b
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" build/simulator/Build/Products/Release-iphonesimulator/Nyora.app
bash scripts/maestro.sh "$device"
