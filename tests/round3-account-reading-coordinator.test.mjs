import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const newKey='huaweiAccountReadingConsentV2',oldKey='huaweiCloudProgressConsentV1',webKey='webDavCompositeV4AutoConsent';
const a='a'.repeat(64),b='b'.repeat(64);
const tick=()=>new Promise(setImmediate);
function load(file,clazz,ctx){const src=readFileSync(new URL('../entry/src/main/ets/service/'+file+'.ets',import.meta.url),'utf8');vm.runInNewContext(stripTypeScriptTypes(src.replace(/^import\s+[\s\S]*?;\r?\n/gm,'').replace(/^export /gm,''))+'\nglobalThis.'+clazz+'='+clazz+';',ctx);}
function fixture({marker='development-v2',provision='debug',declared=true,preferences={},scope=a,restoreScope='',deferredRestore=false,uploaded=0,transportFail=false,applyFail=false}={}){
  const pref=new Map(Object.entries(preferences)),events=[],timers=[];
  let generation=1,identity,release,finishRestore; const restoreHold=new Promise(resolve=>finishRestore=resolve);
  const hold=new Promise(resolve=>release=resolve);
  const ctx={
    bundleManager:{BundleFlag:{GET_BUNDLE_INFO_WITH_APPLICATION:1,GET_BUNDLE_INFO_WITH_HAP_MODULE:2,GET_BUNDLE_INFO_WITH_METADATA:32},ModuleType:{ENTRY:1},async getBundleInfoForSelf(){return {appInfo:{cloudStructuredDataSyncEnabled:declared,appProvisionType:provision},hapModulesInfo:[{type:1,metadata:marker?[{name:'yuetingAccountReadingCloud',value:marker}]:[]}]}}},
    Library:{context:{},async readSettingsPreference(k,f){return pref.get(k)??f},async saveSettingsPreference(k,v){pref.set(k,v)},clearAccountReadingScope(){events.push('clear');identity=undefined},accountReadingLastSyncAt:()=>0,accountReadingScopeActive(s){return !!identity?.()&&s===scope},async resumeAccountReadingScope(){},async activateAccountReading(s,i,g=i){assert.equal(s,scope);assert.ok(i()&&g());identity=i;events.push('activate')},async accountReadingSnapshot(s,w,g){assert.ok(g());return {contributions:[],floors:[]}},async applyAccountReading(s,p,t,l,times,at,g){assert.ok(g());if(applyFail)throw Error('apply failed');events.push('apply')}},
    HuaweiCloudProgressStatus:class{},HuaweiCloudProgress:{inFlight:()=>false,async setEnabled(value){assert.equal(value,false);pref.set(oldKey,'');events.push('legacy-disabled')}},
    HuaweiAccount:{currentSyncScope:()=>scope,sessionGeneration:()=>generation,async restore(){events.push('restore');if(deferredRestore)await restoreHold;if(restoreScope){scope=restoreScope;++generation}}},
    HuaweiAccountReadingTransport:{supported:()=>true,async cancel(){events.push('cancel')},async exchange(c,planner,g){assert.ok(g());events.push('exchange');await planner([]);await hold;if(!g()||transportFail)throw Error('canceled');return uploaded}},
    util:{generateRandomUUID:()=> '74cf4571-d70f-4dae-bf50-eebb130df1d3'},
    accountReadingWriterAddedMs:()=>0,planAccountReadingSync:()=>({progress:{records:[]},totalMs:0,writes:[],contributions:[],localTimes:[]}),
    AppStorage:{setOrCreate(key,value){if(key==="huaweiShelfSyncPhase")events.push("phase:"+value)}},
    setTimeout(fn){timers.push(fn);return timers.length-1},clearTimeout(){},Date,
  };
  vm.createContext(ctx);load('ProgressAutoProvider','ProgressAutoProvider',ctx);load('HuaweiAccountReadingSync','HuaweiAccountReadingSync',ctx);
  return{context:ctx.Library.context,finishRestore,sync:ctx.HuaweiAccountReadingSync,provider:ctx.ProgressAutoProvider,pref,events,timers,release,identity:()=>identity?.(),change(newScope){scope=newScope;++generation}};
}

