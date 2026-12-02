import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verificationContext } from './promotion.mjs';

export const appInputsCommit = () =>
  execFileSync(
    'git',
    [
      'log',
      '-1',
      '--format=%H',
      '--',
      'nyora-mobile',
      ':(exclude)nyora-mobile/engine-sdk.lock.json',
      ':(exclude)nyora-mobile/release-receipt.json',
      'package.json',
      'package-lock.json',
      'packages/nyora-engine',
      'nyora-engine',
      '.github/actions/prepare-mobile',
      '.github/workflows/mobile-app.yml',
      '.github/workflows/engine-release.yml',
    ],
    { encoding: 'utf8' },
  ).trim();

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { manifestSha256 } = JSON.parse(readFileSync('nyora-mobile/engine-sdk.lock.json'));
  if (!/^[a-f0-9]{64}$/.test(manifestSha256)) throw Error('Missing verified SDK digest');
  const commit = appInputsCommit(),
    context = verificationContext(manifestSha256);
  const url =
    process.env.GITHUB_SERVER_URL +
    '/' +
    process.env.GITHUB_REPOSITORY +
    '/actions/runs/' +
    process.env.GITHUB_RUN_ID;
  execFileSync(
    'gh',
    [
      'api',
      '--method',
      'POST',
      'repos/{owner}/{repo}/statuses/' + commit,
      '-f',
      'state=success',
      '-f',
      'context=' + context,
      '-f',
      'target_url=' + url,
      '-f',
      'description=Android and iOS builds and native reading smoke passed.',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  console.log('Recorded ' + context + ' at ' + commit);
}
