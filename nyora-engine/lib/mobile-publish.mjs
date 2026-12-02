import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { assertReleasePins, installSdk, sha256 } from './mobile-sdk.mjs';

const assetNames = ['manifest.json', 'engine-sdk.lock.json', 'NyoraEngine.xcframework.zip', 'nyora-engine.aar'];
const gh = args => execFileSync('gh', args, {encoding: 'utf8'});
const readJson = path => JSON.parse(readFileSync(path));

// Published assets are immutable. Draft recovery only fills missing names after checking existing bytes.
export function missingAssets(candidate, uploaded) {
  for (const name of readdirSync(uploaded)) {
    if (!assetNames.includes(name) || sha256(readFileSync(join(candidate, name))) !== sha256(readFileSync(join(uploaded, name)))) {
      throw Error('Conflicting release asset: ' + name);
    }
  }
  return assetNames.filter(name => !existsSync(join(uploaded, name)));
}

function getOriginal(id, dir, temp) {
  const file = join(temp, 'original.zip');
  const fd = openSync(file, 'wx');
  try {
    execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/artifacts/${id}/zip`], {stdio:['ignore', fd, 'inherit']});
  } finally { closeSync(fd); }
  execFileSync('python3', ['-c', [
    'import sys,shutil,pathlib,zipfile',
    'file,folder,*names=sys.argv[1:]',
    'with zipfile.ZipFile(file) as z:',
    ' if sorted(z.namelist()) != sorted(names): raise ValueError("Unexpected release archive contents")',
    ' for name in names:',
    '  with z.open(name) as src, (pathlib.Path(folder)/name).open("xb") as dest: shutil.copyfileobj(src,dest)',
  ].join('\n'), file, dir, ...assetNames]);
}

async function verify(dir, temp, pins, tag) {
  const lock = readJson(join(dir, 'engine-sdk.lock.json'));
  const manifest = readJson(join(dir, 'manifest.json'));
  assertReleasePins(manifest.provenance, pins);
  const url = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/releases/download/${tag}/manifest.json`;
  if (lock.manifestUrl !== url) throw Error('Release lock points at another tag');
  await installSdk({...lock, manifestUrl: pathToFileURL(join(dir, 'manifest.json')).href}, join(temp, 'vendor'));
  return lock.manifestSha256;
}
export function originalManifestDigest(body, observed) {
  const receipts=[...String(body ?? '').matchAll(/^Manifest SHA-256: ([0-9a-f]{64})$/gm)];
  if (receipts.length !== 1) throw Error('Release has no unambiguous original manifest receipt');
  const sha=receipts[0][1];
  if (observed !== undefined && observed !== sha) throw Error('Published manifest digest differs from its original release receipt');
  return sha;
}
export async function publishSdk({candidate, tag, artifactId, pins}) {
  if (tag !== `mobile-sdk-${pins.sourceCommit}-${pins.hostCommit}-${pins.compilerCommit}` || !/^\d+$/.test(artifactId)) throw Error('Invalid release identity');
  const temp = mkdtempSync(join(tmpdir(), 'nyora-release-'));
  try {
    const candidateSha = await verify(candidate, temp, pins, tag);
    const inspect = () => JSON.parse(gh(['release','view',tag,'--json','body,isDraft,assets']));
    let release;
    try { release = inspect(); }
    catch {
      const notes = `Verified mobile engine SDK.\n\nOriginal build artifact: ${artifactId}\nManifest SHA-256: ${candidateSha}`;
      gh(['release','create',tag,'--draft','--target',pins.compilerCommit,'--title','Nyora mobile engine SDK','--notes',notes]);
      release = inspect();
    }
    const uploaded = join(temp, 'uploaded');
    mkdirSync(uploaded);
    const originalSha = originalManifestDigest(release.body);
    if (!release.isDraft) {
      gh(['release','download',tag,'--dir',uploaded]);
      if (assetNames.some(name => !existsSync(join(uploaded, name))) || readdirSync(uploaded).length !== assetNames.length) throw Error('Incomplete published release');
      const observed = await verify(uploaded, temp, pins, tag);
      return originalManifestDigest(release.body, observed);
    }
    const originalId = release.body.match(/^Original build artifact: (\d+)$/m)?.[1];
    if (!originalId) throw Error('Draft is missing its original build receipt');
    let original = candidate;
    if (originalSha !== candidateSha) {
      original = join(temp, 'original');
      mkdirSync(original);
      getOriginal(originalId, original, temp);
      if (await verify(original, temp, pins, tag) !== originalSha) throw Error('Original SDK artifact checksum mismatch');
    }
    for (const asset of release.assets) {
      if (assetNames.includes(asset.name) && asset.state.toLowerCase() === 'starter') {
        gh(['release','delete-asset',tag,asset.name,'--yes']);
      }
    }
    if (inspect().assets.length) gh(['release','download',tag,'--dir',uploaded]);
    const missing = missingAssets(original, uploaded);
    if (missing.length) gh(['release','upload',tag,...missing.map(name => join(original,name))]);
    const confirmed = join(temp, 'confirmed');
    mkdirSync(confirmed);
    gh(['release','download',tag,'--dir',confirmed]);
    if (missingAssets(original, confirmed).length) throw Error('Incomplete draft after upload');
    gh(['release','edit',tag,'--draft=false']);
    return originalSha;
  } finally { rmSync(temp, {recursive:true, force:true}); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [candidate, tag, artifactId, sourceCommit, hostCommit, compilerCommit] = process.argv.slice(2);
  console.log(await publishSdk({candidate, tag, artifactId, pins:{sourceCommit, hostCommit, compilerCommit}}));
}
