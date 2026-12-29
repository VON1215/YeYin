import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';

const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
function harness(){
 const calls=[];
 const context={ReadingDataRestorePreview:class{},ReadingDataCompositeV3:class{},parseReadingDataCompositeV3:s=>JSON.parse(s),ReadingDataValidationTasks:{async composite(v){return JSON.parse(JSON.stringify(v))}},
   ReadingDataOperations:{idle:()=>true,async preview(a,p,g,complete){assert.ok(g());calls.push(['preview',complete]);return{};},async restore(a,p,g,complete){assert.ok(g());calls.push(['preview',complete]);calls.push(['restore',complete]);return{complete:true};}},
   ProgressAutoProvider:{exclusive:async f=>f(),huaweiConfigured:async()=>false,webDavConfigured:async()=>false,accountReadingInFlight:()=>false},
   WebDavSync:{compositeV3ConfigurationCurrent:()=>true,authorizeCompositeV3Apply:async()=>{}},
   ListeningDataV3Store:{},SystemVoiceDataV3Store:{},ReadingDataTocV3:{},ReadingDataShelfSortV3:{}};
 const source=read('service/ReadingDataCompositeOperationsV3.ets').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 vm.createContext(context);vm.runInContext(stripTypeScriptTypes(source)+';globalThis.ops=ReadingDataCompositeOperationsV3;globalThis.selection=new CompositeRestoreSelectionV3();',context);
 return {ops:context.ops,selection:context.selection,calls};
}
const fixture=()=>({reading:{books:[{id:'a'.repeat(64),parserVersion:6,marks:[{deleted:false}],notes:[]}],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]}});
test('only local annotation-only V3 preflight and commit select complete validation',async()=>{
 const h=harness(),a=fixture();
 await h.ops.preview(a,h.selection,()=>true,true);
 await h.ops.restoreLocal(a,h.selection,()=>true,true);
 assert.deepEqual(h.calls,[['preview',true],['preview',true],['restore',true]]);
});
test('remote, ordinary local, metadata/reset/tombstone and other domain archives keep conservative validation',async()=>{
 const h=harness();let a=fixture();await h.ops.preview(a,h.selection,()=>true);await h.ops.restoreLocked(a,h.selection,()=>true);await h.ops.restoreAutoLocked(a,h.selection,'f','https://fixture.invalid',1,()=>true);
 for(const mutate of [a=>a.reading.books[0].metadata={},a=>a.reading.books[0].progressReset={},a=>a.reading.books[0].marks[0].deleted=true,a=>a.reading.preferences.push({}),a=>a.listening={}] ){
   a=fixture();mutate(a);await h.ops.preview(a,h.selection,()=>true,true);
 }
 assert.ok(h.calls.length>=9);assert.ok(h.calls.every(x=>x[1]===false));
});
test('explicit local progress-only and mixed progress/annotation records select bounded validation',async()=>{
 const h=harness();const a=fixture();
 a.reading.books[0].progress={chapter:31,paragraph:0,character:0,lastRead:1000,readMs:0,progressBp:9000};
 await h.ops.preview(a,h.selection,()=>true,true);
 await h.ops.restoreLocal(a,h.selection,()=>true,true);
 assert.deepEqual(h.calls,[['preview',true],['preview',true],['restore',true]]);
 a.reading.books[0].marks=[];h.calls.length=0;
 await h.ops.preview(a,h.selection,()=>true,true);
 await h.ops.restoreLocal(a,h.selection,()=>true,true);
 assert.deepEqual(h.calls,[['preview',true],['preview',true],['restore',true]]);
 h.calls.length=0;await h.ops.preview(a,h.selection,()=>true);await h.ops.restoreLocked(a,h.selection,()=>true);
 assert.ok(h.calls.every(x=>x[1]===false));
 a.reading.books[0].progressReset={};h.calls.length=0;
 await h.ops.preview(a,h.selection,()=>true,true);assert.deepEqual(h.calls,[['preview',false]]);
 a.reading.books[0].progressReset=undefined;a.reading.books[0].progress=undefined;h.calls.length=0;
 await h.ops.preview(a,h.selection,()=>true,true);assert.deepEqual(h.calls,[['preview',false]]);
});
test('manual file UI passes local opt-in through preview and confirmed restore, remote UI does not',()=>{
 const local=read('pages/DataStorage.ets'),remote=read('pages/WebDavSettings.ets');
 assert.match(local,/ReadingDataCompositeOperationsV3\.preview\(decoded\.archive,selection,active,true\)/);
 assert.match(local,/answer\.index!==1[\s\S]*ReadingDataCompositeOperationsV3\.restoreLocal\(decoded\.archive,selection,active,true,decoded.unresolved\)/);
 assert.doesNotMatch(remote,/ReadingDataCompositeOperationsV3\.preview\([^\n]+,true\)/);
});
