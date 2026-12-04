import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {readComicArchive} from '../src/local-archive.ts';
test('CBZ reads images in natural filename order and ignores unrelated entries',()=>{const data=zipSync({'page10.png':new Uint8Array([1]),'page2.png':new Uint8Array([2]),'ComicInfo.xml':strToU8('<comic/>')});assert.deepEqual(readComicArchive(data).map(x=>x.name),['page2.png','page10.png']);});
test('unsafe paths and oversized inflated entries are rejected before extraction',()=>{assert.throws(()=>readComicArchive(zipSync({'../page.png':new Uint8Array([1])})),/path|unsafe/i);const data=zipSync({'page.png':new Uint8Array(1024*1024)});assert.throws(()=>readComicArchive(data,{maxBytes:1024}),/large|limit/i);});
