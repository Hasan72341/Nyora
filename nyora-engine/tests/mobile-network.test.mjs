import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import policy from '../../packages/nyora-engine/network-policy.js';

test('source requests permit HTTP in both generated policies and retain Android system trust', () => {
  const manifest = { manifest: { application: [{ $: { 'android:label': 'Nyora' } }] } };
  const plist = { NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true,
    NSAllowsArbitraryLoadsForMedia: false, NSAllowsArbitraryLoadsInWebContent: false,
    NSExceptionDomains: { 'example.com': {} } } };
  policy.android(manifest);
  policy.ios(plist);
  const attrs = manifest.manifest.application[0].$;
  assert.equal(attrs['android:label'], 'Nyora');
  assert.equal(attrs['android:networkSecurityConfig'], '@xml/nyora_source_network');
  assert.deepEqual(plist.NSAppTransportSecurity, { NSAllowsArbitraryLoads: true, NSExceptionDomains: { 'example.com': {} } });
  const xml = readFileSync(new URL('../../packages/nyora-engine/android/src/main/res/xml/nyora_source_network.xml', import.meta.url), 'utf8');
  assert.match(xml, /base-config cleartextTrafficPermitted="true"/);
  assert.deepEqual([...xml.matchAll(/<certificates src="([^"]+)"/g)].map(m => m[1]), ['system']);
});
