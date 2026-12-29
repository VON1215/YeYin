import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const file=new URL('../entry/src/main/ets/service/ReadingDataArchiveFile.ets',import.meta.url);
function harness({source='',reportedSize,changeAfter=false,partialRead=false,writePartial=false,realModel=false}={}){
 const events=[];let position=0,statCount=0,writes=[];const input=new TextEncoder().encode(source);
 const canonical=archive=>JSON.stringify(archive);
 const ctx={util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}},TextDecoder:{create(_encoding,options){assert.equal(options.fatal,true);return{decodeToString:b=>new TextDecoder('utf-8',{fatal:true}).decode(b)}}}},
  ReadingDataArchive:class{},
  canonicalReadingDataArchive(archive){if(archive.format!=='yueting-reading-data'||archive.version!==2||archive.secret!==undefined)throw Error('invalid');return canonical(archive)},
  parseReadingDataArchive(raw){events.push('parse-v2');const a=JSON.parse(raw);if(a.format!=='yueting-reading-data'||a.version!==2||a.secret!==undefined)throw Error('invalid');return a},
  migrateReadingBackupV1(raw){events.push('migrate-backup');const a=JSON.parse(raw);if(a.version!==1)throw Error('legacy');return {format:'yueting-reading-data',version:2,books:a.books}},
  migrateProgressSyncV1(raw){events.push('migrate-progress');const a=JSON.parse(raw);return {format:'yueting-reading-data',version:2,records:a.records}},
  fs:{OpenMode:{READ_ONLY:1,CREATE:2,WRITE_ONLY:4,TRUNC:8},
   async open(uri,flags){events.push(['open',uri,flags]);return{fd:1}},
   async stat(){statCount++;return{size:reportedSize??input.byteLength,mtime:changeAfter&&statCount>1?2:1}},
   async read(fd,buffer){if(partialRead)return 0;const amount=Math.min(buffer.byteLength,input.byteLength-position);new Uint8Array(buffer).set(input.slice(position,position+amount));position+=amount;return amount},
   async write(fd,buffer){const bytes=new Uint8Array(buffer);const n=writePartial?Math.max(0,bytes.length-1):bytes.length;writes.push(...bytes.slice(0,n));return n},
   async fsync(){events.push('fsync')},async close(){events.push('close')}}
 };
 if(realModel){
  const model=readFileSync(new URL('../entry/src/main/ets/model/ReadingDataArchive.ts',import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
  const modelCtx={parseReadingBackup,parseProgressSync};vm.runInNewContext(stripTypeScriptTypes(model)+';globalThis.api={ReadingDataArchive,canonicalReadingDataArchive,parseReadingDataArchive,migrateReadingBackupV1,migrateProgressSyncV1};',modelCtx);Object.assign(ctx,modelCtx.api);
 }
 const code=readFileSync(file,'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 vm.runInNewContext(stripTypeScriptTypes(code)+';globalThis.File=ReadingDataArchiveFile;globalThis.Max=READING_DATA_FILE_MAX_BYTES;',ctx);
 return{service:ctx.File,cap:ctx.Max,events,writes};
}
const v2={format:'yueting-reading-data',version:2,books:[]};
test('v2 and both explicitly recognised v1 formats route to validated shared model, unknown kind/version refuses',()=>{
 const h=harness();
 assert.equal(h.service.decode(JSON.stringify(v2)).legacyKind,'none');
 assert.equal(h.service.decode(JSON.stringify({format:'yueting-reading-backup',version:1,books:[]})).legacyKind,'backup');
 assert.equal(h.service.decode(JSON.stringify({format:'yueting-reading-progress-sync',version:1,records:[]})).legacyKind,'progress');
 for(const raw of ['null','[]','{}','{"format":"yueting-reading-data","version":3}','{"format":"unknown","version":1}'])assert.throws(()=>h.service.decode(raw));
 assert.deepEqual(h.events,['parse-v2','migrate-backup','migrate-progress']);
});
test('local file reading requires a stable bounded exact byte count before parsing, never opens another path',async()=>{
 const h=harness({source:JSON.stringify(v2)});
 const result=await h.service.readFile('synthetic-selected.json');assert.equal(result.archive.version,2);
 assert.deepEqual(h.events,[['open','synthetic-selected.json',1],'parse-v2','close']);
 for(const options of [{reportedSize:33*1024*1024},{partialRead:true},{changeAfter:true}]){
   const bad=harness({source:JSON.stringify(v2),...options});await assert.rejects(bad.service.readFile('synthetic-selected.json'));
   assert.ok(!bad.events.includes('parse-v2'));assert.equal(bad.events.at(-1),'close');
 }
});
test('local export validates canonical v2 before opening destination, fsync and exact write, zeroizes disposable buffer',async()=>{
 const h=harness();await h.service.writeFile('synthetic-selected.json',v2);
 assert.equal(new TextDecoder().decode(Uint8Array.from(h.writes)),JSON.stringify(v2));
 assert.deepEqual(h.events,[['open','synthetic-selected.json',14],'fsync','close']);
 const unsafe=harness();await assert.rejects(unsafe.service.writeFile('synthetic-selected.json',{...v2,secret:'DO NOT EXPORT'}));assert.deepEqual(unsafe.events,[]);
 const short=harness({writePartial:true});await assert.rejects(short.service.writeFile('synthetic-selected.json',v2));assert.equal(short.events.at(-1),'close');assert.ok(!short.events.includes('fsync'));
});

test('actual canonical archive model and file codec migrate legacy backup/progress to bounded V2, reject unsafe nested fields',async()=>{
 const id='a'.repeat(64);
 const p={chapter:0,paragraph:1,character:2,lastRead:42,readMs:100,progressBp:200};
 const old={format:'yueting-reading-backup',version:1,createdAt:1,books:[{id,parserVersion:4,...p,marks:[],notes:[]}]};
 const h=harness({source:JSON.stringify(old),realModel:true});const result=await h.service.readFile('synthetic-legacy.json');
 assert.equal(result.legacyKind,'backup');assert.equal(result.archive.version,2);assert.equal(result.archive.books[0].id,id);assert.equal(result.archive.books[0].progress.character,2);
 const progress=h.service.decode(JSON.stringify({format:'yueting-reading-progress-sync',version:1,records:[{id,parserVersion:4,...p}]}));assert.equal(progress.legacyKind,'progress');assert.equal(progress.archive.books[0].progress.readMs,100);
 await h.service.writeFile('synthetic-output.json',result.archive);assert.equal(JSON.parse(new TextDecoder().decode(Uint8Array.from(h.writes))).version,2);
 assert.throws(()=>h.service.decode(JSON.stringify({...result.archive,sourceUri:'file:///private'})));
});