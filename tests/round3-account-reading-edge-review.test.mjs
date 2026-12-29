import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import * as progress from '../entry/src/main/ets/model/ProgressSync.ts';

function loadModel() {
  const source = readFileSync(new URL('../entry/src/main/ets/model/AccountReadingSync.ts', import.meta.url), 'utf8');
  const context = {...progress};
  vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import\s+[\s\S]*?from '\.\/ProgressSync';\r?\n/, '').replace(/^export /gm, '') + '\nglobalThis.model = { summarizeAccountReading, planAccountReadingSync };'), context);
  return context.model;
}

test('an ordinary local backup copied after account sync cannot count already-uploaded time twice', () => {
  const {planAccountReadingSync} = loadModel();
  const min = 60000;
  const bookId = 'a'.repeat(64);
  // A enables cloud on a 30-minute legacy book, then reads 25 minutes.
  // A exports its ordinary full local backup (books.read_ms = 55 min).
  // Fresh B imports the backup before its first Huawei opt-in. Its migration
  // sees 55 minutes in books.read_ms, but none of that is new reading.
  const a = {writer:'74cf4571-d70f-4dae-bf50-eebb130df1d3',bookId,parserVersion:4,baselineMs:30*min,addedMs:25*min,position:null};
  const b = {writer:'b06ad77e-9da5-41bd-98a5-216b20868e8b',bookId,parserVersion:4,baselineMs:0,addedMs:0,position:null};
  // This test documents a cross-backup provenance requirement, not a claim
  // that the two counters alone can mathematically distinguish every case.
  // If the solution changes the schema, use explicit copied-time provenance.
  const remote=[{recordKey:'1'.repeat(64),payload:JSON.stringify(a)}];
  const plan=planAccountReadingSync([b],remote,['2'.repeat(64)],b.writer,[{bookId,legacyMs:55*min,importedMs:0}]);
  assert.equal(plan.totalMs,55*min);
  assert.equal(plan.localTimes[0].baselineMs,30*min);
});

function heldTransport(sdk, failStop = false) {
  const source = readFileSync(new URL('../entry/src/main/ets/service/HuaweiAccountReadingTransport.ets', import.meta.url), 'utf8');
  const events=[]; const callbacks=[]; const timers=[];
  const store={
    async executeSql(){},
    async querySql(){return {goToFirstRow:()=>false,close(){}};},
    async setDistributedTables(){},
    async cloudSync(mode,tables,callback){events.push('cloud');callbacks.push(callback);},
    async stopCloudSync(){events.push('stop'); if(failStop) throw Error('synthetic stop failed');},
    async close(){events.push('close');},
  };
  const context={
    ACCOUNT_READING_MAX_ROWS:10000,ACCOUNT_READING_MAX_PAYLOAD:1024,
    AccountReadingCloudRow:class{},deviceInfo:{sdkApiVersion:sdk},canIUse:()=>true,
    fs:{accessSync:()=>events.includes('open')},
    relationalStore:{SecurityLevel:{S1:1},DistributedType:{DISTRIBUTED_CLOUD:1},Progress:{SYNC_FINISH:2},ProgressCode:{SUCCESS:0},SyncMode:{SYNC_MODE_CLOUD_FIRST:6,SYNC_MODE_NATIVE_FIRST:5},async getRdbStore(){events.push('open');return store;},async deleteRdbStore(){events.push('drop');}},
    setTimeout(fn){timers.push(fn);return timers.length-1;},clearTimeout(){},
  };
  vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,''))+'\nglobalThis.transport=HuaweiAccountReadingTransport;',context);
  return {transport:context.transport,events,callbacks,timers};
}
const tick=()=>new Promise(setImmediate);

for(const [sdk,mode] of [[23,'timeout'],[26,'failed native stop']]) {
  test(`cloud staging must remain quarantined until terminal native callback after ${mode}`,async()=>{
    const h=heldTransport(sdk,mode==='failed native stop');
    const finished=h.transport.exchange({databaseDir:'/fixture'},async()=>[],()=>true).then(()=>({ok:true}),error=>({ok:false,error}));
    await tick();
    // An SDK gate that refuses incapable hardware is acceptable, provided no
    // native session was initiated and no local staging was opened.
    if (!h.callbacks.length) {assert.equal((await finished).ok,false);assert.equal(h.events.includes('open'),false);return;}
    assert.equal(h.callbacks.length,1);
    let stop;
    if(mode==='timeout') h.timers[0](); else stop=h.transport.cancel().catch(()=>{});
    await tick();
    const premature=h.events.filter(value=>value==='close'||value==='drop');
    // Supply the native terminal signal so safe draining implementations can
    // release their staging without leaving this regression test hanging.
    h.callbacks[0]({schedule:2,code:0,details:{}});
    await finished;if(stop) await stop;
    assert.deepEqual(premature,[],'closing/deleting staging while cloudSync may still be active is not isolated');
  });
}
