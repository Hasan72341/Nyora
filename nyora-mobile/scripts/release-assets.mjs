import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const artifacts = {
  'Nyora.apk': 'signed-android',
  'Nyora.aab': 'signed-android',
  'Nyora.ipa': 'signed-ios',
  'engine-sdk.lock.json': 'verified-app-sdk-lock',
};
const names = [...Object.keys(artifacts), 'SHA256SUMS'];

export function createOriginalArtifactReader({ dir, download }) {
  const extracted = new Map();
  return (run, name, dest) => {
    if (!/^\d+$/.test(run) || !Object.hasOwn(artifacts, name)) throw Error('Invalid original artifact');
    const artifact = artifacts[name], key = run + ':' + artifact;
    if (!extracted.has(key)) {
      const target = join(dir, 'original-' + run + '-' + artifact);
      mkdirSync(target);
      download(run, artifact, target);
      extracted.set(key, target);
    }
    copyFileSync(join(extracted.get(key), name), join(dest, name));
  };
}

async function checksum(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function receiptField(body, prefix) {
  const lines = body.split(/\r?\n/).filter((line) => line.startsWith(prefix));
  if (lines.length !== 1) throw Error('Missing or ambiguous release receipt: ' + prefix);
  return lines[0].slice(prefix.length);
}

export async function recoverAppAssets({ dir, commit, sha, lock, api }) {
  const release = api.inspect();
  if (
    receiptField(release.body, 'App commit: ') !== commit ||
    receiptField(release.body, 'SDK manifest: ') !== sha
  )
    throw Error('Release belongs to different inputs');
  const run = receiptField(release.body, 'Original workflow run: ');
  if (!/^\d+$/.test(run)) throw Error('Invalid original signed run');
  const states = new Map(release.assets.map((asset) => [asset.name, asset.state.toLowerCase()]));
  for (const [name, state] of states) {
    if (!names.includes(name) || !['starter', 'uploaded'].includes(state))
      throw Error('Unexpected release asset: ' + name);
  }
  const missing = names.filter((name) => states.get(name) !== 'uploaded');
  if (missing.length && !release.isDraft) throw Error('Incomplete published app release');

  const originals = join(dir, 'artifacts'),
    confirmed = join(dir, 'confirmed');
  mkdirSync(originals);
  mkdirSync(confirmed);
  let sums = '';
  for (const name of Object.keys(artifacts)) {
    if (states.get(name) === 'uploaded') api.download(name, originals);
    else api.original(run, name, originals);
    const hash = await checksum(join(originals, name));
    const line = hash + '  ' + name;
    const matches = release.body.split(/\r?\n/).filter((l) => l.endsWith('  ' + name));
    if (matches.length !== 1 || matches[0] !== line)
      throw Error('Original artifact checksum mismatch: ' + name);
    sums += line + '\n';
  }
  if (!readFileSync(join(originals, 'engine-sdk.lock.json')).equals(readFileSync(lock)))
    throw Error('Original SDK lock mismatch');
  writeFileSync(join(originals, 'SHA256SUMS'), sums);
  for (const name of missing) {
    if (states.get(name) === 'starter') api.remove(name);
    api.upload(name, join(originals, name));
  }
  const final = api.inspect();
  if (
    final.body !== release.body ||
    final.assets.length !== names.length ||
    !names.every((name) =>
      final.assets.some((a) => a.name === name && a.state.toLowerCase() === 'uploaded'),
    )
  ) {
    throw Error('Incomplete or changed app release');
  }
  for (const name of names) {
    api.download(name, confirmed);
    if ((await checksum(join(originals, name))) !== (await checksum(join(confirmed, name)))) {
      throw Error('Uploaded artifact checksum mismatch: ' + name);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [tag, dir, commit, sha, lock] = process.argv.slice(2);
  const gh = (args) => execFileSync('gh', args, { encoding: 'utf8' });
  const original = createOriginalArtifactReader({ dir, download: (run, artifact, target) =>
    gh(['run', 'download', run, '--name', artifact, '--dir', target]) });
  await recoverAppAssets({
    dir,
    commit,
    sha,
    lock,
    api: {
      inspect: () => JSON.parse(gh(['release', 'view', tag, '--json', 'body,isDraft,assets'])),
      download: (name, dest) => gh(['release', 'download', tag, '--pattern', name, '--dir', dest]),
      original,
      remove: (name) => gh(['release', 'delete-asset', tag, name, '--yes']),
      upload: (_name, path) => gh(['release', 'upload', tag, path]),
    },
  });
}
