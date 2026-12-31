import * as appearanceModel from '../entry/src/main/ets/model/AppAppearanceState.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
import {model,semantics} from './reading-data-preferences-test-model.mjs';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const library=read('service/Library.ets'), adapter=read('service/ReadingDataPreferencesV2.ets');
const method=name=>{
 const i=library.indexOf(name);assert.ok(i>=0,name);
 const next=library.indexOf('\n  ',i+name.length);
 // find next peer class method (the four-space body cannot terminate this)
 const m=/\n  (?:private static |static |\/\*\*)/g;m.lastIndex=i+name.length;
 const hit=m.exec(library);assert.ok(hit);return library.slice(i,hit.index);
};
function fakePrefs(values={}){
 const items=new Map(Object.entries(values));let fail=0,flushes=0,puts=0;
 return {items,get flushes(){return flushes},get puts(){return puts},failNext(){fail++},
  async has(k){return items.has(k)},async get(k,d){return items.has(k)?items.get(k):d},
  async put(k,v){puts++;items.set(k,v)},async delete(k){items.delete(k)},async flush(){flushes++;if(fail){fail--;throw Error('synthetic failure')}}};
}
const rev=(counter,writer='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')=>({writer,counter,time:1000+counter});
const archive=(...rows)=>Object.assign(new model.ReadingDataArchive(),{preferences:rows});
const row=(key,value,counter)=>semantics.preferenceRow(key,value,rev(counter));
function harness(values={}){
 const pref=fakePrefs(values);let counter=0;const observed=[];
 const ctx={...model,...semantics,pref,ShelfRevision:{markPresentation(){}},READER_EDGE_LAYOUT_REVISION:2,READER_BOTTOM_ALIGN_REVISION:1,
 ReadingDataRevisionJournal:{async reserveRevision(){return rev(++counter)},async observeRevision(_,r){observed.push(r);counter=Math.max(counter,r.counter)}}};
 const classes=library.slice(library.indexOf('class PortablePreferenceWrite'),library.indexOf('export class Library'));
 const names=['static async setSetting(','static async saveSettingsPreference(','private static async portablePreferencesFrom(','static async snapshotPortablePreferencesV2(','private static async commitPreferenceBatch(','static async restorePortablePreferencesV2(','static async saveHideReadingStatusBar(','static async styleSave('];
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(classes+'\nclass Library {static pref=pref; static settingsPreferenceQueue=Promise.resolve(); static style={}; static db(){return {}};'+names.map(method).join('\n')+'};globalThis.L=Library;'),ctx);
 return{L:ctx.L,pref,observed,get counter(){return counter}};
}
test('actual Library baseline is read-only; allowlisted content only, no imported font or file/credential paths',async()=>{
 const h=harness({fontFamily:'private-imported-token',backgroundImage:'private-image',apiKey:'private-token',shelfType:'grid',mixAudio:'true'});
 const a=await h.L.snapshotPortablePreferencesV2();
 assert.equal(h.counter,0);assert.equal(h.pref.flushes,0);assert.equal(a.preferences.find(x=>x.key==='shelfType').value,'classic');
 assert.equal(a.preferences.find(x=>x.key==='mixAudio').value,true);
 assert.ok(a.preferences.every(x=>x.revision.counter===0));
 assert.ok(!JSON.stringify(a).includes('private'));assert.ok(!a.preferences.some(x=>x.key==='fontFamily'));
});
test('actual save mutation stamps only real changed values; repeated save and snapshot do not allocate; failure rolls back value and revision',async()=>{
 const h=harness();
 await h.L.saveSettingsPreference('fontSize','25');let a=await h.L.snapshotPortablePreferencesV2();
 assert.equal(a.preferences.find(x=>x.key==='fontSize').revision.counter,1);
 await h.L.saveSettingsPreference('fontSize','25');assert.equal(h.counter,1);
 h.pref.failNext();await assert.rejects(h.L.saveSettingsPreference('fontSize','26'),/not saved/);
 assert.equal(h.pref.items.get('fontSize'),'25');a=await h.L.snapshotPortablePreferencesV2();
 assert.equal(a.preferences.find(x=>x.key==='fontSize').revision.counter,1);
 await h.L.setSetting('shelfSort:root','recent');assert.equal(h.counter,3);
 await h.L.setSetting('shelfSort:file://private','recent');assert.equal(h.counter,3);
});
test('actual remote batch validates, observes revisions, applies selected registers atomically, and ignores stale/equal input',async()=>{
 const h=harness();
 const incoming=archive(row('fontSize',27,10),row('bottomAlign',false,11),row('fontFamily','JYReadWenKai',12));
 assert.equal(await h.L.restorePortablePreferencesV2(incoming,()=>true),2);
 assert.equal(h.L.style.fontSize,27);assert.notEqual(h.pref.items.get('bottomAlign'),false);assert.equal(h.L.style.fontFamily,'JYReadWenKai');
 assert.equal(h.observed.length,2);assert.equal(await h.L.restorePortablePreferencesV2(incoming,()=>true),0);
 assert.equal(await h.L.restorePortablePreferencesV2(archive(row('fontSize',25,2)),()=>true),0);
 await assert.rejects(h.L.restorePortablePreferencesV2(archive(row('fontSize',29,10)),()=>true),/conflict/);
 h.pref.failNext();await assert.rejects(h.L.restorePortablePreferencesV2(archive(row('fontSize',31,15)),()=>true));
 assert.equal(h.L.style.fontSize,27);assert.equal(h.pref.items.get('fontSize'),27);
 await assert.rejects(h.L.restorePortablePreferencesV2(archive(row('fontSize',31,15)),()=>false),/canceled/);
});
test('real adapter separates appearance and compensates exact revision after Library failure',async()=>{
 const h=harness();let appearance=semantics.preferenceRow('appAppearance','system');
 const AppAppearance={snapshotPortableMode:async()=>appearance,setMode:async(_,value,next,expected,guard=()=>true)=>{
  assert.deepEqual(JSON.parse(JSON.stringify(expected)),JSON.parse(JSON.stringify(appearance)));assert.ok(guard());appearance=next;
 }};
 const ctx={...model,...semantics,Library:h.L,AppAppearance};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(adapter.replace(/^import .*;\r?$/gm,'').replace('export class','class')+'\nglobalThis.A=ReadingDataPreferencesV2;'),ctx);
 const a=new ctx.A(),candidate=archive(row('appAppearance','dark',4),row('fontSize',30,5));
 assert.equal(await a.preview(candidate,()=>true),2);assert.equal(appearance.value,'system');
 h.pref.failNext();await assert.rejects(a.restore(candidate,()=>true),/not restored/);assert.equal(appearance.value,'system');
 assert.equal(await a.restore(candidate,()=>true),2);assert.equal(appearance.value,'dark');
 assert.equal(await a.restore(candidate,()=>true),0);
});

