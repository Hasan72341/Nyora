import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBackup, encodeBackup, toSyncRows, mergeSyncRows } from '../src/portable.ts';
const manga={sourceId:'data:mangadex',id:'-9223372036854775807',url:'/title/one',title:'One',coverUrl:'https://uploads.mangadex.org/one.jpg'};
const snapshot={schemaVersion:1,records:[{kind:'library',id:'local-one',body:{manga,categories:['cat'],status:'READING'},updated_at:'2026-12-03T01:00:00Z',deleted_at:null},{kind:'category',id:'cat',body:{id:'cat',name:'Reading'},updated_at:'2026-12-03T01:00:00Z',deleted_at:null}]};
test('backup preserves opaque IDs and categories while excluding local files and credentials',()=>{
 const text=encodeBackup({...snapshot,records:[...snapshot.records,{kind:'download',id:'file',body:{folder:'file:///private/secret'},updated_at:'2026-12-03T01:00:00Z'}]});
 assert(!text.includes('file:///'));const restored=decodeBackup(text);assert.equal(restored.records.find(x=>x.kind==='library').body.manga.id,manga.id);
 assert.equal(restored.records.find(x=>x.kind==='category').body.name,'Reading');
});
test('web backups import favourites, categories, memberships and reading links without coercing IDs',()=>{
 const restored=decodeBackup(JSON.stringify({favourites:{[manga.id]:{manga:{...manga,source:{name:manga.sourceId}},addedAt:1}},categories:{cat:{id:'cat',title:'Reading'}},categoryMembers:{cat:{[manga.id]:true}},history:{},bookmarks:[],prefs:{}}));
 const item=restored.records.find(x=>x.kind==='library').body;assert.equal(item.manga.id,manga.id);assert.equal(item.manga.sourceId,manga.sourceId);assert.deepEqual(item.categories,['cat']);
});
test('corrupt or unsupported backups reject before an import can mutate storage',()=>{
 for(const value of ['{','{}',JSON.stringify({schemaVersion:99,records:[]}),JSON.stringify({schemaVersion:1,records:[{kind:'library',body:{manga:{title:'missing reading identity'}}}]})])assert.throws(()=>decodeBackup(value));
});
test('sync uses the web wire manga identity and last-write-wins deletion semantics',()=>{
 const rows=toSyncRows(snapshot,'user-one');assert.equal(rows.nyora_manga[0].id,manga.id);assert.equal(rows.nyora_favourite[0].manga_id,manga.id);
 const incoming={...rows,nyora_favourite:[{manga_id:manga.id,updated_at:'2026-12-04T00:00:00Z',deleted_at:'2026-12-04T00:00:00Z'}]};
 const merged=mergeSyncRows(snapshot,incoming,'user-one');assert(merged.records.find(x=>x.kind==='library').deleted_at);
 const older={...rows,nyora_favourite:[{...rows.nyora_favourite[0],updated_at:'2026-12-02T00:00:00Z',deleted_at:'2026-12-02T00:00:00Z'}]};
 assert(!mergeSyncRows(snapshot,older,'user-one').records.find(x=>x.kind==='library').deleted_at);
});
test('category membership keeps its own identity and timestamp when a favourite changes independently',()=>{
 const local={schemaVersion:1,records:[{kind:'library',id:'local',body:{manga,categories:['cat'],status:'READING'},updated_at:'2026-12-03T03:00:00Z'},{kind:'membership',id:'cat|local',body:{manga,category:'cat'},updated_at:'2026-12-03T01:00:00Z'}]};
 const rows={nyora_manga_category:[{manga_id:manga.id,category_id:'cat',updated_at:'2026-12-03T02:00:00Z',deleted_at:'2026-12-03T02:00:00Z'}]};
 const result=mergeSyncRows(local,rows,'user');
 assert.deepEqual(result.records.find(r=>r.kind==='library').body.categories,[]);
 assert.equal(result.records.filter(r=>r.kind==='membership').length,1);
});
test('remote update counts remain hints until native chapter links are refreshed',()=>{
 const merged=mergeSyncRows(snapshot,{nyora_update:[{manga_id:manga.id,new_chapters_count:3,latest_chapter_title:'Chapter 3',last_chapter_count:8,updated_at:'2026-12-03T04:00:00Z'}]},'user');
 const update=merged.records.find(r=>r.kind==='updates');assert.equal(update.body.pendingCount,3);assert.deepEqual(update.body.chapters,[]);
});
