import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrackerCallback, createTrackerClient } from '../src/tracking-service.ts';
test('OAuth callback accepts only the exact trusted relay and requested tracker',()=>{
 const callback='https://web.nyora.xyz/oauth.html#slug=anilist&access_token=secret&refresh_token=refresh';
 assert.equal(parseTrackerCallback(callback,'anilist').access_token,'secret');
 assert.equal(parseTrackerCallback(callback.replace('web.nyora.xyz','evil.example'),'anilist'),undefined);
 assert.equal(parseTrackerCallback(callback,'mangabaka'),undefined);
 assert.throws(()=>parseTrackerCallback('https://web.nyora.xyz/oauth.html#slug=anilist&error=access_denied','anilist'),/declined/);
});
test('tracking uses bearer credentials, explicit link identity and progress, without token in URL',async()=>{
 const calls=[];const client=createTrackerClient({token:async()=> 'private',fetch:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({ok:true,results:[{id:'opaque',title:'Title'}]}));}});
 assert.equal((await client.search('anilist','A & B'))[0].id,'opaque');
 await client.update('anilist','opaque',{progress:12,status:'reading'});
 assert.ok(calls[0].url.includes('title=A%20%26%20B'));
 assert.ok(calls[1].url.includes('progress=12'));
 assert.ok(calls.every(c=>!c.url.includes('private')&&c.options.headers.Authorization==='Bearer private'));
});
test('tracking validates progress and score before contacting a provider',async()=>{
 let calls=0;const client=createTrackerClient({token:async()=> 'private',fetch:async()=>{calls++;return new Response('{}');}});
 await assert.rejects(client.update('anilist','1',{progress:NaN}),/progress/i);
 await assert.rejects(client.update('anilist','1',{score:2}),/score/i);
 assert.equal(calls,0);
});
