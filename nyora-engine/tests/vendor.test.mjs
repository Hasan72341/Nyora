import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolvePublishedCommit, workingTreeHash } from '../lib/vendor.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).trim();

function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-vendor-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  git(dir, 'init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'vendor', 'web'), { recursive: true });
  writeFileSync(join(dir, 'vendor', 'web', 'a.js'), 'one\n');
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

test('working tree hash equals the committed tree and changes with any edit, without touching the index', (t) => {
  const dir = repo(t);
  const committed = git(dir, 'rev-parse', 'HEAD:vendor/web');
  return (async () => {
    assert.equal(await workingTreeHash(dir, 'vendor/web'), committed);
    writeFileSync(join(dir, 'vendor', 'web', 'a.js'), 'two\n');
    assert.notEqual(await workingTreeHash(dir, 'vendor/web'), committed);
    assert.equal(git(dir, 'diff', '--cached', '--name-only'), '', 'the real index stays untouched');
  })();
});

test('a commit that is on no pushed branch is refused', async (t) => {
  const dir = repo(t);
  await assert.rejects(resolvePublishedCommit(dir, 'HEAD'), /not on any pushed branch/);
  await assert.rejects(resolvePublishedCommit(dir, 'no-such-ref'), /is not a commit/);
});
