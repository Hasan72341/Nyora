#!/usr/bin/env bash
# Upload both signed artifacts to a draft, commit the tested SDK lock and then publish.
set -euo pipefail
: "${GITHUB_SHA:?}" "${GITHUB_REF_NAME:?}" "${GITHUB_RUN_ID:?}"
lock=nyora-mobile/engine-sdk.lock.json
sha=$(jq -er '.manifestSha256 | select(test("^[a-f0-9]{64}$"))' "$lock")
tag="mobile-app-$GITHUB_SHA-$sha"
for file in distribution/Nyora.{apk,aab,ipa}; do unzip -tq "$file" >/dev/null; done
cp "$lock" distribution/engine-sdk.lock.json
(cd distribution && sha256sum Nyora.apk Nyora.aab Nyora.ipa engine-sdk.lock.json > SHA256SUMS)
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
if ! gh release view "$tag" >/dev/null 2>&1; then
  {
    echo "App commit: $GITHUB_SHA"
    echo "SDK manifest: $sha"
    echo "Original workflow run: $GITHUB_RUN_ID"
    echo "iOS distribution: $(node -p 'require("./nyora-mobile/distribution.json").ios')"
    echo 'The sideload iOS variant requires the installer to re-sign it for the device.'
    cat distribution/SHA256SUMS
  } > "$dir/receipt"
  gh release create "$tag" --draft --target "$GITHUB_SHA" --title 'Nyora Mobile' --notes-file "$dir/receipt"
fi
node nyora-mobile/scripts/release-assets.mjs "$tag" "$dir" "$GITHUB_SHA" "$sha" "$lock"
receipt=nyora-mobile/release-receipt.json
inputs_commit=$(node --input-type=module -e 'import {appInputsCommit} from "./nyora-mobile/scripts/verification.mjs"; console.log(appInputsCommit())')
jq -n --arg sdk "$sha" --arg app "$GITHUB_SHA" --arg inputs "$inputs_commit" --arg tag "$tag" '{sdkSha256:$sdk,appCommit:$app,appInputsCommit:$inputs,tag:$tag}' > "$receipt"
git fetch origin "$GITHUB_REF_NAME"
head=$(git rev-parse FETCH_HEAD)
if [[ "$head" != "$GITHUB_SHA" ]]; then
  # A retry may see the exact lock-only commit this release already pushed.
  test "$(git rev-parse "$head^")" = "$GITHUB_SHA"
  test -z "$(git diff --name-only "$GITHUB_SHA" "$head" -- . ":(exclude)$lock" ":(exclude)$receipt")"
  git show "$head:$receipt" | cmp - "$receipt"
  git show "$head:$lock" | cmp - "$lock"
elif ! git diff --quiet -- "$lock" "$receipt" || ! git ls-files --error-unmatch "$lock" "$receipt" >/dev/null 2>&1; then
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    add "$lock" "$receipt"
  git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit -m "Lock Nyora Mobile to verified SDK $sha" -m "Built from $GITHUB_SHA in Actions run $GITHUB_RUN_ID."
  git push origin "HEAD:refs/heads/$GITHUB_REF_NAME"
fi
if [[ "$(gh release view "$tag" --json isDraft --jq .isDraft)" = true ]]; then
  gh release edit "$tag" --draft=false --latest=false
fi
