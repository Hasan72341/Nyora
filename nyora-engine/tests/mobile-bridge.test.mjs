import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('JS bridge forwards canonical source and chapter identities, preserves native image URIs, and normalizes errors', t => {
  const dir = mkdtempSync(join(tmpdir(), 'nyora-bridge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  copyFileSync(new URL('../../packages/nyora-engine/src/index.ts', import.meta.url), join(dir, 'engine.ts'));
  const mock = join(dir, 'node_modules/expo-modules-core');
  mkdirSync(mock, {recursive: true});
  writeFileSync(join(mock, 'package.json'), '{"type":"module","exports":"./index.js"}');
  writeFileSync(join(mock, 'index.js'), 'export const requireOptionalNativeModule = () => globalThis.bridge;');
  const program = `
    import assert from 'node:assert/strict';
    const calls = [];
    globalThis.bridge = {
      async request(path, params) { calls.push([path, params]); return path === 'manga/details' ? '{"error":"Unknown source"}' : '{"entries":[]}'; },
      async metadata() { return '{"apiVersion":1}'; },
      async downloadImage(...args) { calls.push(args); return 'file:///cache/page'; },
      async verifySource(id) { calls.push(['verify',id]); }
    };
    const {engine} = await import('./engine.ts');
    const id = 'data:one';
    await engine.catalogue();
    await engine.popular(id);
    await engine.latest(id, 2);
    await engine.search(id, 'title', 3);
    await engine.pages(id, '/chapter', 'branch');
    await engine.imageHeaders(id);
    const headers = {Referer:'https://source.example/'};
    assert.equal(await engine.downloadImage(id, 'https://cdn.example/img', headers), 'file:///cache/page');
    await engine.verifySource(id);
    assert.deepEqual(await engine.metadata(), {apiVersion:1});
    await assert.rejects(engine.details(id,'/manga'), {code:'ENGINE_REQUEST_FAILED', message:'Unknown source'});
    assert.deepEqual(calls, [
      ['sources/catalog',{}], ['sources/popular',{id,page:'1'}], ['sources/latest',{id,page:'2'}],
      ['sources/search',{id,q:'title',page:'3'}], ['manga/pages',{id,url:'/chapter',branch:'branch'}],
      ['sources/headers',{id}], [id,'https://cdn.example/img',headers], ['verify',id], ['manga/details',{id,url:'/manga'}]
    ]);
    globalThis.bridge = null;
    const {engine: missing} = await import('./engine.ts?absent');
    await assert.rejects(missing.catalogue(), {code:'ENGINE_UNAVAILABLE'});
  `;
  const run = execFileSync(process.execPath, ['--experimental-strip-types','--input-type=module','-e',program], {cwd: dir});
  assert.equal(run.toString(), '');
});
