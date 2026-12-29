import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),B='b'.repeat(64),W='11111111-1111-4111-8111-111111111111',S='22222222-2222-4222-8222-222222222222',T='33333333-3333-4333-8333-333333333333';
const rev=(n,t)=>({writer:W,counter:n,time:t});
const old={writer:'',counter:0,time:0};
const record=(extra={})=>({bookId:A,ms:100,lastAt:1000,parserVersion:4,anchor:{chapter:1,paragraph:2,character:3},series:S,revision:rev(1,1000),deleted:false,...extra});
const archive=(latest)=>({format:'yueting-listening-data',version:3,...(latest?{latest}:{})});
function load(){
 const read=p=>readFileSync(new URL('../entry/src/main/ets/model/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 const c={parseReadingBackup,parseProgressSync};vm.createContext(c);
 vm.runInContext(stripTypeScriptTypes(read('ReadingDataArchive.ts')+'\n{'+read('ListeningDataV3.ts')+'\n;globalThis.api={parseListeningDataV3,canonicalListeningDataV3,mergeListeningDataV3,migrateLegacyListeningRecord,advanceListeningDataV3,clearListeningDataV3,projectListeningDataV3};}'),c);
 return c.api;
}
const plain=v=>JSON.parse(JSON.stringify(v));
test('strict V3 extension is independent, contains only one safe latest slot and refuses foreign fields or unsafe anchor/time data',()=>{
 const api=load();assert.deepEqual(plain(api.parseListeningDataV3(JSON.stringify(archive(record())))),archive(record()));
 for(const bad of [ {...archive(record()),version:2},{...archive(record()),books:[]},archive(record({bookId:'file:///private/a'})),archive(record({uri:'file:///private/a'})),archive(record({ms:-1})),archive(record({anchor:{chapter:0,paragraph:0,character:1.25}})),archive(record({parserVersion:undefined})),archive(record({series:'path'})),archive(record({lastAt:Date.now()+8*86400000})),archive(record({deleted:true})),archive(record({endpoint:'https://private'})) ])assert.throws(()=>api.parseListeningDataV3(JSON.stringify(bad)));
});
test('legacy slot becomes time-only without pretending old parser/anchor, empty legacy is empty and malformed fails',()=>{
 const api=load();const oldRaw={bookId:A,ms:123,lastAt:500,chapter:8,paragraph:7,character:2};
 const migrated=api.migrateLegacyListeningRecord(JSON.stringify(oldRaw));
 assert.deepEqual(plain(migrated),archive({bookId:A,ms:123,lastAt:500,revision:old,deleted:false}));
 assert.deepEqual(plain(api.migrateLegacyListeningRecord('')),archive());
 assert.throws(()=>api.migrateLegacyListeningRecord(JSON.stringify({...oldRaw,uri:'file:///private/a'})));
});
test('merge preserves global latest book only; latest mutation supplies the whole duration and anchor, never sum; new series not contaminated by previous same-book session',()=>{
 const api=load(),a=archive(record({ms:800})),b=archive(record({ms:500,lastAt:1100,revision:rev(2,1100),anchor:{chapter:2,paragraph:0,character:0}}));
 const merged=api.mergeListeningDataV3(a,b);assert.equal(merged.latest.ms,500);assert.equal(merged.latest.anchor.chapter,2);
 assert.equal(api.canonicalListeningDataV3(api.mergeListeningDataV3(merged,b)),api.canonicalListeningDataV3(merged));
 const switched=archive(record({bookId:B,ms:2,series:T,lastAt:1200,revision:rev(3,1200)}));assert.equal(api.mergeListeningDataV3(merged,switched).latest.bookId,B);
 const newSeries=archive(record({series:T,ms:12,lastAt:1300,revision:rev(4,1300)}));assert.equal(api.mergeListeningDataV3(merged,newSeries).latest.ms,12);
 assert.throws(()=>api.mergeListeningDataV3(a,archive(record({anchor:{chapter:9,paragraph:9,character:9},ms:800}))),/conflict/);
});
test('actual append stamps real parser and slot identity; different book resets; old summary same book contributes duration but not fake position',()=>{
 const api=load(),legacy=api.migrateLegacyListeningRecord(JSON.stringify({bookId:A,ms:100,lastAt:500,chapter:3,paragraph:4,character:5}));
 const event={bookId:A,parserVersion:4,anchor:{chapter:2,paragraph:0,character:0},elapsedMs:20,lastAt:1000};
 const one=api.advanceListeningDataV3(legacy,event,rev(1,1000),S);assert.equal(one.latest.ms,120);assert.equal(one.latest.parserVersion,4);assert.equal(one.latest.series,S);
 const two=api.advanceListeningDataV3(one,{...event,lastAt:1100,elapsedMs:30},rev(2,1100),T);assert.equal(two.latest.ms,150);assert.equal(two.latest.series,S);
 const other=api.advanceListeningDataV3(two,{...event,bookId:B,lastAt:1200,elapsedMs:50},rev(3,1200),T);assert.equal(other.latest.ms,50);assert.equal(other.latest.bookId,B);
});
test('tombstone suppresses old canonical and legacy slot; projection only matched parser and valid real anchor, unknown parser displays duration summary',()=>{
 const api=load(),value=archive(record());const tomb=api.clearListeningDataV3(rev(2,1200));
 assert.equal(api.mergeListeningDataV3(value,tomb).latest.deleted,true);assert.equal(api.mergeListeningDataV3(tomb,value).latest.deleted,true);
 const legacy=api.migrateLegacyListeningRecord(JSON.stringify({bookId:A,ms:10,lastAt:100,chapter:9,paragraph:0,character:0}));
 assert.equal(api.mergeListeningDataV3(tomb,legacy).latest.deleted,true);
 assert.equal(api.projectListeningDataV3(value,B,4,true),undefined);assert.equal(api.projectListeningDataV3(value,A,5,true),undefined);
 const summary=api.projectListeningDataV3(value,A,4,false);assert.equal(summary.ms,100);assert.equal(summary.anchor,undefined);
 assert.equal(api.projectListeningDataV3(value,A,4,true).anchor.chapter,1);
 assert.equal(api.projectListeningDataV3(legacy,A,4,true).anchor,undefined);
 assert.equal(api.projectListeningDataV3(tomb,A,4,true),undefined);
});

test('three-way latest-slot merge converges for all orders and associations including older recurring series and tombstone',()=>{
 const api=load(),a=archive(record({ms:1000})),b=archive(record({bookId:B,series:T,ms:100,lastAt:2000,revision:rev(2,2000)})),c=archive(record({ms:150,lastAt:3000,revision:rev(3,3000)}));
 const merge=api.mergeListeningDataV3,canonical=api.canonicalListeningDataV3;
 for(const values of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]){
  const [x,y,z]=values;assert.equal(canonical(merge(merge(x,y),z)),canonical(c));assert.equal(canonical(merge(x,merge(y,z))),canonical(c));
 }
 assert.equal(canonical(merge(c,c)),canonical(c));assert.throws(()=>merge(a,archive(record({ms:999}))),/conflict/);
 const tomb=api.clearListeningDataV3(rev(4,4000));for(const values of [[a,c,tomb],[tomb,a,c],[c,tomb,a]]){const [x,y,z]=values;assert.equal(canonical(merge(merge(x,y),z)),canonical(tomb));assert.equal(canonical(merge(x,merge(y,z))),canonical(tomb));}
});
