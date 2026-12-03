import test from 'node:test';
import assert from 'node:assert/strict';
import {createDownloadQueue} from '../src/download-queue-core.ts';
const ref=n=>({manga:{id:String(n),url:'/m/'+n,title:'Title '+n,sourceId:'data:mangadex'},chapter:{id:String(n),url:'/c/'+n,title:'Chapter '+n}});
const tick=()=>new Promise(r=>setTimeout(r,10));
test('queued work survives a restart and active work recovers as paused rather than duplicating a download',async()=>{
 const records=new Map([['one',{...ref(1),id:'one',state:'downloading',done:1,total:4,createdAt:1}]]);
 const queue=createDownloadQueue({read:()=>[...records.values()],write:t=>records.set(t.id,t),download:async()=>{},id:r=>r.chapter.id,concurrency:()=>1});
 assert.equal(queue.items()[0].state,'paused');await tick();assert.equal(queue.items()[0].state,'paused');
 queue.resume('one');await queue.idle();assert.equal(queue.items()[0].state,'completed');
});
test('pause cancels commit, resume retries, and pending chapters respect the configured concurrency',async()=>{
 const records=new Map();let active=0,max=0;const queue=createDownloadQueue({read:()=>[...records.values()],write:t=>records.set(t.id,t),id:r=>r.chapter.id,concurrency:()=>1,download:async(_ref,progress,signal)=>{active++;max=Math.max(max,active);try{progress(1,2);await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,30);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('aborted'));},{once:true});});progress(2,2);}finally{active--;}}});
 queue.enqueue(ref(1));queue.enqueue(ref(2));await tick();queue.pause('1');await queue.idle();assert.equal(records.get('1').state,'paused');assert.equal(records.get('2').state,'completed');assert.equal(max,1);queue.resume('1');await queue.idle();assert.equal(records.get('1').state,'completed');
});
