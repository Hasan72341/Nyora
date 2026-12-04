import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
function identity(appCommit, buildNumber) {
  if (!/^[a-f0-9]{40}$/.test(appCommit ?? '')) throw Error('Invalid app commit');
  if (!/^[1-9]\d*$/.test(String(buildNumber)) || Number(buildNumber) > 2147483647)
    throw Error('Invalid native build number');
}
function embeddedSdk(apk, sha) {
  if (!/^[a-f0-9]{64}$/.test(sha ?? '')) throw Error('Invalid SDK manifest digest');
  const bytes = execFileSync('unzip', ['-p', apk, 'assets/nyora-sdk/manifest.json'], { maxBuffer: 2_000_000 });
  if (digest(bytes) !== sha) throw Error('Embedded APK SDK manifest mismatch');
  const manifest = JSON.parse(bytes);
  if (manifest.sourceDistribution?.android === 'repository-link') {
    const names = execFileSync('unzip', ['-Z1', apk], {encoding:'utf8', maxBuffer:5_000_000}).split(/\r?\n/);
    if (names.some(name => /(?:^|\/)(catalogue|blocked-sources)\.json$/i.test(name)))
      throw Error('Android must not bundle source definitions');
    const policy = JSON.parse(execFileSync('unzip', ['-p', apk, 'assets/nyora/source-policy.json'], {encoding:'utf8'}));
    if (policy.schemaVersion !== 1 || policy.mode !== 'repository-link' || policy.bundledCatalogue !== false)
      throw Error('Invalid Android source activation policy');
  }
}
export function recordAndroidBuild({ dir, apk, lock, appCommit, buildNumber }) {
  identity(appCommit, buildNumber);
  const sdk = json(lock).manifestSha256;
  embeddedSdk(apk, sdk);
  const receipt = { schemaVersion: 1, appCommit, buildNumber: String(buildNumber),
    sdkManifestSha256: sdk, apkSha256: digest(readFileSync(apk)) };
  mkdirSync(dir, { recursive: true });
  copyFileSync(apk, join(dir, 'Nyora.apk'));
  copyFileSync(lock, join(dir, 'engine-sdk.lock.json'));
  writeFileSync(join(dir, 'build-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  return receipt;
}
export function verifyAndroidBuild({ dir, appCommit, buildNumber, sdkManifestSha256 }) {
  identity(appCommit, buildNumber);
  const receipt = json(join(dir, 'build-receipt.json'));
  if (receipt.schemaVersion !== 1 || receipt.appCommit !== appCommit) throw Error('Native app commit mismatch');
  if (receipt.buildNumber !== String(buildNumber)) throw Error('Native build number mismatch');
  const sha = json(join(dir, 'engine-sdk.lock.json')).manifestSha256;
  if (receipt.sdkManifestSha256 !== sha || (sdkManifestSha256 && sha !== sdkManifestSha256))
    throw Error('Native build SDK manifest mismatch');
  const apk = join(dir, 'Nyora.apk');
  if (digest(readFileSync(apk)) !== receipt.apkSha256) throw Error('Native APK checksum mismatch');
  embeddedSdk(apk, sha);
  return receipt;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, dir, apk, lock] = process.argv.slice(2);
  const base = { dir, appCommit: process.env.GITHUB_SHA, buildNumber: process.env.NYORA_BUILD_NUMBER };
  let receipt;
  if (command === 'record') receipt = recordAndroidBuild({ ...base, apk, lock });
  else if (command === 'verify') receipt = verifyAndroidBuild({ ...base,
    sdkManifestSha256: process.env.SDK_SHA || json('nyora-mobile/engine-sdk.lock.json').manifestSha256 });
  else throw Error('Expected record or verify');
  console.log(JSON.stringify(receipt));
}
