import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const text=readFileSync(new URL('../entry/src/main/ets/service/ReadingDataSyncOperationsV4.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
const data={portable:{reading:{}},unresolved:{records:[{legacyIdentity:'fixture'}]}};
function harness({conflict=false,partial=false,historyFailure=false,cancel=false}={}){
 const events=[];let active=true;
 const ctx={CompositeRestorePreviewV3:class{},CompositeRestoreResultV3:class{},validatedSyncV4:(p,u)=>({portable:p,unresolved:u}),
  ReadingDataCompositeOperationsV3:{idle:()=>true,async snapshot(){events.push('portable-snapshot');return data.portable},async preview(){events.push('portable-preview');return {}},async restoreLocked(){events.push('portable-write');return{complete:!partial}},async restoreAutoLocked(_p,_s,key,dest,epoch,g){assert.equal(key,'fixture');assert.equal(epoch,7);assert.ok(g());events.push('portable-write');return{complete:!partial}}},
  UnresolvedAnnotationStore:{async snapshot(){events.push('history-snapshot');return data.unresolved},async preview(_u,g){assert.ok(g());events.push('history-preview');if(conflict)throw Error('immutable conflict');if(cancel)active=false;return 1},async restore(_u,g){assert.ok(g());events.push('history-write');if(historyFailure)throw Error('failure');return 1}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(text)+';globalThis.ops=ReadingDataSyncOperationsV4;',ctx);return{ops:ctx.ops,events,active:()=>active};
}
test('V4 snapshot and preview include both independently validated domains',async()=>{const h=harness();const snap=await h.ops.snapshot(h.active);assert.deepEqual(JSON.parse(JSON.stringify(snap)),data);const p=await h.ops.preview(snap,{},h.active);assert.equal(p.unresolvedChanges,1);assert.deepEqual(h.events,['portable-snapshot','history-snapshot','history-preview','portable-preview']);});
test('immutable history conflict or cancellation before restore prevents all writes, on both local and authorized auto paths',async()=>{for(const options of [{conflict:true},{cancel:true}]){for(const auto of [false,true]){const h=harness(options);await assert.rejects(auto?h.ops.restoreAutoLocked(data,{},'fixture','https://fixture.invalid/v4',7,h.active):h.ops.restoreLocked(data,{},h.active));assert.deepEqual(h.events,['history-preview']);}}});
test('V4 never reports partial portable or unresolved failure as success; V3 missing domain never writes/deletes historical rows',async()=>{const a=harness({partial:true});const p=await a.ops.restoreLocked(data,{},a.active);assert.equal(p.complete,false);assert.deepEqual(a.events,['history-preview','portable-write']);const b=harness({historyFailure:true});const q=await b.ops.restoreAutoLocked(data,{},'fixture','https://fixture.invalid/v4',7,b.active);assert.equal(q.complete,false);assert.equal(q.unresolvedFailed,true);assert.deepEqual(b.events,['history-preview','portable-write','history-write']);const old=harness();const r=await old.ops.restoreLocked({...data,unresolved:{records:[]}}, {}, old.active);assert.equal(r.complete,true);assert.deepEqual(old.events,['portable-write']);});
