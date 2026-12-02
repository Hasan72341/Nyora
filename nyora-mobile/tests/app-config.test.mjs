import test from 'node:test';
import assert from 'node:assert/strict';
import configure from '../app.config.js';

test('both native apps receive the same CI build number and retain their identifiers', (t) => {
  const previous = process.env.NYORA_BUILD_NUMBER;
  t.after(() => {
    if (previous === undefined) delete process.env.NYORA_BUILD_NUMBER;
    else process.env.NYORA_BUILD_NUMBER = previous;
  });
  process.env.NYORA_BUILD_NUMBER = '96277401';
  const config = { android: { package: 'xyz.nyora.reader.mobile' },
    ios: { bundleIdentifier: 'xyz.nyora.reader.mobile' }, plugins: ['expo-sqlite'] };
  const result = configure({ config });
  assert.equal(result.android.versionCode, 96277401);
  assert.equal(result.ios.buildNumber, '96277401');
  assert.equal(result.android.package, config.android.package);
  assert.equal(result.ios.bundleIdentifier, config.ios.bundleIdentifier);
  assert.deepEqual(result.plugins, config.plugins);
  for (const value of ['0', '-1', '1.5', '2147483648', 'invalid']) {
    process.env.NYORA_BUILD_NUMBER = value;
    assert.throws(() => configure({ config }), /build number/i);
  }
});
