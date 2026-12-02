import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { appInputsCommit } from './verification.mjs';
import { nextBuild } from './promotion.mjs';

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const read = (path) => (existsSync(path) ? JSON.parse(readFileSync(path)) : null);
const branch = process.env.BRANCH;
const source = git('-C', 'data', 'rev-parse', 'HEAD'),
  host = git('-C', 'host', 'rev-parse', 'HEAD');
const compiler = git(
  'log',
  '-1',
  '--format=%H',
  '--',
  'nyora-engine',
  'packages/nyora-engine',
  '.github/workflows/mobile-engine-sdk.yml',
  '.github/workflows/engine-release.yml',
);
const tag = ['mobile-sdk', source, host, compiler].join('-');
const active = ['engine-release.yml', 'mobile-app.yml'].some((workflow) =>
  JSON.parse(
    gh('run', 'list', '--workflow', workflow, '--branch', branch, '--limit', '30', '--json', 'status'),
  ).some((run) => run.status !== 'completed'),
);
function release(tag) {
  const result = spawnSync('gh', ['release', 'view', tag, '--json', 'tagName,isDraft,assets,body'], {
    encoding: 'utf8',
  });
  if (result.status === 0) return JSON.parse(result.stdout);
  if (/release not found|HTTP 404/i.test(result.stderr)) return null;
  throw Error('Cannot check release state: ' + result.stderr);
}
if (!active) {
  const sdk = release(tag),
    publishedSdk = sdk?.isDraft === false;
  const sha = publishedSdk
    ? createHash('sha256')
        .update(gh('release', 'download', tag, '--pattern', 'manifest.json', '--output', '-'))
        .digest('hex')
    : null;
  const url =
    'https://github.com/' +
    process.env.GITHUB_REPOSITORY +
    '/releases/download/' +
    tag +
    '/manifest.json';
  const lock = read('nyora-mobile/engine-sdk.lock.json'),
    receipt = read('nyora-mobile/release-receipt.json');
  const appRelease =
    receipt?.sdkSha256 === sha && /^mobile-app-[a-f0-9]{40}-[a-f0-9]{64}$/.test(receipt.tag)
      ? release(receipt.tag)
      : null;
  const appCommit = appInputsCommit();
  const signingReady = process.env.SIGNING_READY === 'true';
  const verification =
    publishedSdk && !signingReady
      ? {
          sha: appCommit,
          statuses: JSON.parse(
            gh(
              'api',
              '--paginate',
              '--slurp',
              'repos/{owner}/{repo}/commits/' + appCommit + '/statuses?per_page=100',
            ),
          ).flat(),
        }
      : null;
  const action = nextBuild({
    publishedSdk,
    active,
    sdkBody: sdk?.body,
    sha,
    url,
    lock,
    receipt,
    appRelease,
    appCommit,
    signingReady,
    verification,
  });
  console.log('Mobile reconciliation: ' + action);
  if (action === 'sdk')
    gh(
      'workflow',
      'run',
      'engine-release.yml',
      '--ref',
      branch,
      '-f',
      'sdk_only=true',
      '-f',
      'publish_sdk=true',
      '-f',
      'engine_ref=' + source,
      '-f',
      'sdk_host_ref=' + host,
      '-f',
      'sdk_compiler_ref=' + compiler,
    );
  if (action === 'app')
    gh(
      'workflow',
      'run',
      'mobile-app.yml',
      '--ref',
      branch,
      '-f',
      'publish=true',
      '-f',
      'sdk_tag=' + tag,
      '-f',
      'manifest_sha256=' + sha,
    );
}