test('cloud enrollment marker and signed environment must match before any account ledger activation or native exchange',async()=>{
  for(const options of [{marker:''},{provision:'release'},{marker:'production-v2'},{marker:'production-v2',provision:'release',declared:false},{declared:false}]){
    const h=fixture(options);assert.equal((await h.sync.status()).available,false);await assert.rejects(h.sync.setEnabled(true));assert.ok(!h.events.includes('activate'));assert.ok(!h.events.includes('exchange'));
  }
  const module=readFileSync(new URL('../entry/src/main/module.json5',import.meta.url),'utf8');
  assert.match(module,/"name"\s*:\s*"yuetingAccountReadingCloud"\s*,\s*"value"\s*:\s*"production-v2"/, 'new app has its own authorized production deployment');
});

test('older grants, foreign accounts and WebDAV remain mutually exclusive; disable is explicit and clears old grants',async()=>{
  for(const preferences of [{[webKey]:'enabled'},{[oldKey]:'enabled'},{[newKey]:b}]){
    const h=fixture({preferences});assert.equal((await h.sync.status()).available,false);await assert.rejects(h.sync.setEnabled(true));assert.ok(!h.events.includes('activate'));
  }
  const h=fixture({preferences:{[oldKey]:'enabled'}});assert.equal((await h.sync.status()).enabled,true);
  await h.sync.setEnabled(false);assert.equal(h.pref.get(oldKey),'');assert.equal((await h.sync.status()).enabled,false);
  await h.sync.setEnabled(true);assert.equal(await h.provider.huaweiConfigured(),true);assert.equal(h.pref.get(newKey),a);
});

test('identity is valid outside shelf, but account change invalidates it and holds other providers off until transport drains',async()=>{
  const h=fixture();await h.sync.setEnabled(true);
  assert.equal(h.identity(),true,'verified scope stays active while the reader is outside the shelf');
  h.sync.setShelfVisible(true,()=>h.events.push('refresh'));assert.equal(h.timers.length,1);h.timers[0]();await tick();
  assert.ok(h.events.includes('exchange'));h.change(b);h.sync.setShelfVisible(false);
  assert.equal(h.identity(),false,'prior generation cannot write to an account after switching');
  await h.sync.setEnabled(false);assert.equal(h.pref.get(newKey),'');
  assert.equal(await h.provider.huaweiConfigured(),true,'native drain remains mutually exclusive even after grant revocation');
  h.release();await tick();await tick();assert.equal(await h.provider.huaweiConfigured(),false);
  assert.ok(!h.events.includes('apply'));assert.ok(!h.events.includes('refresh'));
});

test('cold Reader local restore is independent of the shelf and native cloud; valid existing grant is single-flight',async()=>{
  const h=fixture({preferences:{[newKey]:a},scope:'',restoreScope:a});
  await Promise.all([h.sync.restoreLocalScope(h.context),h.sync.restoreLocalScope(h.context)]);
  assert.equal(h.events.filter(e=>e==='restore').length,1);assert.equal(h.events.filter(e=>e==='activate').length,1);
  assert.equal(h.identity(),true);assert.ok(!h.events.includes('exchange'));assert.equal(h.timers.length,0);
  const none=fixture({scope:''});await none.sync.restoreLocalScope(none.context);assert.ok(!none.events.includes('restore'));assert.ok(!none.events.includes('activate'));
});

test('a suspended foreground restore cannot activate a stale account session; next foreground retries independently',async()=>{
  const h=fixture({preferences:{[newKey]:a},scope:'',restoreScope:a,deferredRestore:true});let oldActive=true;
  const old=h.sync.restoreLocalScope(h.context,()=>oldActive);await tick();assert.ok(h.events.includes('restore'));
  oldActive=false;const next=h.sync.restoreLocalScope(h.context,()=>true);h.finishRestore();await old;await next;
  assert.equal(h.events.filter(e=>e==='activate').length,1);assert.equal(h.identity(),true);assert.ok(!h.events.includes('exchange'));
  const mismatched=fixture({preferences:{[newKey]:a},scope:b});await mismatched.sync.restoreLocalScope(mismatched.context);assert.ok(!mismatched.events.includes('activate'));
});

