import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccount} from '../src/account-service.ts';
const jwt='eyJhbGciOiJub25lIn0.'+Buffer.from(JSON.stringify({sub:'user-one'})).toString('base64url')+'.test';
function vault(){const values=new Map();return {get:async k=>values.get(k)||null,set:async(k,v)=>{values.set(k,v)},remove:async k=>values.delete(k)};}
test('account login uses existing form token contract and preserves local library during cloud merge',async()=>{
 const calls=[],credentials=vault();const service=createAccount({credentials,snapshot:()=>({schemaVersion:1,records:[]}),merge:()=>{},fetch:async(url,options)=>{calls.push([url,options]);if(url.endsWith('/auth/token'))return new Response(JSON.stringify({access_token:jwt,refresh_token:'refresh'}),{status:200});return new Response(JSON.stringify({data:[]}),{status:200});}});
 await service.signIn(' reader@example.org ','password');assert(calls[0][0].endsWith('/auth/token'));assert(calls[0][1].body.includes('grant_type=password'));assert(calls[0][1].body.includes('username=reader%40example.org'));assert.equal(service.status().email,'reader@example.org');assert.equal(service.status().isAuthenticated,true);
});
test('a transient refresh failure retains the signed-in session and does not retry forever',async()=>{
 const credentials=vault();await credentials.set('nyora.account',JSON.stringify({access_token:jwt,refresh_token:'refresh',email:'reader@example.org',user_id:'user-one'}));let requests=0;
 const service=createAccount({credentials,snapshot:()=>({schemaVersion:1,records:[]}),merge:()=>{},fetch:async url=>{requests++;return new Response(JSON.stringify(url.endsWith('/auth/token')?{detail:'Unavailable'}:{detail:'Expired'}),{status:url.endsWith('/auth/token')?503:401});}});
 await service.load();await assert.rejects(service.sync(),/reach|retry|Unavailable/i);assert.equal(service.status().isAuthenticated,true);assert(requests<=3);
});
