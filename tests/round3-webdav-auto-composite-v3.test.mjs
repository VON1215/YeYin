import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const local={reading:{books:['a']}},remote={reading:{books:['a','b']}};
function harness({failPreview=false,partial=false,equal=false,conflict=false}={}){
 let enabled=false,idle=true,key='fixture',epoch=1,now=100000,wait,callbacks=0;
 const events=[],timers=[];
 const ctx={Date:{now:()=>now},setTimeout:fn=>{timers.push(fn);return timers.length},clearTimeout(){},canonicalSyncV4:JSON.stringify,
 CompositeRestoreSelectionV3:class{},ProgressAutoProvider:{exclusive:async f=>f()},
 ReadingDataCompositeOperationsV3:{idle:()=>idle},ReadingDataSyncOperationsV4:{async snapshot(g){assert.ok(g());events.push('snapshot');return local},async preview(a,s,g){assert.ok(g());assert.ok(s.listening&&s.preferences&&s.systemVoices&&s.toc&&s.shelfSort);events.push('preview');if(failPreview)throw Error('conflict')},
 async restoreAutoLocked(a,s,k,d,e,g){assert.ok(g());assert.equal(e,epoch);events.push('restore');return{complete:!partial}}},
 WebDavSync:{async compositeV3AutoEnabled(){events.push('consent');return enabled},async compositeV3Configuration(){return {key,destination:'https://example.invalid/v3'}},compositeV3AutoGeneration(){return epoch},compositeV3ConfigurationCurrent(k,e){return enabled&&k===key&&e===epoch},
 async prepareCompositeV3Upload(a,k,d,g,automatic){assert.ok(g());assert.ok(automatic);events.push('GET');return {token:'fixture',candidate:equal?local:remote}},
 async commitCompositeV3AutoUpload(t,k,d,g){assert.ok(g());events.push('PUT');if(wait)await wait;if(!g()||conflict)throw Error('conflict');return{archive:equal?local:remote,uploaded:true}},
 discard(){events.push('discard')}}};
 const code=fs.readFileSync(new URL('../entry/src/main/ets/service/WebDavAutoCompositeV3.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(code)+';globalThis.A=WebDavAutoCompositeV3;',ctx);
 return {A:ctx.A,events,timers,enable(v){enabled=v;epoch++},idle(v){idle=v},rotate(){key='rotated';epoch++},block(p){wait=p},now(v){now=v},callback(){callbacks++},callbacks:()=>callbacks};
}
test('V3 scheduler only visible idle fresh grant: actual local preview before conditional commit and restore',async()=>{
 const h=harness();await h.A.requestSync();assert.deepEqual(h.events,[]);
 h.A.setShelfVisible(true,h.callback);await h.A.requestSync();assert.deepEqual(h.events,['consent']);h.enable(true);h.idle(false);await h.A.requestSync();assert.deepEqual(h.events,['consent']);
 h.idle(true);await h.A.requestSync();assert.deepEqual(h.events,['consent','consent','snapshot','GET','preview','PUT','restore','discard']);assert.equal(h.A.status(),'success');assert.equal(h.callbacks(),1);
 await h.A.requestSync();assert.equal(h.events.filter(e=>e==='PUT').length,1);
});
test('known local conflict prevents PUT; remote conflict prevents local merge; partial has distinct status',async()=>{
 const p=harness({failPreview:true});p.enable(true);p.A.setShelfVisible(true,p.callback);await p.A.requestSync();assert.equal(p.A.status(),'failed');assert.ok(!p.events.includes('PUT'));
 const c=harness({conflict:true});c.enable(true);c.A.setShelfVisible(true,c.callback);await c.A.requestSync();assert.equal(c.A.status(),'failed');assert.ok(!c.events.includes('restore'));
 const h=harness({partial:true});h.enable(true);h.A.setShelfVisible(true,h.callback);await h.A.requestSync();assert.equal(h.A.status(),'partial');assert.equal(h.callbacks(),1);
});
test('hide, config rotation or revoke/re-enable during PUT prevents stale local application',async()=>{
 for(const reason of ['hide','rotate','reenable']){
  const h=harness();h.enable(true);h.A.setShelfVisible(true,h.callback);let release;h.block(new Promise(r=>release=r));const task=h.A.requestSync();
  while(!h.events.includes('PUT'))await new Promise(r=>setImmediate(r));
  if(reason==='hide')h.A.setShelfVisible(false);else if(reason==='rotate')h.rotate();else{h.enable(false);h.enable(true);}
  release();await task;assert.ok(!h.events.includes('restore'));assert.equal(h.callbacks(),0);assert.notEqual(h.A.status(),'success');
 }
});
test('only V3 switch invokes distinct confirm API with exact destination and disabling needs no prompt',()=>{
 const s=fs.readFileSync(new URL('../entry/src/main/ets/pages/WebDavSettings.ets',import.meta.url),'utf8');
 const m=s.slice(s.indexOf('private async changeCompositeAuto('),s.indexOf('private async uploadCompositeV3('));
 assert.match(m,/if\(!value\)\{await WebDavSync\.setCompositeV3AutoConsent\(false\)/);
 assert.match(m,/c\.destination[\s\S]*compositeV3Scope\(this\.uiLanguage\)[\s\S]*answer\.index!==1[\s\S]*setCompositeV3AutoConsent\(true,c\.destination,c\.key\)/);
 assert.match(s,/id\('webDavAutoCompositeV3'\)/);
});
