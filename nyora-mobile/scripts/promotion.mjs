// Reconcile the committed app lock and the release receipt only after both signed binaries exist.
export function nextBuild({ publishedSdk, active, sha, url, lock, receipt, appRelease }) {
  if (active) return 'wait';
  if (!publishedSdk) return 'sdk';
  if (lock?.manifestSha256 !== sha || lock?.manifestUrl !== url || receipt?.sdkSha256 !== sha)
    return 'app';
  const tag = 'mobile-app-' + receipt.appCommit + '-' + sha;
  const names = new Set(appRelease?.assets?.map((asset) => asset.name) ?? []);
  return /^[0-9a-f]{40}$/.test(receipt.appCommit) &&
    receipt.tag === tag &&
    appRelease?.tagName === tag &&
    appRelease.isDraft === false &&
    ['Nyora.apk', 'Nyora.ipa', 'engine-sdk.lock.json', 'SHA256SUMS'].every((name) => names.has(name))
    ? 'done'
    : 'app';
}
