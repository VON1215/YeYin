import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const modulePath = new URL('../entry/src/main/ets/navigation/AppRoutePort.ts', import.meta.url);
const {BoundAppRoute, validateAppRoute, RouteVisibility} = await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(readFileSync(modulePath,'utf8'),{mode:'strip'})).toString('base64'));
function harness({root=false}={}) {
  const calls=[];const lease={visible:true,owner:true};const driver={active:()=>lease.visible&&lease.owner, push:async(name,params)=>{calls.push(['push',name,params]);}, pop:()=>calls.push(['pop']), popToIndex:()=>calls.push(['index'])};
  return {route:new BoundAppRoute(driver),calls,lease,driver};
}
test('typed params copy only known fields; reject unsupported route fields and invalid combinations',()=>{
  assert.deepEqual(validateAppRoute('Reader',{openListening:'1',readerSpeechAnchor:'{}',fromShelfPlayerReturn:true}),{openListening:'1',readerSpeechAnchor:'{}',fromShelfPlayerReturn:true});
  for(const [name,params] of [['Reader',{section:'reader'}],['Settings',{section:'fake'}],['Player',{fromShelfListening:'true'}],['AnalysisSettings',{analysisNew:true,analysisEditId:'other'}],['Unknown',{}]]) assert.throws(()=>validateAppRoute(name,params));
});
test('modal gets first refusal and named Index belongs to same driver',()=>{const h=harness();let blocked=true;h.route.setBackHandler(()=>blocked);h.route.back();h.route.backToIndex();assert.deepEqual(h.calls,[]);blocked=false;h.route.back();h.route.backToIndex();assert.deepEqual(h.calls,[['pop'],['index']]);});
test('stale page never dispatches routes or clears root',async()=>{const h=harness();h.lease.owner=false;await assert.rejects(h.route.push('Reader'));h.route.back();h.route.backToIndex();assert.deepEqual(h.calls,[]);});
test('single flight, native push failure propagates and unlocks; no alternate retry',async()=>{const h=harness();let fail;h.driver.push=()=>new Promise((_,reject)=>{fail=reject});const first=h.route.push('Reader');await assert.rejects(h.route.push('Settings'));h.route.back();fail(Error('native failure'));await assert.rejects(first,/native failure/);assert.deepEqual(h.calls,[]);h.driver.push=async()=>{h.calls.push(['next']);};await h.route.push('Settings');assert.deepEqual(h.calls,[['next']]);});
test('real top and foreground are separately reconciled; destroy once',()=>{const calls=[];const v=new RouteVisibility(()=>calls.push('show'),()=>calls.push('hide'),()=>calls.push('dispose'));v.setForeground(true);v.setTop(true);v.setTop(true);v.setForeground(false);v.setForeground(true);v.setTop(false);v.dispose();v.setTop(true);assert.deepEqual(calls,['show','hide','show','hide','dispose']);});

test('central native host mounts actual bodies with per-destination active identity and named root clear',()=>{
 const s=readFileSync(new URL('../entry/src/main/ets/navigation/CentralDestination.ets',import.meta.url),'utf8');
 const i=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
 for(const name of ['ReadingRecordsBody','ListeningBody','ReaderFormatBody','PlayerBody','SettingsIslandHost']) assert.match(s,new RegExp(name+'\\(\\{route:this.route,params:this.entry.params,'+(name==='ReaderFormatBody'?'navigationHidden:this.readerNavigationHidden,':'')+'hostVisible:this.hostVisible&&this.localVisible&&this.ownerId===this.entry.id'+(name==='ReadingRecordsBody'?',navigationShown:this.readingRecordsShown':name==='SettingsIslandHost'?',navigationShown:this.settingsShown':'')+'\\}\\)'));
 assert.match(i,/stack\.pushDestination\(/);assert.match(i,/stack\.clear\(\)/);
 assert.match(s,/\.onBackPressed\(\(\):boolean=>\{this\.back\(\);return true;\}\)/);
 assert.match(s,/parseReaderSpeechAnchor[\s\S]*?this\.route\.backToIndex\(\)/);
});