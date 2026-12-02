import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installSdk } from '../../nyora-engine/lib/mobile-sdk.mjs';

const releaseTag = /^mobile-sdk-([a-f0-9]{40})-([a-f0-9]{40})-([a-f0-9]{40})$/;
export async function selectAppSdk({ lockPath, vendor, repo, tag, sha, candidate }) {
  let lock;
  if (tag || sha) {
    if (!releaseTag.test(tag) || !/^[a-f0-9]{64}$/.test(sha) || !/^[\w.-]+\/[\w.-]+$/.test(repo))
      throw Error('Invalid upstream SDK receipt');
    lock = {
      schemaVersion: 1,
      manifestUrl: 'https://github.com/' + repo + '/releases/download/' + tag + '/manifest.json',
      manifestSha256: sha,
    };
  } else lock = JSON.parse(readFileSync(lockPath));
  const match = releaseTag.exec(new URL(lock.manifestUrl).pathname.split('/').at(-2));
  if (!match) throw Error('Mobile app SDK lock requires an immutable release tag.');
  const [, sourceCommit, hostCommit, compilerCommit] = match;
  const selected = candidate
    ? { ...lock, manifestUrl: pathToFileURL(resolve(candidate, 'manifest.json')).href }
    : lock;
  const staged = lockPath + '.' + randomUUID();
  try {
    if (tag) writeFileSync(staged, JSON.stringify(lock, null, 2) + '\n', { flag: 'wx' });
    await installSdk(selected, vendor, { sourceCommit, hostCommit, compilerCommit });
    if (tag) renameSync(staged, lockPath);
  } finally {
    rmSync(staged, { force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  await selectAppSdk({
    lockPath: join(root, 'nyora-mobile/engine-sdk.lock.json'),
    vendor: join(root, 'packages/nyora-engine/vendor'),
    repo: process.env.GITHUB_REPOSITORY,
    tag: process.env.SDK_TAG,
    sha: process.env.SDK_SHA,
    candidate: process.env.SDK_CANDIDATE,
  });
}
