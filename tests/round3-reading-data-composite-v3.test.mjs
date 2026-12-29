import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { parseReadingBackup } from '../entry/src/main/ets/model/ReadingBackup.ts';
import { parseProgressSync } from '../entry/src/main/ets/model/ProgressSync.ts';
function api(){
 const ctx={parseReadingBackup,parseProgressSync};vm.createContext(ctx);
 const file=name=>fs.readFileSync(new URL('../entry/src/main/ets/model/'+name,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const load=(name,exports)=>Object.assign(ctx,vm.runInContext(stripTypeScriptTypes('(function(){'+file(name)+'\nreturn {'+exports+'};})()'),ctx));
 load('ReadingDataArchive.ts','ReadingDataArchive,READING_DATA_MAX_BYTES,READING_DATA_MAX_BOOKS,readingDataUtf8Bytes,readingDataBookIdValid,ReadingDataRevision,validateReadingDataRevision,compareReadingDataRevision,parseReadingDataArchive,canonicalReadingDataArchive,mergeReadingDataArchives,migrateReadingBackupV1,migrateProgressSyncV1');
 load('ListeningDataV3.ts','ListeningDataV3Archive,parseListeningDataV3,mergeListeningDataV3');
 load('SystemVoiceDataV3.ts','SystemVoiceDataV3Archive,parseSystemVoiceDataV3,mergeSystemVoiceDataV3');
 load('ReadingDataTocV3.ts','TocDataV3Archive,parseTocDataV3,mergeTocDataV3');
 load('ReadingDataShelfSortV3.ts','ShelfSortDataV3Archive,parseShelfSortDataV3,mergeShelfSortDataV3');
 load('ReadingDataCompositeV3.ts','ReadingDataCompositeV3,READING_DATA_COMPOSITE_MAX_BYTES,parseReadingDataCompositeV3,canonicalReadingDataCompositeV3,mergeReadingDataCompositeV3,decodeReadingDataCompositeV3');
 ctx.api=ctx;
 return ctx.api;
}
const raw=(x)=>JSON.stringify(x),plain=x=>JSON.parse(raw(x));
const base={format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]};
const emptyListening={format:'yueting-listening-data',version:3};
const composite=(extra={})=>({format:'yueting-reading-data',version:3,reading:base,...extra});
test('V3 validates nested versions and strictly refuses unimplemented extension keys or inherited credentials',()=>{
 const a=api();assert.deepEqual(plain(a.parseReadingDataCompositeV3(raw(composite({listening:emptyListening})))),composite({listening:emptyListening}));
 for(const bad of [composite({listening:null}),composite({listening:{...emptyListening,version:2}}),composite({listening:{...emptyListening,password:'secret'}}),
   composite({voice:{id:'remote'}}),composite({uri:'file:///private'}),composite({reading:{...base,credentials:{secret:'x'}}}),{...composite(),version:4}, {...composite(),reading:null}])assert.throws(()=>a.parseReadingDataCompositeV3(raw(bad)));
});
test('V2 migration retains base and does not fabricate listening fields; explicit empty domain is not a deletion',()=>{
 const a=api(),v=a.decodeReadingDataCompositeV3(raw(base));assert.equal(v.legacyVersion,2);assert.deepEqual(plain(v.archive),composite());
 assert.equal(a.decodeReadingDataCompositeV3(raw(composite({listening:emptyListening}))).legacyVersion,0);
 assert.deepEqual(plain(a.mergeReadingDataCompositeV3(composite(),composite({listening:emptyListening}))),composite({listening:emptyListening}));
 assert.deepEqual(plain(a.mergeReadingDataCompositeV3(composite({listening:emptyListening}),composite())),composite({listening:emptyListening}));
 assert.throws(()=>a.decodeReadingDataCompositeV3(raw({...base,version:999})));
});
test('canonical composite is deterministic, round-trips without unknown fields and observes shared UTF-8 budget',()=>{
 const a=api();const v=composite({listening:emptyListening});assert.equal(a.canonicalReadingDataCompositeV3(a.parseReadingDataCompositeV3(a.canonicalReadingDataCompositeV3(v))),a.canonicalReadingDataCompositeV3(v));
 const x={...v,reading:{...base,preferences:[{key:'fontSize',value:24,revision:{writer:'',counter:0,time:0}}]}};
 assert.equal(a.canonicalReadingDataCompositeV3(a.mergeReadingDataCompositeV3(v,x)),a.canonicalReadingDataCompositeV3(a.mergeReadingDataCompositeV3(x,v)));
 assert.throws(()=>a.parseReadingDataCompositeV3(' '.repeat(32*1024*1024)+raw(v)));
});
test('all approved typed sections survive merge; legacy absence cannot erase latest listening/voice/TOC/group ordering',()=>{
 const a=api(),revision={writer:'',counter:0,time:0},id='a'.repeat(64);
 const listening={...emptyListening,latest:{bookId:id,ms:87000,lastAt:100,revision,deleted:false}};
 const systemVoices={format:'yueting-system-voice-data',version:3,profiles:[{id:'system:13',name:'Sample voice',speed:1.1,enabled:true,hidden:false,revision}]};
 const toc={format:'yueting-toc-data',version:3,records:[{bookId:id,parserVersion:5,tocVersion:1,collapsed:['toc_0'],revision}]};
 const shelfSort={format:'yueting-shelf-sort-data',version:3,records:[{groupId:'group-demo',mode:'recent',revision}]};
 const v=composite({listening,systemVoices,toc,shelfSort});
 assert.deepEqual(plain(a.mergeReadingDataCompositeV3(v,composite())),v);
 assert.deepEqual(plain(a.mergeReadingDataCompositeV3(composite(),v)),v);
 for (const bad of [composite({systemVoices:{...systemVoices,profiles:[{...systemVoices.profiles[0],id:'remote:token'}]}}),composite({toc:{...toc,records:[{...toc.records[0],path:'file:///private'}]}}),composite({shelfSort:{...shelfSort,records:[{...shelfSort.records[0],groupId:'file:///private'}]}})])assert.throws(()=>a.parseReadingDataCompositeV3(raw(bad)));
});test('real V3 selected-file codec validates nested fields before opening destination and refuses changed source',async()=>{
 const ctx=api(),events=[],writes=[];let pos=0,stats=0,changed=false,short=false,output=false;
 const old=JSON.stringify(base),source=new TextEncoder().encode(old);
 ctx.util={TextEncoder:class{encodeInto(v){return new TextEncoder().encode(v)}},TextDecoder:{create:(_,opt)=>({decodeToString:b=>new TextDecoder('utf-8',opt).decode(b)})}};
 ctx.fs={OpenMode:{READ_ONLY:1,READ_WRITE:16},async open(uri,flags){events.push(['open',uri,flags]);output=uri.includes('output');assert.equal(flags,output?16:1);return{fd:1}},
 async stat(){return{size:output?writes.length:source.length,mtime:changed&&++stats>1?2:1}},async read(fd,b){if(short)return 0;const n=Math.min(b.byteLength,source.length-pos);new Uint8Array(b).set(source.slice(pos,pos+n));pos+=n;return n},
 async write(fd,b){writes.push(...new Uint8Array(b));return b.byteLength},async fsync(){events.push('fsync')},async close(){events.push('close')}};
 const code=fs.readFileSync(new URL('../entry/src/main/ets/service/ReadingDataCompositeFileV3.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 vm.runInContext(stripTypeScriptTypes(code)+';globalThis.File=ReadingDataCompositeFileV3;',ctx);
 const decoded=await ctx.File.readFile('synthetic-input.json');assert.equal(decoded.legacyVersion,2);assert.equal(decoded.archive.listening,undefined);
 await ctx.File.writeFile('synthetic-output.json',decoded.archive);assert.equal(JSON.parse(new TextDecoder().decode(Uint8Array.from(writes))).version,3);
 assert.ok(events.includes('fsync'));const count=events.length;
 await assert.rejects(ctx.File.writeFile('synthetic-output.json',{...decoded.archive,credential:'forbidden'}));assert.equal(events.length,count);
 pos=0;changed=true;await assert.rejects(ctx.File.readFile('synthetic-input.json'));assert.equal(events.at(-1),'close');
 pos=0;short=true;await assert.rejects(ctx.File.readFile('synthetic-input.json'));assert.equal(events.at(-1),'close');
});