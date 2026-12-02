import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installSdk } from '../../nyora-engine/lib/mobile-sdk.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const lockPath = join(root, 'nyora-mobile/engine-sdk.lock.json');
const { SDK_TAG: tag, SDK_SHA: sha, GITHUB_REPOSITORY: repo, SDK_CANDIDATE: candidate } = process.env;
let lock;
if (tag || sha) {
  if (
    !/^mobile-sdk-(?:[a-f0-9]{40}-){2}[a-f0-9]{40}$/.test(tag) ||
    !/^[a-f0-9]{64}$/.test(sha) ||
    !/^[\w.-]+\/[\w.-]+$/.test(repo)
  )
    throw Error('Invalid upstream SDK receipt');
  lock = {
    schemaVersion: 1,
    manifestUrl: 'https://github.com/' + repo + '/releases/download/' + tag + '/manifest.json',
    manifestSha256: sha,
  };
} else lock = JSON.parse(readFileSync(lockPath));
const selected = candidate
  ? { ...lock, manifestUrl: pathToFileURL(resolve(candidate, 'manifest.json')).href }
  : lock;
const vendor = join(root, 'packages/nyora-engine/vendor');
await installSdk(selected, vendor);
const manifest = JSON.parse(readFileSync(join(vendor, 'manifest.json')));
if (
  tag &&
  ['sourceCommit', 'hostCommit', 'compilerCommit'].map((k) => manifest.provenance[k]).join('-') !==
    tag.slice('mobile-sdk-'.length)
)
  throw Error('SDK tag and installed manifest disagree');
if (tag) writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