test('real AppAppearance service records mode revision with native change and rolls back both on native failure',async()=>{
 const pref=fakePrefs({mode:'system'});let count=0,native='system',fail=false;const published=[];
 const context={config:{colorMode:1},getApplicationContext:()=>({setColorMode(v){if(fail&&v===2){fail=false;throw Error('native fault')}native=v}})};
 const ctx={...model,...semantics,...appearanceModel,Library:{db(){return {}}},
  ReadingDataRevisionJournal:{async reserveRevision(){return rev(++count)},async observeRevision(_,r){count=Math.max(count,r.counter)}},
  preferences:{async getPreferences(){return pref}},ConfigurationConstant:{ColorMode:{COLOR_MODE_DARK:2,COLOR_MODE_LIGHT:1,COLOR_MODE_NOT_SET:0}},
  AppStorage:{setOrCreate(...v){published.push(v)}},setTimeout(){}};
 const source=read('service/AppAppearance.ets').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace('export class','class');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(source)+'\nglobalThis.A=AppAppearance;',ctx);
 const a=ctx.A;a.ready=true;a.pref=pref;
 const baseline=await a.snapshotPortableMode();assert.equal(baseline.value,'system');assert.equal(baseline.revision.counter,0);
 await a.setMode(context,'light');assert.equal(native,1);assert.equal((await a.snapshotPortableMode()).revision.counter,1);
 fail=true;await assert.rejects(a.setMode(context,'dark'));assert.equal(native,1);assert.equal(pref.items.get('mode'),'light');assert.equal((await a.snapshotPortableMode()).revision.counter,1);
 const old=await a.snapshotPortableMode(),remote=row('appAppearance','dark',8);
 await a.setMode(context,'dark',remote,old);assert.equal(native,2);assert.equal((await a.snapshotPortableMode()).revision.counter,8);
 await assert.rejects(a.setMode(context,'system',baseline,old),/changed/);assert.equal(native,2);
});
test('initial style persistence repairs missing fields; unchanged reopen performs zero puts/flushes; actual user changes remain journaled and rollback',async()=>{
 const h=harness();
 Object.assign(h.L.style,{fontSize:24,theme:'white',letterSpacing:0,lineSpacing:8,paragraphSpacing:8,animation:'slide',horizontalMargin:20,verticalMargin:20,headerMargin:10,footerMargin:10,traditional:false,bottomAlign:true,fontFamily:'',backgroundImage:''});
 await h.L.styleSave();
 assert.equal(h.pref.flushes,1);const puts=h.pref.puts,counter=h.counter;
 await h.L.styleSave();await h.L.styleSave();assert.equal(h.pref.flushes,1);assert.equal(h.pref.puts,puts);assert.equal(h.counter,counter);
 h.L.style.fontSize=25;await h.L.styleSave();assert.equal(h.pref.items.get('fontSize'),25);assert.equal(h.pref.flushes,2);assert.equal(h.counter,counter+1);
 h.pref.failNext();h.L.style.fontSize=26;await assert.rejects(h.L.styleSave(),/not saved/);assert.equal(h.pref.items.get('fontSize'),25);
 h.L.style.fontSize=25;h.pref.items.delete('backgroundImage');await h.L.styleSave();assert.equal(h.pref.items.get('backgroundImage'),'');
});

