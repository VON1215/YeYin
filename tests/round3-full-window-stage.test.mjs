import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {WindowColorQueue} from '../entry/src/main/ets/model/WindowColorQueue.ts';
const read=p=>readFileSync('entry/src/main/ets/'+p,'utf8');
function harness(){
 const calls=[];let top=136,bottom=98,mode=false,accept=true,fail=false,finish;
 const n={getWindowProperties:()=>({id:1,isLayoutFullScreen:mode,windowRect:{width:1316,height:2832}}),getWindowAvoidArea:()=>({topRect:{height:top},bottomRect:{height:bottom}}),setWindowLayoutFullScreen:async(v)=>{calls.push(v);if(v&&finish)await finish;if(v&&fail)throw Error('fixture');mode=v&&accept}};
 const c={WindowColorQueue,ScreenAwakeQueue:class{},window:{AvoidAreaType:{TYPE_SYSTEM:0,TYPE_CUTOUT:1,TYPE_NAVIGATION_INDICATOR:2}},Library:{}};
 vm.runInNewContext(stripTypeScriptTypes(read('service/WindowStyle.ets').replace(/^import .*;\r?$/gm,'').replace('export class WindowStyle','class WindowStyle')+';globalThis.W=WindowStyle;'),c);
 const w=c.W;w.bindMainWindow(n);return {w,n,calls,setPair:(t,b)=>{top=t;bottom=b},reject:()=>{accept=false},fail:()=>{fail=true},hold:p=>{finish=p}};
}
test('full stage layout once, real paired pixels cached, zero bottom valid, no per-route layout changes',async()=>{
 const h=harness();h.setPair(136,0);await h.w.prepareFullWindowLayout(h.n);await h.w.prepareFullWindowLayout(h.n);
 assert.deepEqual(h.calls,[true]);assert.ok(h.w.fullWindowLayout());assert.equal(h.w.cachedStatusTopInset(),136);assert.equal(h.w.cachedStatusBottomInset(),0);
 h.setPair(0,0);h.w.unbindMainWindow();assert.equal(h.w.fullWindowLayout(),false);
});
test('unknown insets, unsupported or failed native operation fall back; destroyed stage cannot publish stale mode',async()=>{
 let h=harness();h.w.unbindMainWindow();h.setPair(0,98);h.w.bindMainWindow(h.n);await h.w.prepareFullWindowLayout(h.n);assert.equal(h.w.fullWindowLayout(),false);assert.deepEqual(h.calls,[]);
 h=harness();h.reject();await h.w.prepareFullWindowLayout(h.n);assert.equal(h.w.fullWindowLayout(),false);assert.deepEqual(h.calls,[true,false]);
 h=harness();h.fail();await h.w.prepareFullWindowLayout(h.n);assert.equal(h.w.fullWindowLayout(),false);assert.deepEqual(h.calls,[true,false]);
 h=harness();let release;h.hold(new Promise(r=>release=r));const pending=h.w.prepareFullWindowLayout(h.n);h.w.unbindMainWindow();release();await pending;assert.equal(h.w.fullWindowLayout(),false);
});
test('every registered route keeps previous safe padding, disables redundant layout expansion when full-window stage is active',()=>{
 const names=['Index','Settings','Reader','Player','About','AnalysisSettings','CastLibrary','DataStorage','WebDavSettings','ReplacementRules','ReadingRecords','Listening','VoiceManager'];
 for(const name of names){const src=read('pages/'+name+'.ets');assert.match(src,/\.ignoreLayoutSafeArea\(!WindowStyle.fullWindowLayout\(\)/,name);assert.doesNotMatch(src,/setWindowLayoutFullScreen\(|JYFULLDIAG/,name);
 if(!['Index','Reader'].includes(name))assert.match(src,/top: \(WindowStyle.fullWindowLayout\(\) \? this.getUIContext\(\).px2vp\(WindowStyle.cachedStatusTopInset\(\)\) : 0\)/,name);}
});
