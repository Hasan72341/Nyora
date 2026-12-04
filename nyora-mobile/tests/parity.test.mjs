import test from 'node:test';
import assert from 'node:assert/strict';
import { selectShelf, chapterList, adjacentChapter, mergePreferences } from '../src/parity.ts';
const title=(id,name,source='data:mangadex')=>({id,title:name,sourceId:source,url:'/manga/'+id});
const items=[{manga:title('1','Zeta'),categories:['to-read'],addedAt:1,status:'PLANNED'},{manga:title('2','Alpha','data:other'),categories:[],addedAt:2,status:'READING'}];
test('library query/category/source/status filters and sort operate on saved records without mutating them',()=>{
 assert.deepEqual(selectShelf(items,{query:'alpha',sort:'title'}).map(x=>x.manga.id),['2']);
 assert.deepEqual(selectShelf(items,{category:'to-read',status:'PLANNED'}).map(x=>x.manga.id),['1']);
 assert.deepEqual(selectShelf(items,{source:'data:other'}).map(x=>x.manga.id),['2']);
 assert.deepEqual(selectShelf(items,{sort:'title'}).map(x=>x.manga.id),['2','1']);
 assert.equal(items[0].manga.id,'1');
});
test('chapter filtering and adjacent navigation preserve source branches and original reading order',()=>{
 const chapters=[{id:'1',url:'/1',title:'Chapter 1',number:1,branch:'English'},{id:'2',url:'/2',title:'Chapter 2',number:2,branch:'English'},{id:'other',url:'/x',title:'Chapter 1',number:1,branch:'French'}];
 assert.deepEqual(chapterList(chapters,{branch:'English',descending:true}).map(x=>x.id),['2','1']);
 assert.equal(adjacentChapter(chapters,chapters[0],1)?.id,'2');
 assert.equal(adjacentChapter(chapters,chapters[0],-1),undefined);
});
test('nested preferences and per-title overrides preserve unrelated settings and clamp unsafe values',()=>{
 const base=mergePreferences({reader:{mode:'RTL',fit:'height',autoScrollLevel:4},gridSize:'S'});
 const next=mergePreferences(base,{reader:{webtoonWidth:60,autoScrollLevel:99}});
 assert.equal(next.reader.mode,'RTL');assert.equal(next.reader.fit,'height');
 assert.equal(next.reader.webtoonWidth,60);assert.equal(next.reader.autoScrollLevel,10);assert.equal(next.gridSize,'S');
});

test('choosing a reading language keeps multilingual native sources available',async()=>{
 const {filterSources}=await import('../src/reading.ts');const sources=[{id:'data:mangadex',name:'MangaDex',lang:'all'},{id:'data:english',name:'English',lang:'en'},{id:'data:spanish',name:'Spanish',lang:'es'}];
 assert.deepEqual(filterSources(sources,{lang:'en',adult:false,query:'',pins:[]}).map(x=>x.id).sort(),['data:english','data:mangadex']);
});
test('adjacent chapter never crosses from an unnamed translation branch into a named branch',()=>{
 const chapters=[{id:'a',url:'a',title:'1'},{id:'b',url:'b',title:'2',branch:'Other'},{id:'c',url:'c',title:'3'}];
 assert.equal(adjacentChapter(chapters,chapters[0],1)?.id,'c');
});