test('explicit local restore resolves only differing pristine zero-revision defaults and stamps a new revision',async()=>{
 const h=harness(),legacy=archive(semantics.preferenceRow('fontSize',24));
 await assert.rejects(h.L.restorePortablePreferencesV2(legacy,()=>true),/conflict/);
 assert.equal(h.counter,0);
 assert.equal(await h.L.restorePortablePreferencesV2(legacy,()=>true,true),1);
 const saved=(await h.L.snapshotPortablePreferencesV2()).preferences.find(x=>x.key==='fontSize');
 assert.equal(saved.value,24);assert.equal(saved.revision.counter,1);
 assert.equal(await h.L.restorePortablePreferencesV2(legacy,()=>true,true),0);
 const newer=harness();await newer.L.saveSettingsPreference('fontSize',26);
 assert.equal(await newer.L.restorePortablePreferencesV2(legacy,()=>true,true),0);
 assert.equal((await newer.L.snapshotPortablePreferencesV2()).preferences.find(x=>x.key==='fontSize').value,26);
 const custom=harness({fontSize:25});await assert.rejects(custom.L.restorePortablePreferencesV2(legacy,()=>true,true),/conflict/);
 const fail=harness();fail.pref.failNext();await assert.rejects(fail.L.restorePortablePreferencesV2(legacy,()=>true,true));
 assert.equal((await fail.L.snapshotPortablePreferencesV2()).preferences.find(x=>x.key==='fontSize').value,22);
});

test('explicit local adapter previews without allocating and stamps both appearance and reading preferences; default adapter stays strict',async()=>{
 const h=harness();let appearance=semantics.preferenceRow('appAppearance','system'),appearanceCounter=0;
 const AppAppearance={snapshotPortableMode:async()=>appearance,setMode:async(_,value,next,expected,guard=()=>true)=>{
  assert.deepEqual(JSON.parse(JSON.stringify(expected)),JSON.parse(JSON.stringify(appearance)));assert.ok(guard());appearance=next;
 }};
 const ctx={...model,...semantics,Library:h.L,AppAppearance,ReadingDataRevisionJournal:{reserveRevision:async()=>rev(++appearanceCounter,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')}};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(adapter.replace(/^import .*;\r?$/gm,'').replace('export class','class')+'\nglobalThis.A=ReadingDataPreferencesV2;'),ctx);
 const legacy=archive(semantics.preferenceRow('appAppearance','dark'),semantics.preferenceRow('fontSize',24));
 await assert.rejects(new ctx.A().preview(legacy,()=>true),/conflict/);
 const a=new ctx.A(true);assert.equal(await a.preview(legacy,()=>true),2);assert.equal(appearanceCounter,0);assert.equal(h.counter,0);
 assert.equal(await a.restore(legacy,()=>true),2);assert.equal(appearance.value,'dark');assert.equal(appearance.revision.counter,1);
 assert.equal(await a.preview(legacy,()=>true),0);assert.equal(await a.restore(legacy,()=>true),0);
});

test('explicit local per-key restore retains ambiguous baseline and timestamp conflicts, accepts other keys, reports exact count',async()=>{
 const h=harness({fontSize:25});await h.L.saveSettingsPreference('lineSpacing',12);
 const local=(await h.L.snapshotPortablePreferencesV2()).preferences.find(x=>x.key==='lineSpacing');
 const sameTime=semantics.preferenceRow('lineSpacing',14,{writer:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',counter:77,time:local.revision.time});
 const candidate=archive(semantics.preferenceRow('fontSize',27),sameTime,semantics.preferenceRow('traditional',true));
 const plan=semantics.localPreferenceUpdates(await h.L.snapshotPortablePreferencesV2(),candidate);assert.equal(plan.conflicts,2);assert.equal(plan.updates.length,1);
 const report={changes:0,conflicts:0};assert.equal(await h.L.restorePortablePreferencesV2(candidate,()=>true,true,report),1);assert.equal(report.conflicts,2);
 const current=await h.L.snapshotPortablePreferencesV2();assert.equal(current.preferences.find(x=>x.key==='fontSize').value,25);assert.equal(current.preferences.find(x=>x.key==='lineSpacing').value,12);assert.equal(current.preferences.find(x=>x.key==='traditional').value,true);
 await assert.rejects(h.L.restorePortablePreferencesV2(candidate,()=>true),/conflict/);
});

test('retired bottom alignment off preference remains valid in old archives but never writes false or a mismatched journal',async()=>{
 const h=harness({bottomAlign:true,readerBottomAlignRevision:2});
 const old=archive(row('bottomAlign',false,50),row('fontSize',24,51));
 assert.equal(await h.L.restorePortablePreferencesV2(old,()=>true),1);
 assert.equal(h.pref.items.get('bottomAlign'),true);
 const snapshot=await h.L.snapshotPortablePreferencesV2();assert.equal(snapshot.preferences.find(x=>x.key==='bottomAlign').value,true);
 assert.equal(await h.L.restorePortablePreferencesV2(old,()=>true,true,{changes:0,conflicts:0}),0);
 assert.equal(h.pref.items.get('bottomAlign'),true);
 assert.equal(semantics.localPreferenceUpdates(snapshot,old).conflicts,0);
});