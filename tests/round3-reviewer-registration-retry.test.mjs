import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const source=readFileSync(new URL('../entry/src/main/ets/service/HuaweiAccountReadingSync.ets',import.meta.url),'utf8');
const scope='a'.repeat(64), newKey='huaweiAccountReadingConsentV2';
const manifest=(marker='production-v2',provision='release',declared=true)=>({
 appInfo:{cloudStructuredDataSyncEnabled:declared,appProvisionType:provision},
 hapModulesInfo:[{type:1,metadata:marker?[{name:'yuetingAccountReadingCloud',value:marker}]:[]}]
});
function fixture(query,supported=true){
 let calls=0;
 const ctx={
  bundleManager:{BundleFlag:{GET_BUNDLE_INFO_WITH_APPLICATION:1,GET_BUNDLE_INFO_WITH_HAP_MODULE:2,GET_BUNDLE_INFO_WITH_METADATA:32},ModuleType:{ENTRY:1},
   async getBundleInfoForSelf(flags){assert.equal(flags,35);return await query(++calls)}},
  HuaweiAccountReadingTransport:{supported:()=>supported},
  HuaweiAccount:{currentSyncScope:()=>scope},
  HuaweiCloudProgressStatus:class{},HuaweiCloudProgress:{inFlight:()=>false},
  Library:{async readSettingsPreference(_key,fallback){return fallback},accountReadingLastSyncAt:()=>0},
  ProgressAutoProvider:{async webDavConfigured(){return false}},
  HUAWEI_ACCOUNT_READING_CONSENT_KEY:newKey,
  HUAWEI_AUTO_PROGRESS_CONSENT_KEY:'legacy1',HUAWEI_AUTO_READING_DATA_CONSENT_KEY:'legacy2',HUAWEI_AUTO_COMPOSITE_V3_CONSENT_KEY:'legacy3',
 };
 vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import\s+[\s\S]*?;\r?\n/gm,'').replace(/^export /gm,''))+'\nglobalThis.sync=HuaweiAccountReadingSync;',ctx);
 return {sync:ctx.sync,calls:()=>calls};
}
const tick=()=>new Promise(setImmediate);

test('temporary BundleManager failure is fail-closed, shared in flight, and can be retried promptly',async()=>{
 let reject;
 const first=new Promise((_resolve,fail)=>reject=fail);
 const h=fixture(n=>n===1?first:manifest());
 const a=h.sync.status(), b=h.sync.offered(), c=h.sync.status();
 await tick();
 assert.equal(h.calls(),1,' concurrent checks share one native query');
 reject(Error('synthetic BundleManager failure'));
 assert.equal((await a).available,false);assert.equal(await b,false);assert.equal((await c).available,false);
 assert.equal(h.calls(),1);
 // Simulate reviewer pressing Check sync requirements after the transient fault.
 const [retried,offered]=await Promise.all([h.sync.status(),h.sync.offered()]);
 assert.equal(retried.available,true);assert.equal(offered,true);assert.equal(retried.enabled,false);
 assert.equal(h.calls(),2);
 assert.equal((await h.sync.status()).available,true);assert.equal(h.calls(),2,'successful verification is cached');
});

test('valid but unsupported manifest/provision remains definitively fail-closed',async()=>{
 for(const info of [manifest('development-v2','release'),manifest('production-v2','debug'),manifest('production-v2','release',false),manifest('','release'),{...manifest(),hapModulesInfo:[]}]){
  const h=fixture(()=>info);
  for(let i=0;i<3;i++){assert.equal((await h.sync.status()).available,false);assert.equal(await h.sync.offered(),false)}
  assert.equal(h.calls(),1,'repeated checks never bypass exact valid negative result');
 }
 const unsupported=fixture(()=>{throw Error('must not access BundleManager')},false);
 assert.equal(await unsupported.sync.offered(),false);assert.equal((await unsupported.sync.status()).available,false);
 assert.equal(unsupported.calls(),0);
});

test('repeated transient failure does not grant sync; later explicit check requires actual matching manifest',async()=>{
 const h=fixture(n=>{if(n<=2)throw Error('synthetic transient');return manifest('development-v2','release')});
 for(let i=1;i<=3;i++){assert.equal(await h.sync.offered(),false);assert.equal(h.calls(),i)}
 assert.equal(await h.sync.offered(),false);assert.equal(h.calls(),3);
});
