import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { nextBuild } from '../scripts/promotion.mjs';
test('a published SDK with an unpromoted app retries only the app and an active run is left alone', () => {
  const sha = 'a'.repeat(64),
    tag = 'mobile-sdk-' + ['1', '2', '3'].map((d) => d.repeat(40)).join('-');
  const url = 'https://github.com/owner/repo/releases/download/' + tag + '/manifest.json';
  const state = {
    sha,
    tag,
    url,
    active: false,
    appCommit: '8'.repeat(40),
    publishedSdk: true,
    sdkBody: 'Manifest SHA-256: ' + sha,
  };
  assert.equal(nextBuild(state), 'app');
  const committed = { ...state, lock: { manifestUrl: url, manifestSha256: sha } };
  assert.equal(nextBuild(committed), 'app');
  assert.equal(nextBuild({ ...committed, active: true }), 'wait');
  const appTag = 'mobile-app-' + '4'.repeat(40) + '-' + sha;
  const good = {
    ...committed,
    receipt: {
      sdkSha256: sha,
      appCommit: '4'.repeat(40),
      appInputsCommit: state.appCommit,
      tag: appTag,
    },
    appRelease: {
      tagName: appTag,
      isDraft: false,
      assets: ['Nyora.apk', 'Nyora.aab', 'Nyora.ipa', 'engine-sdk.lock.json', 'SHA256SUMS'].map((name) => ({ name })),
    },
  };
  assert.equal(nextBuild(good), 'done');
  assert.equal(nextBuild({ ...good, appRelease: { ...good.appRelease,
    assets: good.appRelease.assets.filter(({ name }) => name !== 'Nyora.aab'),
  } }), 'app');
  assert.equal(nextBuild({ ...good, appCommit: '7'.repeat(40) }), 'app');
  assert.equal(nextBuild({ ...good, appRelease: { ...good.appRelease, isDraft: true } }), 'app');
  assert.equal(nextBuild({ ...state, publishedSdk: false }), 'sdk');
});

test('a coherent replacement under the same SDK tag cannot authorize an app build', () => {
  const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const provenance = {
    sourceCommit: '1'.repeat(40),
    hostCommit: '2'.repeat(40),
    compilerCommit: '3'.repeat(40),
  };
  const original = digest({
    provenance,
    artifacts: { android: digest('original android'), ios: digest('original ios') },
  });
  const replacement = digest({
    provenance,
    artifacts: { android: digest('replacement android'), ios: digest('replacement ios') },
  });
  const state = {
    active: false,
    publishedSdk: true,
    sdkBody: 'Manifest SHA-256: ' + original,
    sha: replacement,
  };
  assert.throws(() => nextBuild(state), /original release receipt/);
  assert.throws(() => nextBuild({ ...state, sdkBody: '' }), /original manifest receipt/);
});
test('verify an unsigned SDK and app once, and resume publication as soon as signing is available', () => {
  const appCommit = 'c'.repeat(40),
    sha = 'd'.repeat(64),
    context = 'nyora/mobile/verified/' + sha;
  const state = {
    publishedSdk: true,
    active: false,
    sha,
    sdkBody: 'Manifest SHA-256: ' + sha,
    appCommit,
    signingReady: false,
  };
  assert.equal(nextBuild(state), 'app');
  const verification = { sha: appCommit, statuses: [{ context, state: 'success' }] };
  assert.equal(nextBuild({ ...state, verification }), 'verified');
  assert.equal(nextBuild({ ...state, verification, signingReady: true }), 'app');
  assert.equal(nextBuild({ ...state, verification, appCommit: 'e'.repeat(40) }), 'app');
  assert.equal(
    nextBuild({
      ...state,
      verification: { ...verification, statuses: [{ context, state: 'failure' }] },
    }),
    'app',
  );
  assert.equal(
    nextBuild({
      ...state,
      verification,
      sha: 'f'.repeat(64),
      sdkBody: 'Manifest SHA-256: ' + 'f'.repeat(64),
    }),
    'app',
  );
});
