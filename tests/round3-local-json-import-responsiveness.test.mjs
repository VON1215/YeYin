import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {Worker} from 'node:worker_threads';
const root=new URL('../entry/src/main/ets/',import.meta.url);
const read=p=>fs.readFileSync(new URL(p,root),'utf8');
const clean=p=>read(p).replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'').replace(/^@Concurrent\s*$/gm,'');
const A='a'.repeat(64),B='b'.repeat(64),rev={writer:'',counter:0,time:0};
const data=()=>{
 const marks=[],notes=[];
 for(let i=0;i<3000;i++){
  marks.push({id:A+':mark'+i,chapter:1,paragraph:i,character:2,quote:'synthetic quote '+i,text:'',revision:rev,deleted:false});
  notes.push({id:A+':note'+i,chapter:2,paragraph:i,character:3,quote:'synthetic quote '+i,text:'synthetic note '+i,revision:rev,deleted:false});
 }
 return {format:'yueting-reading-data',version:2,books:[
  {id:A,parserVersion:4,marks,notes,progress:{chapter:1,paragraph:2,character:3,lastRead:100,readMs:60,progressBp:500}},
  {id:B,parserVersion:7,marks:[],notes:[{id:B+':note',chapter:8,paragraph:9,character:10,quote:'unmatched fixture',text:'retained',revision:rev,deleted:false}]}],
  groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[{key:'fontSize',value:24,revision:rev}]};
};
const workerCode="const {parentPort,workerData}=require('node:worker_threads'); const {stripTypeScriptTypes}=require('node:module'); const vm=require('node:vm'); const context=vm.createContext({}); vm.runInContext(stripTypeScriptTypes(workerData.code)+';globalThis.prepare=prepareReadingWorker;',context); parentPort.postMessage({phase:'started'}); try{const start=performance.now(),output=context.prepare(workerData.input);parentPort.postMessage({phase:'done',output,time:performance.now()-start});}catch(e){parentPort.postMessage({phase:'error',message:String(e.message)})}";

async function runInWorker(input){
 const code=clean('model/ReadingDataArchive.ts')+'\n'+clean('model/ReadingDataValidationTypes.ts')+'\n'+clean('service/ReadingDataValidationTasks.ets');
 let ticks=0,interval,worker;
 try{
  const result=await new Promise((resolve,reject)=>{
   worker=new Worker(workerCode,{eval:true,workerData:{code,input}});
   worker.on('error',reject);
   worker.on('message',r=>{if(r.phase==='started'){interval=setInterval(()=>ticks++,1);}
    else if(r.phase==='error'){reject(Error(r.message));}else{resolve(r);}});
  });
  return {...result,ticks};
 }finally{clearInterval(interval);await worker?.terminate();}
}
test('actual preparation function preserves 6001 annotations/anchors in a real Worker and allows host timer callbacks',async(t)=>{
 const input=data(),result=await runInWorker(input),out=result.output;
 assert.equal(out.scope.marks,3000);assert.equal(out.scope.notes,3001);
 assert.equal(out.books.books[0].notes.find(n=>n.id===A+':note2999').paragraph,2999);
 assert.equal(out.books.books[1].id,B);assert.equal(out.books.books[1].notes[0].character,10);
 assert.equal(out.preferences.preferences[0].value,24);assert.ok(result.ticks>0);
 t.diagnostic('synthetic Worker preparation '+result.time.toFixed(1)+' ms, host timer callbacks '+result.ticks+'; not a device benchmark');
});
test('worker rechecks the full strict schema, including hidden nonportable keys and divergent identity',async()=>{
 const malformed=data();malformed.books[0].notes[0].uri='file:///fixture';
 await assert.rejects(runInWorker(malformed),/Invalid or incompatible/);
});
test('production entry actually dispatches CPU work to @Concurrent TaskPool, not an await-only UI loop',()=>{
 const file=read('service/LocalReadingDataFileV4.ets'),tasks=read('service/ReadingDataValidationTasks.ets');
 assert.match(file,/@Concurrent\s+async function readLocalBackupWorker[\s\S]*decodeLocalReadingDataV4\(await ReadingDataCompositeFileV3\.readRawFile\(uri\)\)/);
 assert.match(file,/taskpool\.execute\(new taskpool\.Task\(readLocalBackupWorker,uri\)\)/);
 assert.match(tasks,/@Concurrent\s+function prepareReadingWorker[\s\S]*parseReadingDataArchive\(JSON\.stringify\(value\)\)/);
 assert.match(tasks,/taskpool\.execute\(new taskpool\.Task\(prepareReadingWorker,value\)\)/);
 assert.doesNotMatch(tasks,/Library|AppStorage|relationalStore|UIContext/);
 const composite=read('service/ReadingDataCompositeOperationsV3.ets');
 assert.equal((composite.match(/await ReadingDataValidationTasks\.composite\(archive\)/g)||[]).length,2);
 const store=read('service/UnresolvedAnnotationStore.ets');
 assert.match(store,/ids\.length>=128\|\|chars>=262144/);assert.match(store,/await ReadingDataValidationTasks\.unresolvedMerge/);
 assert.match(store,/written%128===0[\s\S]*setTimeout\(done,0\)/);
});

test('data export worker combines three validated disjoint domains before one large merge with identical pending register semantics',t=>{
 const vmCode=clean('model/ReadingDataArchive.ts')+'\n'+clean('model/ReadingDataValidationTypes.ts')+'\n'+clean('service/ReadingDataValidationTasks.ets');
 const ctx=vm.createContext({});vm.runInContext(stripTypeScriptTypes(vmCode)+';globalThis.merge=mergeReadingDataArchives;globalThis.snapshot=mergeSnapshotWorker;',ctx);
 const base=data();base.groups=[{id:'pending-old',name:'Pending',revision:rev,deleted:false}];
 const empty=()=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]});
 const org=empty();org.groups=[{id:'root',name:'Root',revision:rev,deleted:false}];
 const rules=empty();rules.rules=[{bookId:A,from:'before',to:'after',position:0,revision:rev,deleted:false}];
 const prefs=empty();prefs.preferences=[{key:'fontSize',value:24,revision:rev}];
 const extras=[org,rules,prefs];let start=performance.now(),legacy=base;
 for(const e of extras)legacy=ctx.merge(legacy,e);
 const oldMs=performance.now()-start;start=performance.now();const now=ctx.snapshot(base,extras),newMs=performance.now()-start;
 assert.equal(JSON.stringify(now),JSON.stringify(legacy));assert.equal(now.books[1].notes[0].quote,'unmatched fixture');
 assert.throws(()=>ctx.snapshot(base,[{...org,preferences:prefs.preferences},rules,prefs]),/allowlist/);
 const wrong=empty();wrong.preferences=[{key:'fontSize',value:25,revision:rev}];
 assert.throws(()=>ctx.snapshot(base,[org,rules,wrong]),/conflict/i);
 t.diagnostic('desktop 6001 annotation export-domain merge old '+oldMs.toFixed(1)+' ms, combined '+newMs.toFixed(1)+' ms; not device timing');
});
