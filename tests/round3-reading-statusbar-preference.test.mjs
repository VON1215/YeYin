import {model,semantics} from './reading-data-preferences-test-model.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
const src=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const book=src('model/Books.ets'), library=src('service/Library.ets'), settings=src('pages/Settings.ets'), language=src('service/AppLanguage.ts');
function serviceHarness(stored, failFlush=false){
 const styleCode=book.slice(book.indexOf('export class ReadingStyle'),book.indexOf('export class ListSource')).replace('export class','class');
 const context={READER_EDGE_DEFAULT_MARGIN:8};
 vm.runInNewContext(stripTypeScriptTypes(styleCode+'\nglobalThis.Style=ReadingStyle;'),context);
 const values=new Map(stored===undefined?[]:[['hideReadingStatusBar',stored]]);
 const events=[]; let failed=false;
 const lib={settingsPreferenceQueue:Promise.resolve(),db(){return {}},style:new context.Style(),pref:{
  async has(key){return values.has(key)},async delete(key){values.delete(key)},async get(key,fallback){return values.has(key)?values.get(key):fallback;},
  async put(key,value){events.push(['put',key,value]);values.set(key,value);},
  async flush(){events.push(['flush']);if(failFlush&&!failed){failed=true;throw Error('flush failed');}}
 }};
 class PortablePreferenceWrite{constructor(key,value){Object.assign(this,{key,value})}}
 class PortablePreferencePrevious{constructor(key,had,value){Object.assign(this,{key,had,value})}}
 const ctx={...model,...semantics,Library:lib,PortablePreferenceWrite,PortablePreferencePrevious,ReadingDataRevisionJournal:{async reserveRevision(){return {writer:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",counter:1,time:1001}}}};
 const start=library.indexOf('private static async commitPreferenceBatch('),end=library.indexOf('  static async restorePortablePreferencesV2(',start);
 lib.commitPreferenceBatch=vm.runInNewContext(stripTypeScriptTypes('('+library.slice(start,end).trim().replace(/^private static async \w+\(/,'async function(')+')'),ctx);
 function method(name,next){
  const start=library.indexOf('static async '+name+'('),end=library.indexOf(next,start);
  assert.ok(start>=0&&end>start,name);
  const code=library.slice(start,end).trim().replace(/^static async \w+\(/,'async function(').replace(/\n\s*private\s*$/,'').replace(/\n\s*static\s*$/,'');
  return vm.runInNewContext(stripTypeScriptTypes('('+code+')'),ctx);
 }
 const load=method('loadReadingStatusBar','  static async saveHideReadingStatusBar(');
 const save=method('saveHideReadingStatusBar','  static async styleSave(');
 return {lib,values,events,load,save};
}
test('new and legacy missing settings default checked; explicit false remains false',async()=>{
 const fresh=serviceHarness();assert.equal(fresh.lib.style.hideReadingStatusBar,true);
 await fresh.load();assert.equal(fresh.lib.style.hideReadingStatusBar,true);
 assert.equal(fresh.events.length,0,'missing property must not rewrite unrelated preferences');
 const disabled=serviceHarness(false);await disabled.load();assert.equal(disabled.lib.style.hideReadingStatusBar,false);
 const enabled=serviceHarness(true);await enabled.load();assert.equal(enabled.lib.style.hideReadingStatusBar,true);
 assert.match(library,/await Library\.loadReadingStatusBar\(\)/);
});
test('real save method commits typed false and restores true; failed flush rolls back',async()=>{
 const h=serviceHarness();await h.load();await h.save(false);
 assert.equal(h.lib.style.hideReadingStatusBar,false);
 assert.equal(h.values.get('hideReadingStatusBar'),false);
 await h.load();assert.equal(h.lib.style.hideReadingStatusBar,false);
 await h.save(true);assert.equal(h.lib.style.hideReadingStatusBar,true);assert.equal(h.values.get('hideReadingStatusBar'),true);
 const bad=serviceHarness(true,true);await bad.load();
 await assert.rejects(bad.save(false));assert.equal(bad.lib.style.hideReadingStatusBar,true);
 assert.equal(bad.values.get('hideReadingStatusBar'),true);
});
test('book settings renders default-on switch matching the audio switch and wires actual persistence, with rollback',()=>{
 const panel=settings.slice(settings.indexOf('@Builder readingPreferences()'),settings.indexOf('private showAbout()'));
 assert.match(panel,/Text\(this\.t\('阅读时隐藏状态栏'\)\)/);
 assert.match(panel,/Toggle\(\{ type: ToggleType.Switch, isOn: this.hideReadingStatusBar \}\)\.id\('hideReadingStatusBarCheckbox'\)/);
 assert.doesNotMatch(panel,/Checkbox\(\{ name: 'hideReadingStatusBar'/);
 const switchAt=panel.indexOf("id('hideReadingStatusBarCheckbox')"), switchRow=panel.slice(switchAt,panel.indexOf('.onChange',switchAt));
 assert.match(switchRow,/selectedColor\(this.tv\(\).accent\)/);
 assert.match(switchRow,/width\(34\)\.height\(20\)\.responseRegion\(\{ x: -7, y: -14, width: 48, height: 48 \}\)/);
 assert.match(switchRow,/accessibilityText\(this.t\(/);
 assert.match(switchRow,/enabled\(this.settingsUsable\(\) && !this.settingsSaving\(\)\)/);
 assert.match(panel,/id\('hideReadingStatusBarCheckbox'\)[\s\S]{0,500}width: 48, height: 48/);
 assert.match(panel,/\.onChange\(\(value: boolean\) => \{ this\.saveHideReadingStatusBar\(value\); \}\)/);
 const start=settings.indexOf('private async saveHideReadingStatusBar('),end=settings.indexOf('private async saveScreenTimeout(',start),save=settings.slice(start,end);
 assert.match(save,/await Library\.saveHideReadingStatusBar\(value\)/);
 assert.match(save,/catch \(_\) \{[\s\S]*?this\.hideReadingStatusBar = previous;[\s\S]*?this\.toast/);
 assert.match(settings,/this\.hideReadingStatusBar = Library\.style\.hideReadingStatusBar/);
 assert.match(language,/'阅读时隐藏状态栏': \{ zhHant: '閱讀時隱藏狀態列', en: 'Hide status bar while reading' \}/);
});
test('actual Settings handler updates its switch and shared preference on success, rolls back on failure',async()=>{
 const start=settings.indexOf('private async saveHideReadingStatusBar('),end=settings.indexOf('private async saveScreenTimeout(',start);
 const code=settings.slice(start,end).trim().replace(/^private async \w+\(/,'async function(');
 const h=serviceHarness();await h.load();
 let calls=0;
 const invoke=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{Library:{async saveHideReadingStatusBar(value){calls++;await h.save(value);}}});
 const ui={settingsUsable:()=>true,settingsSaving(){return this.hideReadingStatusBarSaving},hideReadingStatusBar:true,hideReadingStatusBarSaving:false,t:value=>value,toast(){throw Error('unexpected toast')}};
 await invoke.call(ui,false);assert.equal(ui.hideReadingStatusBar,false);assert.equal(h.lib.style.hideReadingStatusBar,false);assert.equal(h.values.get('hideReadingStatusBar'),false);assert.equal(calls,1);
 await invoke.call(ui,false);assert.equal(calls,1,'redundant onChange should not resave');
 await invoke.call(ui,true);assert.equal(ui.hideReadingStatusBar,true);assert.equal(h.lib.style.hideReadingStatusBar,true);
 const errors=[];const bad=serviceHarness(true,true);await bad.load();
 const reject=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{Library:{async saveHideReadingStatusBar(value){await bad.save(value);}}});
 const badUi={settingsUsable:()=>true,settingsSaving(){return this.hideReadingStatusBarSaving},hideReadingStatusBar:true,hideReadingStatusBarSaving:false,t:value=>value,toast:value=>errors.push(value)};
 await reject.call(badUi,false);assert.equal(badUi.hideReadingStatusBar,true);assert.equal(badUi.hideReadingStatusBarSaving,false);assert.equal(bad.lib.style.hideReadingStatusBar,true);assert.equal(errors.length,1);
});
