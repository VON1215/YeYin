import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../entry/src/main/ets/service/ProgressAutoProvider.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
function harness(){
 const pref=new Map(),ctx={Library:{readSettingsPreference:async(k,d)=>pref.get(k)??d}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(src)+';globalThis.P=ProgressAutoProvider;',ctx);
 return {P:ctx.P,pref};
}
test('each legacy and V3 automatic grant is independently respected; unknown/stale V3 auth still blocks competing provider',async()=>{
 const h=harness();assert.equal(await h.P.huaweiConfigured(),false);assert.equal(await h.P.webDavConfigured(),false);
 for(const [key,value] of [['huaweiCloudProgressConsentV1','enabled'],['huaweiCloudReadingDataConsentV2','opaque'],['huaweiCloudReadingDataConsentV3','opaque-v3']]){
  h.pref.set(key,value);assert.equal(await h.P.huaweiConfigured(),true);assert.equal(await h.P.webDavConfigured(),false);h.pref.delete(key);
 }
 for(const key of ['webDavAutoProgressConsentV1','webDavReadingDataConsentV2','webDavCompositeV3AutoConsent','webDavCompositeV4AutoConsent']){
  h.pref.set(key,'opaque');assert.equal(await h.P.webDavConfigured(),true);assert.equal(await h.P.huaweiConfigured(),false);h.pref.delete(key);
 }
});
test('provider exclusive operations remain serialized across all scopes',async()=>{
 const h=harness(),order=[];let unblock;const wait=new Promise(r=>unblock=r);
 const first=h.P.exclusive(async()=>{order.push('first');await wait;order.push('first-done')});
 const second=h.P.exclusive(async()=>order.push('second'));await Promise.resolve();assert.deepEqual(order,['first']);unblock();await Promise.all([first,second]);assert.deepEqual(order,['first','first-done','second']);
});
