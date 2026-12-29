import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import * as analysis from '../entry/src/main/ets/model/Analysis.ts';

const read = p => fs.readFileSync('entry/src/main/ets/' + p, 'utf8');
const profile = (id, host = id) => ({id, name:id, model:'fixture-' + id, provider:'custom', baseUrl:'https://' + host + '.example/v1', thinking:'off'});
const a = profile('a'), b = profile('b');
function harness(values = new Map([['analysisProfiles', JSON.stringify([a,b])],['analysisActive','a']]), secrets = new Map([['analysis:a','key-a'],['analysis:b','key-b']])) {
  let fail = false, pendingKey, delayKey = false, blockedOrigin = '', requests = [];
  const context = vm.createContext({
    GeneratedServiceGate:{async require(){return 1},current(){return true},assert(){},subscribe(){},watch(){return ()=>{}}}, ...analysis,
    Library:{async setting(k,d){return values.get(k)||d;},async setSetting(k,v){if(fail&&k==='analysisActive')throw Error('write failed'); values.set(k,v);}},
    SecureStore:{async get(k){if(delayKey){return new Promise(r=>{pendingKey=()=>r(secrets.get(k)||'');});} return secrets.get(k)||'';},async set(k,v){secrets.set(k,v);}},
    RemoteSpeechConsent:{assertTransportSupported(){},generation:()=>0,current:g=>g===0,async requireNetworkEnabled(){},async require(p,endpoint){assert.equal(p,'analysis');if(blockedOrigin&&endpoint.includes(blockedOrigin))throw Error('ungranted endpoint');}},
    http:{RequestMethod:{POST:'POST'},HttpDataType:{STRING:'STRING'},createHttp(){return{async request(endpoint,request){requests.push([endpoint,request]);return{responseCode:200,result:JSON.stringify({choices:[{message:{content:'fixture'}}]})};},destroy(){}};}}
  });
  const source=read('service/AnalysisClient.ets').replace(/^(?:import[\s\S]*?;\s*)+/,'').replace(/export /g,'');
  vm.runInContext(stripTypeScriptTypes(source)+';globalThis.Client=AnalysisClient;',context);
  return {client:context.Client,values,secrets,requests,fail(v){fail=v;},delayCredential(){delayKey=true;},waitForCredential:async()=>{while(!pendingKey)await new Promise(r=>setImmediate(r));},releaseCredential(){pendingKey();delayKey=false;},deny(host){blockedOrigin=host;}};
}
test('active model is a single persisted explicit selection; disable, reopen, edit and delete never pick a fallback or clear saved keys',async()=>{
  const h=harness(), c=h.client;
  assert.equal((await c.active()).id,'a');
  const epoch=c.activationGeneration();
  assert.equal(await c.setActive('a',false),'');
  assert.equal(c.activationCurrent(epoch),false);assert.equal(h.values.get('analysisActive'),'');
  assert.equal((await c.profiles()).length,2);assert.equal(h.secrets.get('analysis:a'),'key-a');
  await assert.rejects(c.active(),/启用/);
  const reopened=harness(h.values,h.secrets);await assert.rejects(reopened.client.active(),/启用/);
  await c.save({...a,name:'Edited'},'',false);await assert.rejects(c.active(),/启用/);
  assert.equal(await c.setActive('b',true),'b');assert.equal((await c.active()).id,'b');
  assert.equal(await c.setActive('a',false),'b');assert.equal((await c.active()).id,'b');
  await c.save({...a,name:'Edited again'},'',false);assert.equal((await c.active()).id,'b');
  await assert.rejects(c.setActive('missing',true));assert.equal((await c.active()).id,'b');
  h.fail(true);await assert.rejects(c.setActive('b',false));assert.equal((await c.active()).id,'b');
  h.fail(false);await c.remove('b');await assert.rejects(c.active(),/启用/);
  assert.equal((await c.profiles()).length,1);assert.equal(h.secrets.get('analysis:a'),'key-a');
  await c.save({...profile('c')},'key-c',true);assert.equal((await c.active()).id,'c');
  assert.equal(h.requests.length,0);
});
test('deactivating while a request awaits credentials blocks dispatch and an enabled but ungranted profile cannot send data',async()=>{
  const h=harness(),c=h.client;
  const guard=async()=>{const current=await c.active();assert.equal(current.id,'a');};
  h.delayCredential();
  const pending=c.complete('synthetic','synthetic',a,undefined,true,false,guard);
  await h.waitForCredential();await c.setActive('a',false);await c.setActive('a',true);h.releaseCredential();
  await assert.rejects(pending,/分析配置已变更/);assert.equal(h.requests.length,0);
  await c.setActive('a',false);
  await assert.rejects(c.complete('synthetic','synthetic',undefined,undefined,true,false,async()=>{}),/启用/);
  assert.equal(h.requests.length,0);
  await c.setActive('b',true);h.deny('b.example');
  await assert.rejects(c.complete('synthetic','synthetic',undefined,undefined,true,false,async()=>{}),/ungranted endpoint/);
  assert.equal(h.requests.length,0);assert.equal((await c.active()).id,'b');
});
test('analysis profile card renders one small switch before edit with independent large hit regions and preserves activation during edits',()=>{
  const s=read('pages/AnalysisSettings.ets');
  const toggle=s.indexOf(".id('analysisActive_' + p.id)"), edit=s.indexOf(".id('analysisEdit_' + p.id)");
  assert.ok(toggle>0&&edit>toggle);
  const row=s.slice(toggle,edit);
  assert.match(row,/width\(32\)\.height\(20\)\.margin\(0\)/);
  assert.match(row,/responseRegion\(\{ x: -6, y: -12, width: 44, height: 44 \}\)/);
  assert.match(row,/\.onChange\(\(enabled: boolean\) => this\.changeActive\(p, enabled\)\)/);
  assert.match(s,/Toggle\(\{ type: ToggleType.Switch, isOn: p.id === this.activeId \}\)/);
  assert.match(s,/const activate = this.creating;\s+await AnalysisClient.save\(p, key, activate\)/);
  assert.match(s,/const next = await AnalysisClient.setActive\(profile.id, enabled\)/);
  assert.doesNotMatch(read('service/AnalysisClient.ets'),/\|\| list\[0\]/);
});