test('production marker is available only to the signed release, never starts without explicit grant',async()=>{
  const h=fixture({marker:'production-v2',provision:'release'});
  assert.equal((await h.sync.status()).available,true);
  assert.equal((await h.sync.status()).enabled,false);
  h.sync.setShelfVisible(true);
  await h.timers[0]();await tick();
  assert.ok(!h.events.includes('activate'));assert.ok(!h.events.includes('exchange'));
  await h.sync.setEnabled(true);
  assert.equal(h.pref.get(newKey),a);assert.ok(h.events.includes('activate'));
  const blocked=fixture({marker:'production-v2',provision:'release',preferences:{[webKey]:'enabled'}});
  await assert.rejects(blocked.sync.setEnabled(true));assert.ok(!blocked.events.includes('activate'));assert.ok(!blocked.events.includes('exchange'));
});

test('shelf text signals real start and terminal applied success, never early cloud success',async()=>{
 for(const uploaded of [0,2]){
  const h=fixture({uploaded});await h.sync.setEnabled(true);
  h.sync.setShelfVisible(true,()=>h.events.push('refresh'));h.timers[0]();await tick();
  assert.ok(h.events.includes('phase:syncing'));assert.ok(h.events.indexOf('phase:syncing')<h.events.indexOf('exchange'));
  assert.ok(!h.events.includes('phase:loaded')&&!h.events.includes('phase:complete'));
  h.release();await tick();await tick();
  const expected=uploaded?'phase:complete':'phase:loaded';
  assert.ok(h.events.indexOf(expected)>h.events.indexOf('apply'));assert.ok(h.events.indexOf(expected)<h.events.indexOf('refresh'));
  h.timers.at(-1)();assert.equal(h.events.at(-1),'phase:');
 }
});

test('cancelled and failed account exchange clear status without false completion',async()=>{
 for(const options of [{transportFail:true},{applyFail:true},{}]){
  const h=fixture(options);await h.sync.setEnabled(true);h.sync.setShelfVisible(true);h.timers[0]();await tick();
  if(!options.applyFail&&!options.transportFail)h.sync.setShelfVisible(false);
  h.release();await tick();await tick();
  const phases=h.events.filter(e=>e.startsWith('phase:'));
  assert.deepEqual(phases,['phase:syncing','phase:']);
 }
});

test('shelf cloud receipt is inline text in existing fixed-height time header, not a separate row or icon',()=>{
 const src=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
 const start=src.indexOf('Span(shelfReadingHoursParts(this.totalReadingMs');
 const end=src.indexOf("Button({ type: ButtonType.Circle })",start);
 const header=src.slice(start,end);
 assert.match(src,/@StorageProp\('huaweiShelfSyncPhase'\)/);
 assert.match(header,/Span\(' · '\s*\+\s*this\.huaweiShelfSyncLabel\(\)\)/);
 assert.match(header,/\.height\(SHELF_CONTROL_SIZE\)[\s\S]*\.layoutWeight\(1\)/);
 assert.doesNotMatch(header,/Row\(|Column\(|Button\(|AppIcon\(/);
 assert.match(src,/云端载入已完成/);assert.match(src,/同步已完成/);
});

test('self-triggered shelf refresh preserves the brief proven receipt, then expires without extra exchange',async()=>{
 const h=fixture({uploaded:1});await h.sync.setEnabled(true);
 h.sync.setShelfVisible(true,()=>h.sync.setShelfVisible(false));h.timers[0]();await tick();h.release();await tick();await tick();
 assert.deepEqual(h.events.filter(e=>e.startsWith('phase:')),['phase:syncing','phase:complete']);
 h.timers.at(-1)();h.timers.at(-1)();
 assert.deepEqual(h.events.filter(e=>e.startsWith('phase:')),['phase:syncing','phase:complete','phase:']);
 assert.equal(h.events.filter(e=>e==='exchange').length,1);
});
