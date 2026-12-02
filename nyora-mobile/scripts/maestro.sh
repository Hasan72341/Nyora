#!/usr/bin/env bash
set -euo pipefail
tool_dir="${RUNNER_TEMP:?}/nyora-maestro"
mkdir -p "$tool_dir"
curl --fail --location --retry 3 --silent --show-error https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.10.0/maestro.zip -o "$tool_dir/maestro.zip"
(cd "$tool_dir" && echo '29b675e10cc12080e445e9bfb2e2b4e4dfb9c0f2e30d5884120d258b5e1cd991  maestro.zip' | shasum -a 256 -c - && unzip -qo maestro.zip)
mkdir -p build/smoke
cd build/smoke
"$tool_dir/maestro/bin/maestro" --device "$1" test -e SOURCE_ID="${NYORA_SMOKE_SOURCE:-data:mangadex}" ../../tests/guest-reading.yaml
