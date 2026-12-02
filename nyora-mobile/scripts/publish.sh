#!/usr/bin/env bash
# Upload both signed artifacts to a draft, commit the tested SDK lock and then publish.
set -euo pipefail
: "${GITHUB_SHA:?}" "${GITHUB_REF_NAME:?}" "${GITHUB_RUN_ID:?}"
lock=nyora-mobile/engine-sdk.lock.json
sha=$(jq -er '.manifestSha256 | select(test("^[a-f0-9]{64}$"))' "$lock")
tag="mobile-app-$GITHUB_SHA-$sha"
for file in distribution/Nyora.{apk,ipa}; do unzip -tq "$file" >/dev/null; done
cp "$lock" distribution/engine-sdk.lock.json
(cd distribution && sha256sum Nyora.apk Nyora.ipa engine-sdk.lock.json > SHA256SUMS)
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
if ! gh release view "$tag" >/dev/null 2>&1; then
  {
    echo "App commit: $GITHUB_SHA"
    echo "SDK manifest: $sha"
    echo "Original workflow run: $GITHUB_RUN_ID"
    cat distribution/SHA256SUMS
  } > "$dir/receipt"
  gh release create "$tag" --draft --target "$GITHUB_SHA" --title 'Nyora Mobile' --notes-file "$dir/receipt"
fi
gh release view "$tag" --json body --jq .body > "$dir/receipt"
grep -Fxq "App commit: $GITHUB_SHA" "$dir/receipt"
grep -Fxq "SDK manifest: $sha" "$dir/receipt"
run=$(awk '/^Original workflow run: [0-9]+$/ {print $4}' "$dir/receipt")
[[ "$run" =~ ^[0-9]+$ ]]
# Signing bytes can vary on a retry. Recover the checksummed originals from the
# recorded workflow and only fill missing draft assets.
mkdir "$dir/artifacts" "$dir/uploaded"
gh release view "$tag" --json assets --jq '.assets[].name' > "$dir/names"
draft=$(gh release view "$tag" --json isDraft --jq .isDraft)
for name in Nyora.apk Nyora.ipa engine-sdk.lock.json; do
  if grep -Fxq "$name" "$dir/names"; then
    gh release download "$tag" --pattern "$name" --dir "$dir/artifacts"
  else
    [[ "$draft" = true ]]
    case "$name" in
      Nyora.apk) artifact=signed-android ;;
      Nyora.ipa) artifact=signed-ios ;;
      engine-sdk.lock.json) artifact=verified-app-sdk-lock ;;
    esac
    gh run download "$run" --name "$artifact" --dir "$dir/artifacts"
  fi
done
(cd "$dir/artifacts" && sha256sum Nyora.apk Nyora.ipa engine-sdk.lock.json > SHA256SUMS)
while read -r line; do grep -Fxq "$line" "$dir/receipt"; done < "$dir/artifacts/SHA256SUMS"
cmp "$dir/artifacts/engine-sdk.lock.json" "$lock"
for name in Nyora.apk Nyora.ipa engine-sdk.lock.json SHA256SUMS; do
  if ! grep -Fxq "$name" "$dir/names"; then
    [[ "$draft" = true ]]
    gh release upload "$tag" "$dir/artifacts/$name"
  elif [[ "$name" = SHA256SUMS ]]; then
    gh release download "$tag" --pattern "$name" --dir "$dir/uploaded"
    cmp "$dir/uploaded/$name" "$dir/artifacts/$name"
  fi
done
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
