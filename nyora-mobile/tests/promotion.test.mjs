import test from 'node:test';
import assert from 'node:assert/strict';
import { nextBuild } from '../scripts/promotion.mjs';
test('a published SDK with an unpromoted app retries only the app and an active run is left alone', () => {
  const sha = 'a'.repeat(64),
    tag = 'mobile-sdk-' + ['1', '2', '3'].map((d) => d.repeat(40)).join('-');
  const url = 'https://github.com/owner/repo/releases/download/' + tag + '/manifest.json';
  const state = { sha, tag, url, active: false, publishedSdk: true };
  assert.equal(nextBuild(state), 'app');
  const committed = { ...state, lock: { manifestUrl: url, manifestSha256: sha } };
  assert.equal(nextBuild(committed), 'app');
  assert.equal(nextBuild({ ...committed, active: true }), 'wait');
  const appTag = 'mobile-app-' + '4'.repeat(40) + '-' + sha;
  const good = {
    ...committed,
    receipt: { sdkSha256: sha, appCommit: '4'.repeat(40), tag: appTag },
    appRelease: {
      tagName: appTag,
      isDraft: false,
      assets: ['Nyora.apk', 'Nyora.ipa', 'engine-sdk.lock.json', 'SHA256SUMS'].map((name) => ({ name })),
    },
  };
  assert.equal(nextBuild(good), 'done');
  assert.equal(nextBuild({ ...good, appRelease: { ...good.appRelease, isDraft: true } }), 'app');
  assert.equal(nextBuild({ ...state, publishedSdk: false }), 'sdk');
});
