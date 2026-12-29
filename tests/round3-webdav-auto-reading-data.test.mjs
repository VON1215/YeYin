import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
function harness(){
 let allowed=false,ready=true,valid=true,commitWait, callbacks=0, tick=100000;const calls=[],timers=[];
 const local={books:[{id:'synthetic-book'}]},remote={books:[{id:'synthetic-book'},{id:'synthetic-remote'}]};
 const WebDavSync={ async readingDataAutoEnabled(){calls.push('consent');return allowed}, async readingDataConfiguration(){return {key:'fixture',destination:'https://example.invalid/archive'}},readingDataConfigurationCurrent(){return valid},
 async prepareReadingDataUpload(archive,key,dest,guard,automatic){assert.equal(archive,local);assert.equal(automatic,true);assert.ok(guard());calls.push('prepare');return{token:'test'}},
 async commitReadingDataUpload(token,key,dest,guard,automatic){assert.equal(automatic,true);calls.push('commit');if(commitWait)await commitWait;if(!guard())throw Error('cancel');return {archive:remote}},discard(){calls.push('discard')}};
 const ReadingDataOperations={idle:()=>ready,async snapshot(guard){assert.ok(guard());calls.push('snapshot');return local},async restore(a,prefs,guard){assert.ok(guard());assert.equal(prefs,true);assert.equal(a,remote);calls.push('restore');return {complete:true}}};
 const context={WebDavSync,ReadingDataOperations,ProgressAutoProvider:{exclusive:f=>f()},canonicalReadingDataArchive:JSON.stringify,Date:{now:()=>tick},setTimeout:(f)=>{timers.push(f);return timers.length},clearTimeout:()=>{}};
 const path='../entry/src/main/ets/service/WebDavAutoReadingData.ets';
 const src=readFileSync(new URL(path,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 vm.createContext(context);vm.runInContext(stripTypeScriptTypes(src)+';globalThis.Auto=WebDavAutoReadingData;',context);
 return {auto:context.Auto,calls,timers,enable:v=>allowed=v,ready:v=>ready=v,valid:v=>valid=v,block:p=>commitWait=p,callback:()=>callbacks++,callbacks:()=>callbacks,tick:n=>tick=n};
}
test('full auto denied by default, requires visible idle and separate consent',async()=>{
 const h=harness();await h.auto.requestSync();assert.deepEqual(h.calls,[]);
 h.auto.setShelfVisible(true,h.callback);await h.auto.requestSync();assert.deepEqual(h.calls,['consent']);
 h.enable(true);h.ready(false);await h.auto.requestSync();assert.deepEqual(h.calls,['consent']);
 h.ready(true);await h.auto.requestSync();assert.deepEqual(h.calls,['consent','consent','snapshot','prepare','commit','consent','restore','discard']);assert.equal(h.callbacks(),1);
});
test('shelf hide or revoked/changed consent during request rejects stale application',async()=>{
 for(const cancel of ['hide','config','consent']){
  const h=harness();h.enable(true);h.auto.setShelfVisible(true,h.callback);let resolve;h.block(new Promise(r=>resolve=r));const work=h.auto.requestSync();
  while(!h.calls.includes('commit'))await new Promise(r=>setImmediate(r));
  if(cancel==='hide')h.auto.setShelfVisible(false);if(cancel==='config')h.valid(false);if(cancel==='consent')h.enable(false);
  resolve();await work;assert.ok(!h.calls.includes('restore'));assert.equal(h.callbacks(),0);
 }
});
