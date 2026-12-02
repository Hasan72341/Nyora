// Reconcile the committed app lock and the release receipt only after both signed binaries exist.
import { originalManifestDigest } from '../../nyora-engine/lib/mobile-publish.mjs';
export const verificationContext = (sha) => 'nyora/mobile/verified/' + sha;
export function nextBuild({
  publishedSdk,
  active,
  sdkBody,
  sha,
  url,
  lock,
  receipt,
  appRelease,
  signingReady,
  verification,
  appCommit,
}) {
  if (active) return 'wait';
  if (!publishedSdk) return 'sdk';
  originalManifestDigest(sdkBody, sha);
  const verified =
    verification?.sha === appCommit &&
    verification?.statuses?.find((row) => row.context === verificationContext(sha))?.state === 'success';
  const pending = verified && signingReady === false ? 'verified' : 'app';
  if (
    lock?.manifestSha256 !== sha ||
    lock?.manifestUrl !== url ||
    receipt?.sdkSha256 !== sha ||
    receipt?.appInputsCommit !== appCommit
  )
    return pending;
  const tag = 'mobile-app-' + receipt.appCommit + '-' + sha;
  const names = new Set(appRelease?.assets?.map((asset) => asset.name) ?? []);
  return /^[0-9a-f]{40}$/.test(receipt.appCommit) &&
    receipt.tag === tag &&
    appRelease?.tagName === tag &&
    appRelease.isDraft === false &&
    ['Nyora.apk', 'Nyora.aab', 'Nyora.ipa', 'engine-sdk.lock.json', 'SHA256SUMS'].every((name) => names.has(name))
    ? 'done'
    : pending;
}
