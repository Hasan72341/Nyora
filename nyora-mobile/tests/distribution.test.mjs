import test from 'node:test';
import assert from 'node:assert/strict';
import { signingReadiness } from '../scripts/distribution.mjs';

const android = Object.fromEntries(
  ['ANDROID_KEYSTORE_B64', 'ANDROID_KEY_ALIAS', 'ANDROID_STORE_PASSWORD', 'ANDROID_KEY_PASSWORD']
    .map((name) => [name, 'true']),
);
test('sideload IPA needs no Apple account, while Android always requires its real release key', () => {
  assert.deepEqual(signingReadiness('sideload', android), {
    androidReady: true, iosReady: true, ready: true, iosDistribution: 'sideload',
  });
  assert.equal(signingReadiness('sideload', { ...android, ANDROID_KEY_PASSWORD: 'false' }).ready, false);
});
test('Apple Ad Hoc requires its certificate and provisioning profile, with independent Android signing', () => {
  assert.deepEqual(signingReadiness('apple-adhoc', android), {
    androidReady: true, iosReady: false, ready: false, iosDistribution: 'apple-adhoc',
  });
  assert.equal(signingReadiness('apple-adhoc', { ...android,
    APPLE_P12_B64: 'true', APPLE_P12_PASSWORD: 'true', APPLE_PROFILE_B64: 'true',
  }).ready, true);
  assert.throws(() => signingReadiness('unknown', android), /distribution/i);
});
