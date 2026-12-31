import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {getActualV3Api} from '../scripts/duokan-migrate-v3.mjs';

function api(){
 const ctx={...getActualV3Api()};vm.createContext(ctx);
 const load=(name,ex)=>{const source=fs.readFileSync(new URL('../entry/src/main/ets/model/'+name,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');Object.assign(ctx,vm.runInContext(stripTypeScriptTypes('(function(){'+source+'\nreturn {'+ex+'};})()'),ctx));};
 load('ReadingDataCompositeV3.ts','ReadingDataCompositeV3,READING_DATA_COMPOSITE_MAX_BYTES,parseReadingDataCompositeV3,canonicalReadingDataCompositeV3,mergeReadingDataCompositeV3,decodeReadingDataCompositeV3');
 load('UnresolvedAnnotations.ts','UnresolvedAnnotationArchive,parseUnresolvedAnnotationArchive,mergeUnresolvedAnnotationArchives');
 load('LocalReadingDataV4.ts','decodeLocalReadingDataV4,encodeLocalReadingDataV4');return ctx;
}
const base=()=>({format:'yueting-reading-data',version:3,reading:{format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]}});
const rawRecord=()=>({legacyIdentity:'a'.repeat(64),source:'duokan.android.bookshelf',sourceRecordId:1,sourceBookId:10,sourceAnnotationUuid:'fixture',type:'BOOKMARK',originalRange:'[{"byte_offset":1}]',originalSample:'Original fixture',originalBody:null,addedDate:1,modifiedDate:2,reason:'unmatched-source-book'});
const side=()=>({format:'yueting-unresolved-annotation-sidecar',version:1,records:[rawRecord()]});
const plain=x=>JSON.parse(JSON.stringify(x));
test('local V4 can round-trip complete portable + unresolved source without network V3 silently accepting it',()=>{
 const a=api(),raw=a.encodeLocalReadingDataV4(base(),side());const blob=JSON.parse(raw);
 assert.equal(blob.format,'yueting-local-reading-data');assert.equal(blob.version,4);assert.deepEqual(blob.portable,base());assert.equal(blob.unresolved.records.length,1);
 const decoded=a.decodeLocalReadingDataV4(raw);assert.deepEqual(plain(decoded.archive),base());assert.equal(decoded.unresolved.records[0].originalRange,rawRecord().originalRange);
 assert.throws(()=>a.parseReadingDataCompositeV3(raw));assert.throws(()=>a.parseReadingDataCompositeV3(JSON.stringify({...base(),unresolved:side()})));
});
test('local sidecar-only input does not fabricate book IDs or change other domains; legacy V3 remains readable',()=>{
 const a=api();const decoded=a.decodeLocalReadingDataV4(JSON.stringify(side()));assert.deepEqual(plain(decoded.archive),base());assert.equal(decoded.unresolved.records.length,1);
 const old=a.decodeLocalReadingDataV4(JSON.stringify(base()));assert.deepEqual(plain(old.archive),base());assert.equal(old.unresolved,undefined);
 const empty=a.encodeLocalReadingDataV4(base(),{...side(),records:[]});const encoded=JSON.parse(empty);assert.equal(encoded.version,4);assert.deepEqual(encoded.portable,base());assert.deepEqual(encoded.unresolved.records,[]);assert.deepEqual(plain(a.decodeLocalReadingDataV4(empty).archive),base());
});
test('V4 preflight rejects unknown sections, invalid portable data, and invalid unresolved section',()=>{
 const a=api(),good=JSON.parse(a.encodeLocalReadingDataV4(base(),side()));
 for(const bad of [{...good,credentials:'no'},{...good,version:3},{...good,portable:{...base(),uri:'file:///original'}},{...good,unresolved:{...side(),records:[{...rawRecord(),anchor:{chapter:0}}]}}])assert.throws(()=>a.decodeLocalReadingDataV4(JSON.stringify(bad)));
});
test('network V4 uses strict dedicated codec instead of permissive local file decoder',()=>{
 const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');const local=read('pages/DataStorage.ets'),web=read('service/WebDavSync.ets');
 assert.match(local,/LocalReadingDataFileV4\.readFile/);assert.match(local,/LocalReadingDataFileV4\.writeFile/);assert.match(local,/UnresolvedAnnotationStore\.previewLocal[\s\S]*answer\.index!==1[\s\S]*restoreLocal\(decoded.archive,selection,active,true,decoded.unresolved\)/);assert.match(local,/UnresolvedAnnotationStore\.snapshot/);
 assert.match(web,/parseSyncV4/);assert.match(web,/verifySyncV4Identities/);assert.doesNotMatch(web,/decodeLocalReadingDataV4|LocalReadingDataFileV4/);
});

test('fresh empty V4 writes a readable canonical file under picker READ_WRITE-only permission; short writes stay exact',async()=>{
 const ctx=api(),raw=ctx.encodeLocalReadingDataV4(base(),{...side(),records:[]});
 const original=new TextEncoder().encode(raw);let disk=new Uint8Array(0),writes=0;
 const fake={OpenMode:{READ_WRITE:2,READ_ONLY:0},async open(_uri,mode){assert.equal(mode,2);return{fd:8}},async stat(){return{size:disk.length}},async write(_fd,buffer,opts){
   const count=Math.min(opts.length,17),end=opts.offset+count,next=new Uint8Array(end);next.set(disk);next.set(new Uint8Array(buffer).subarray(0,count),opts.offset);disk=next;writes++;return count;
 },async fsync(){},async truncate(_,n){disk=disk.slice(0,n)},async close(){}};
 ctx.fs=fake;const source=fs.readFileSync(new URL('../entry/src/main/ets/service/ReadingDataCompositeFileV3.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 vm.runInContext(stripTypeScriptTypes(source)+';globalThis.file=ReadingDataCompositeFileV3;',ctx);
 const bytes=original.slice();await ctx.file.writeRawBytes('fixture-picker',bytes);assert.ok(writes>1);assert.deepEqual(disk,original);assert.ok(bytes.every(x=>x===0));
 assert.deepEqual(plain(ctx.decodeLocalReadingDataV4(new TextDecoder().decode(disk)).archive),base());
 const existing=disk.slice();await assert.rejects(ctx.file.writeRawBytes('fixture-picker',original.slice()),/new empty/);assert.deepEqual(disk,existing);
 disk=new Uint8Array(0);writes=0;const oldWrite=fake.write;fake.write=async(...args)=>writes?0:oldWrite(...args);
 await assert.rejects(ctx.file.writeRawBytes('fixture-picker',original.slice()),/Incomplete/);assert.equal(disk.length,0);
});
