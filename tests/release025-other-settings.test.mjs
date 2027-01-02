import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {validateAppRoute} from '../entry/src/main/ets/navigation/AppRoutePort.ts';
import {knownSettingsIslandRoute,settingsIslandParams} from '../entry/src/main/ets/model/SettingsIslandRoute.ts';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const random='shelfRandomReadingVisible',recent='shelfRecentReadingVisible';
function method(name) {
 const line=source.match(new RegExp('^  private (?:async )?'+name+'\\([^\\n]*?\\): (?:void|boolean|Promise<void>) \\{','m'));assert.ok(line,name);
 const from=line.index+line[0].length;let depth=1,to=from;for(;to<source.length;to++){if(source[to]==='{')depth++;if(source[to]==='}'&&--depth===0)break;}
 return source.slice(line.index,to+1);
}
function harness(){
 const values=new Map(),reads=[],writes=[],notices=[];let failRead='',failWrite='',writeWait;
 const ctx={DEFAULT_APP_LANGUAGE:'system',APP_LANGUAGE_PREFERENCE_KEY:'appLanguage',SCREEN_TIMEOUT_DEFAULT:60,BOOKMARK_PAGE_SENTENCE_KEY:'bookmarkPageSentenceStart',normalizeShelfMode:s=>s,normalizeScreenTimeout:s=>Number(s),normalizePageMotion:s=>s,
 Library:{style:{animation:'none',hideReadingStatusBar:true},
  async readSettingsPreference(key,fallback){reads.push([key,fallback]);if(key===failRead)throw Error('read');return values.get(key)??fallback;},
  async saveSettingsPreference(key,value){writes.push([key,value]);if(writeWait)await writeWait;if(key===failWrite)throw Error('write');values.set(key,value);}
 }};
 const snapshot=source.match(/class SettingsDisplaySnapshot\s*\{[\s\S]*?\n\}/)?.[0];assert.ok(snapshot);
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(snapshot+'\nlet settingsDisplaySnapshot:SettingsDisplaySnapshot|undefined;\nclass Settings{'+['seedSettingsDisplay','publishSettingsDisplay','settingsUsable','settingsSaving','load','saveMixAudio','saveShelfReadingVisibility'].map(method).join('\n')+'};globalThis.Settings=Settings;'),ctx);
 function make(section='other'){
  const ui=new ctx.Settings();Object.assign(ui,{section,ready:false,preferencesPending:true,loading:false,loadError:'',disposed:false,loadGeneration:0,appLanguage:'system',systemLanguage:'zh-Hans',uiLanguage:'zh-Hans',shelf:'classic',volumePages:false,mix:false,screenTimeout:60,bookmarkPageSentence:true,[random]:true,[recent]:true,
   refreshLanguageState:value=>value,syncSystemLanguage(){},t:s=>s,toast:s=>notices.push(s)});
  ui.seedSettingsDisplay();return ui;
 }
 return {values,reads,writes,notices,make,failRead:k=>failRead=k,failWrite:k=>failWrite=k,holdWrite:p=>writeWait=p};
}
test('Other settings route is an approved native Settings destination, not an overlay',()=>{
 assert.deepEqual(validateAppRoute('Settings',{section:'other'}),{section:'other'});
 assert.equal(knownSettingsIslandRoute('Settings',settingsIslandParams('other')),true);
 const root=source.slice(source.indexOf('  build() {'),source.indexOf('struct SettingsSelfDestination'));
 assert.match(root,/this\.section === 'other'\s*\?\s*'其他设置'/);
 assert.match(root,/else if \(this\.section === 'other'\)\s*\{\s*this\.otherPreferences\(\)/);
 const list=root.slice(root.lastIndexOf('Column({ space: 10 })',root.indexOf(".id('personalSettingsList')")),root.indexOf(".id('personalSettingsList')"));
 assert.match(list,/\.id\('otherSettingsEntry'\)/);
 assert.doesNotMatch(list,/mixAudioRow|shelfRandomReadingSwitch|shelfRecentReadingSwitch/);
 const panel=source.slice(source.indexOf('@Builder otherPreferences()'),source.indexOf('  @Builder readingPreferences()'));
 for(const id of ['mixAudioRow','shelfRandomReadingSwitch','shelfRecentReadingSwitch'])assert.match(panel,new RegExp("id\\('"+id+"'\\)"));
 for(const handler of ['saveMixAudio','saveShelfReadingVisibility'])assert.match(panel,new RegExp('this\\.'+handler+'\\('));
});
test('Other settings strings are available in both Traditional Chinese and English',()=>{
 for(const label of ['其他设置','随机阅读','最近阅读','与其他应用同时播放']){
   assert.notEqual(localizeText(label,'zh-Hant'),label);assert.notEqual(localizeText(label,'en'),label);
 }
});
test('fresh, stored false and warm-reopen preferences follow strict reads and remain mutually independent',async()=>{
 const h=harness(),cold=h.make();assert.equal(cold.ready,false);assert.equal(cold.settingsUsable(),false);
 await cold.load();for(const key of [random,recent])assert.ok(h.reads.some(([k,v])=>k===key&&v==='true'));
 assert.equal(cold[random],true);assert.equal(cold[recent],true);assert.equal(cold.settingsUsable(),true);
 await cold.saveShelfReadingVisibility(random,false);assert.equal(h.values.get(random),'false');assert.equal(cold[random],false);assert.equal(cold[recent],true);
 const other=h.make('');assert.equal(other[random],false);assert.equal(other.settingsUsable(),false);
 await other.load();assert.equal(other[random],false);
 const warm=h.make();assert.equal(warm[random],false);assert.equal(warm[recent],true);assert.equal(warm.settingsUsable(),false);
 h.values.set(recent,'false');await warm.load();assert.equal(warm[random],false);assert.equal(warm[recent],false);assert.equal(warm.settingsUsable(),true);
 await warm.saveShelfReadingVisibility(recent,true);assert.equal(h.values.get(recent),'true');assert.equal(h.values.get(random),'false');
});
test('Other settings failures preserve the last verified value and never unlock a failed refresh; writes are gated',async()=>{
 const h=harness(),ui=h.make();await ui.load();h.failWrite(random);
 await ui.saveShelfReadingVisibility(random,false);assert.equal(ui[random],true);assert.equal(ui[recent],true);assert.equal(!!ui.settingsSaving(),false);assert.ok(h.notices.length);
 h.failWrite('');let finish;h.holdWrite(new Promise(r=>finish=r));const pending=ui.saveShelfReadingVisibility(random,false);
 assert.equal(ui.settingsSaving(),true);await ui.saveShelfReadingVisibility(recent,false);await ui.saveMixAudio(true);
 assert.equal(ui[recent],true);assert.equal(ui.mix,false);finish();await pending;assert.equal(ui[random],false);assert.equal(!!ui.settingsSaving(),false);
 const warm=h.make();h.failRead(recent);await warm.load();assert.equal(warm.settingsUsable(),false);assert.ok(warm.loadError);assert.equal(warm[random],false);
 const count=h.writes.length;await warm.saveShelfReadingVisibility(random,true);assert.equal(h.writes.length,count);
});
