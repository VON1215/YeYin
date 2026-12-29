import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const reader=read('pages/Reader.ets'),settings=read('pages/Settings.ets'),central=read('navigation/CentralDestination.ets'),index=read('pages/Index.ets');
function method(s,name){const a=s.indexOf('  private '+name),b=s.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return s.slice(a,b);}
test('shelf page navigation commits in the menu click, only sort waits for native dismissal',()=>{
 const click=method(index,'requestShelfMenuPage(');
 assert.match(click,/this\.route\.push\(name\)/);
 assert.doesNotMatch(click,/waitForShelfMotion|setTimeout|openShelfPageAfterMenu/);
 assert.match(index,/onDisappear: \(\): void => \{\s*ReadingRecordsWarm\.cancelUnclaimed\(\);\s*this\.openSortAfterMenu\(\);/);
});
test('book Settings keeps the outgoing card stable until native hide; rule sheet still clears immediately',()=>{
 const calls=[];
 const c=vm.createContext({});
 vm.runInContext(stripTypeScriptTypes('class R{'+['requestBookSettings()','dismissReaderMoreForAction()','openPendingMoreAction()','onReaderNavigationHidden()','finishSettingsNavigation()'].map(n=>method(reader,n)).join('\n')+'};globalThis.R=R;'),c);
 let action='';const r=Object.assign(new c.R(),{controls:true,showMore:true,pageVisible:true,bookSettingsNavigationPending:false,
 moreHandoff:{request(a){action=a;return true},take(){let a=action;action='';return a}},clearReaderPrimaryFlags(){this.showMore=false;calls.push('clear')},applyWindowStyle(){calls.push('bars')},route:{push:async()=>{calls.push('destination')}}});
 r.requestBookSettings();assert.deepEqual(calls,['destination']);assert.equal(r.controls,true);assert.equal(r.showMore,true);
 r.navigationHidden=true;r.onReaderNavigationHidden();assert.deepEqual(calls,['destination','clear']);assert.equal(r.controls,false);assert.equal(r.bookSettingsNavigationPending,false);
 r.onReaderNavigationHidden();assert.equal(calls.length,2);
 assert.match(central,/onHidden\(\(\):void=>\{this\.readerNavigationHidden=true;this\.hidden\(\);\}\)/);
});
test('Settings central native route keeps warm seed but strict data and account reads wait for onShown',()=>{
 assert.match(central,/SettingsIslandHost\([^\n]*navigationShown:this\.settingsShown/);
 assert.match(central,/onShown\([^\n]*this\.settingsShown=true/);
 assert.match(settings,/SettingsContent\(\{ params: this\.initialParams, active: this\.hostVisible && !this\.rulesRouteOpen,[^\n]*navigationShown: this\.navigationShown/);
 const calls=[];const context=vm.createContext({});
 vm.runInContext(stripTypeScriptTypes('class S{'+method(settings,'onSettingsNavigationShown()')+'};globalThis.S=S;'),context);
 const p=Object.assign(new context.S(),{pageActive:true,navigationShown:false,settingsReadStarted:false,section:'multiRole',settingsSaving:()=>false,busy:false,seedVoiceSummary(){calls.push('voice')},loadRemoteNetworkPermission(){calls.push('permission')},load(){calls.push('preferences')},onAccountAppActive(){calls.push('account')}});
 p.onSettingsNavigationShown();assert.deepEqual(calls,[]);
 p.navigationShown=true;p.onSettingsNavigationShown();p.onSettingsNavigationShown();assert.deepEqual(calls,['voice','permission','preferences','account']);
 p.pageActive=false;p.settingsReadStarted=false;p.onSettingsNavigationShown();assert.equal(calls.length,4);
});
test('the book-rule sheet uses a bounded native lazy list, refreshing only committed or refreshed data',()=>{
 const panel=reader.slice(reader.indexOf('@Builder replacePanel()'),reader.indexOf('@Builder tocGroupRow'));
 assert.match(panel,/LazyForEach\(this\.replacementSource,[\s\S]*?\.cachedCount\(2\)/);
 assert.match(method(reader,'async loadReplacements()'),/this\.replacementSource\.replace\(snapshot\.local\)/);
 assert.match(method(reader,'async persistReplacements('),/await ReplacementStore\.saveLocal\(id,next\);[\s\S]*?this\.replacementSource\.replace\(next\)/);
 assert.match(panel,/this\.deleteReplacement\(index\)/);
});
test('restored reading tools cannot close through the native rule sheet disappearance tail',()=>{
 const calls=[];
 const c=vm.createContext({DIRECTORY_MENU_MS:120,Curve:{FastOutSlowIn:0}});
 vm.runInContext(stripTypeScriptTypes('class R{'+method(reader,'closeReaderPrimaryPanel(')+'};globalThis.R=R;'),c);
 const r=Object.assign(new c.R(),{controls:false,replacementSheetFlow:true,readerPrimaryPanelActive(){return true},clearReaderPrimaryFlags(){calls.push('clear')},applyWindowStyle(){calls.push('bars')},getUIContext(){return{animateTo(opts,fn){fn()}}}});
 r.closeReaderPrimaryPanel();assert.deepEqual(calls,[]);assert.equal(r.controls,false);
 r.replacementSheetFlow=false;r.closeReaderPrimaryPanel();assert.deepEqual(calls,['clear','bars']);assert.equal(r.controls,true);
});
