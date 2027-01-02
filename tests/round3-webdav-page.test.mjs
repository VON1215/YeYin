import { simplifiedUiText } from './ui-contract-source.mjs';
import {backupSummaryText} from '../entry/src/main/ets/model/BackupUiSummary.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page = new URL('../entry/src/main/ets/pages/WebDavSettings.ets',import.meta.url);
const src = () => readFileSync(page,'utf8');
const method = (name,next) => src().slice(src().indexOf('private async '+name+'('),src().indexOf(next,src().indexOf('private async '+name+'(')));
test('route and appearance, password input always obscured; no automatic network on page load',()=>{
 const s=src();
 const routes = JSON.parse(readFileSync(new URL('../entry/src/main/resources/base/profile/main_pages.json',import.meta.url),'utf8'));
 assert.ok(routes.src.includes('pages/WebDavSettings'));
 assert.match(s, /@StorageProp\('appUiResolvedThemeKey'\)/);
 assert.match(s, /InputType\.Password\)\.showPasswordIcon\(false\)/);
 const load=method('load','private async save');
 assert.match(load,/this\.refreshProfiles\(generation\)/); assert.match(s,/await WebDavSync\.profiles\(\)/); assert.match(s,/await WebDavSync\.settings\(\)/);
 assert.doesNotMatch(load,/prepareUpload|prepareDownload|\.upload\(|\.restore\(/);
});
test('explicit upload confirms destination and scope before sending, discards abandoned previews',()=>{
 const s=method('upload','private async download');
 assert.ok(s.indexOf('showDialog')<s.indexOf('WebDavSync.prepareUpload'));
 assert.ok(s.indexOf('WebDavSync.prepareUpload')<s.lastIndexOf('showDialog'));
 assert.ok(s.lastIndexOf('showDialog')<s.indexOf('WebDavSync.upload'));
 assert.match(s,/answer\.index !== 1/);
 assert.match(s,/WebDavSync\.discard\(token\)/);
});
test('download preview and explicit local merge confirmation, no automatic replace',()=>{
 const s=method('download','private async changeFullAuto');
 assert.ok(s.indexOf('showDialog')<s.indexOf('WebDavSync.prepareDownload'));
 assert.ok(s.indexOf('WebDavSync.prepareDownload')<s.lastIndexOf('showDialog'));
 assert.ok(s.lastIndexOf('showDialog')<s.indexOf('WebDavSync.restore'));
 assert.match(s,/answer\.index !== 1/);
 assert.match(s,/WebDavSync\.discard\(token\)/);
 assert.match(s,/preview\.summary/);
});
test('unsupported transport prevents any sync and controls disable while busy',()=>{
 const s=src();
 assert.match(s,/WebDavSync\.transportSupported\(\)/);
 for(const name of ['upload','download']) assert.match(method(name,name==='upload'?'private async download':'private async changeFullAuto'),/!this\.canSync\(\)/);
 assert.match(s,/enabled\(this\.canSync\(\)\)/);
});
test('portable settings have a separate opt-in and default to retaining local settings',()=>{
 const s=method('download','private async changeFullAuto');
 assert.match(s,/restoreSettings: boolean = false/);
 assert.match(s,/if \(preview\.hasSettings\)/);
 assert.match(s,/restoreSettings = choice\.index === 1/);
 assert.match(s,/WebDavSync\.restore\(token, restoreSettings\)/);
});
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
function mockPage(answers, overrides={}, autoOverrides={}) {
 const s=src();
 const source='class WebDavSettings {'+s.slice(s.indexOf('  @StorageProp'),s.indexOf('  build()')).replace(/@StorageProp\([^)]*\) @Watch\([^)]*\) /g,'').replace(/@State /g,'')+'} globalThis.page=new WebDavSettings();';
 const calls=[];
 const summary={books:2,matched:1,skipped:1,incompatible:0,addedMarks:3,addedNotes:4,restoredProgress:1,pendingBooks:0,pendingMarks:0,pendingNotes:0};
 const settings={endpoint:'https://example.invalid/reader.json',username:'fixture',hasPassword:true};
 const profile={id:'test-profile',name:'Fixture',...settings};
 const WebDavSync={
  transportSupported(){return true;},
  async readingDataAutoEnabled(){return false;},async compositeV3AutoEnabled(){return false;},
  async settings(){calls.push(['settings']);return settings;},
  async profiles(){return {profiles:[profile],activeId:profile.id};},
  async saveProfile(){calls.push(['save']);},
  async clear(){calls.push(['clear']);},
  async prepareUpload(){calls.push(['prepareUpload']);return {token:'up',existing:true,books:2,marks:3,notes:4,hasSettings:true};},
  async upload(token){calls.push(['upload',token]);},
  async prepareDownload(){calls.push(['prepareDownload']);return {token:'down',summary,hasSettings:true};},
  async restore(token,restoreSettings){calls.push(['restore',token,restoreSettings]);return {summary,settingsStatus:restoreSettings?'restored':'preserved'};},
  discard(token){calls.push(['discard',token]);},
  ...overrides
 };
 let enabled=false;
 const autoCalls=[];
 const autoStatus=()=>({enabled,running:false,message:enabled?'enabled':'disabled',destination:'https://example.invalid/reader.progress.json',configurationKey:'fixture-identity'});
 const WebDavAutoProgress={
  async status(){return autoStatus();},
  async setEnabled(value,destination,key){autoCalls.push([value,destination,key]);enabled=value;return autoStatus();},
  ...autoOverrides
 };
 const context={appUiText:simplifiedUiText,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,readingDataLabel:(_l,s)=>s,webDavServerLabel:()=> 'example.invalid',backupSummaryText,WebDavSync,WebDavAutoProgress,ProgressAutoProvider:{async retireLegacyWebDavConsent(){return 'none';}},Library:{async readSettingsPreference(){return '';}},WebDavAutoReadingData:{statusMessage(){return '';}},WEBDAV_AUTO_PROGRESS_CONSENT_KEY:'legacy',WEBDAV_AUTO_READING_DATA_CONSENT_KEY:'full',WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY:'v3',WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY:'v4',WebDavAutoCompositeV3:{status(){return 'idle'}},APP_UI_THEME_KEY:'app-ui-light',$r:r=>r};
 vm.runInNewContext(stripTypeScriptTypes(source),context);
 const page=context.page;
 page.getUIContext=()=>({getPromptAction:()=>({async showDialog(d){calls.push(['dialog',d.title]);return {index:answers.shift()??0};}})});
 return {page,calls,autoCalls};
}
test('mock UI open/save and rejected first upload disclosure never touch network', async()=>{
 const {page,calls}=mockPage([0]);
 await page.load(); page.openConfigEdit(page.profiles[0]); await page.save(); await page.upload();
 assert.deepEqual(calls.map(c=>c[0]),['settings','save','settings','dialog']);
 assert.equal(page.password,'');
 assert.equal(page.busy,false);
});
test('mock UI upload confirmed remote preview but cancelled merged upload never PUTs and discards token',async()=>{
 const {page,calls}=mockPage([1,0]);
 await page.load(); await page.upload();
 assert.deepEqual(calls.map(c=>c[0]),['settings','dialog','prepareUpload','dialog','discard']);
 assert.deepEqual(calls.at(-1),['discard','up']);
});
test('mock UI download preview cancelled does not restore; actual confirm defaults retain device preferences',async()=>{
 const cancelled=mockPage([1,0]);
 await cancelled.page.load(); await cancelled.page.download();
 assert.deepEqual(cancelled.calls.map(c=>c[0]),['settings','dialog','prepareDownload','dialog','discard']);
 const retained=mockPage([1,1,0]);
 await retained.page.load(); await retained.page.download();
 assert.deepEqual(retained.calls.find(c=>c[0]==='restore'),['restore','down',false]);
 const apply=mockPage([1,1,1]);
 await apply.page.load(); await apply.page.download();
 assert.deepEqual(apply.calls.find(c=>c[0]==='restore'),['restore','down',true]);
});
test('mock UI system API below threshold blocks network; unsaved account edits block reuse',async()=>{
 const old=mockPage([1,1],{transportSupported(){return false;}});
 await old.page.load(); await old.page.upload(); await old.page.download();
 assert.deepEqual(old.calls,[['settings']]);
 const changed=mockPage([1,1]);
 await changed.page.load();changed.page.endpoint='https://elsewhere.invalid/backup.json';
 await changed.page.upload();await changed.page.download();
 assert.deepEqual(changed.calls,[['settings']]);
});

test('mock partial settings failure reports merged reading records and failed preference restore separately',async()=>{
 const {page}=mockPage([1,1,1],{async restore(){return {summary:{books:2,matched:1,skipped:1,incompatible:0,addedMarks:3,addedNotes:4,restoredProgress:1},settingsStatus:'failed'};}});
 await page.load(); await page.download();
 assert.equal(page.statusError,true);
 assert.match(page.status,/已完成本机阅读数据合并/);
 assert.match(page.status,/常规偏好恢复失败/);
});test('auto progress switch is off by default, explicit destination confirmation before enable; disable does not prompt',()=>{
 const s=src();
 assert.match(s,/@State autoEnabled: boolean = false/);
 const p=method('changeAutoProgress','private async load');
 assert.ok(p.indexOf('WebDavAutoProgress.status') < p.indexOf('showDialog'));
 assert.ok(p.indexOf('showDialog') < p.indexOf('WebDavAutoProgress.setEnabled(true'));
 assert.match(p,/WebDavAutoProgress\.setEnabled\(false\)/);
 assert.doesNotMatch(s,/id\('webDavAutoProgress'\)/);
 assert.match(s,/进度自动同步/);
});

test('mock auto sync default off; declined disclosure never enables, accepts exact destination and identity, disable without prompt',async()=>{
 const cancelled=mockPage([0]);
 await cancelled.page.load();
 assert.equal(cancelled.page.autoEnabled,false);
 await cancelled.page.changeAutoProgress(true);
 assert.deepEqual(cancelled.autoCalls,[]);
 assert.equal(cancelled.page.autoSwitchValue,false);
 const confirmed=mockPage([1]);
 await confirmed.page.load();
 await confirmed.page.changeAutoProgress(true);
 assert.deepEqual(confirmed.autoCalls,[[true,'https://example.invalid/reader.progress.json','fixture-identity']]);
 assert.equal(confirmed.page.autoEnabled,true);
 const dialogCount=confirmed.calls.filter(c=>c[0]==='dialog').length;
 await confirmed.page.changeAutoProgress(false);
 assert.deepEqual(confirmed.autoCalls.at(-1),[false,undefined,undefined]);
 assert.equal(confirmed.page.autoEnabled,false);
 assert.equal(confirmed.calls.filter(c=>c[0]==='dialog').length,dialogCount);
});
test('mock auto sync refuses unsupported SDK or unsaved endpoint; disable still possible with unsaved edits',async()=>{
 const old=mockPage([1],{transportSupported(){return false;}});
 await old.page.load();await old.page.changeAutoProgress(true);
 assert.deepEqual(old.autoCalls,[]);
 const changed=mockPage([1]); await changed.page.load();await changed.page.changeAutoProgress(true);
 changed.page.endpoint='https://elsewhere.invalid/backup.json';
 await changed.page.changeAutoProgress(false);
 await changed.page.changeAutoProgress(true);
 assert.equal(changed.autoCalls.length,2);
});import {webDavServerLabel} from '../entry/src/main/ets/model/WebDav.ts';
test('saved card displays validated host only, with no endpoint userinfo, path, query or password reflected',()=>{
 assert.equal(webDavServerLabel('https://EXAMPLE.INVALID:8443/dav/private.json'),'example.invalid:8443');
 assert.equal(webDavServerLabel('https://[2001:db8::1]/dav/private.json'),'[2001:db8::1]');
 for(const url of ['https://a:b@example.invalid/a.json','https://example.invalid/a.json?token=x','http://example.invalid/x.json','https://example.invalid/'])assert.equal(webDavServerLabel(url),'');
 const s=src(), cards=s.slice(s.indexOf("Text(this.v3('已保存配置'"),s.indexOf("Text(this.v3('暂无服务器"));
 assert.match(cards,/backgroundColor\(profile.id === this.activeProfileId \? this.tv\(\).accentSoft : this.tv\(\).surface\)/);
 assert.match(cards,/Text\(this.profileSubtitle\(profile\)\)/);
 assert.match(cards,/webDavCurrent_/);
 assert.match(cards,/webDavEnable_[\s\S]+?webDavEdit_/);
 assert.match(cards,/width\(32\).height\(20\).margin\(0\).responseRegion\(\{ x: -6, y: -12, width: 44, height: 44 \}\)/);
 assert.match(cards,/id\('webDavEdit_' \+ profile.id\).width\(44\).height\(44\)/);
 assert.doesNotMatch(cards,/profile\.password|this\.password|onClick\(\(\) => this.activateConfig/);
 assert.doesNotMatch(cards,/profile\.endpoint[\s\S]{0,20}profile\.username/,'profile metadata never enters row identity key');
 assert.match(s,/AppIcon\(\{ name: 'plus', iconSize: 18 \}\)[^\n]*id\('webDavAdd'\)/);
 assert.match(s,/if \(this.editingConfig\) \{[\s\S]+?id\('webDavPassword'\)/);
});
function multiFixture(answers,initial='a'){
 const writes=[]; let active=initial;
 const list=[
  {id:'a',name:'Alpha',endpoint:'https://a.invalid/local.json',username:'fixture-a',hasPassword:true},
  {id:'b',name:'Beta',endpoint:'https://b.invalid/local.json',username:'fixture-b',hasPassword:true}];
 let n=0;
 const h=mockPage(answers,{
  async profiles(){return {profiles:list.map(p=>({...p})),activeId:active}},
  async settings(){const p=list.find(p=>p.id===active);return p?{endpoint:p.endpoint,username:p.username,hasPassword:p.hasPassword}:{endpoint:'',username:'',hasPassword:false}},
  async activateProfile(id){writes.push(['activate',id]);active=id;},
  async saveProfile(id,name,endpoint,username,password){
   writes.push(['save',id,name,endpoint,username,!!password]);
   const old=list.find(p=>p.id===id);
   if(old){Object.assign(old,{name,endpoint,username,hasPassword:true})}
   else{const p={id:'new'+(++n),name,endpoint,username,hasPassword:true};if(!list.length)active=p.id;list.push(p)}
  },
  async removeProfile(id){writes.push(['remove',id]);const i=list.findIndex(p=>p.id===id);if(i>=0)list.splice(i,1);if(active===id)active='';}
 });
 return {...h,writes,list};
}
test('new and inactive profile edit drafts are independent, password reuse is exact-account only and cancel never writes',async()=>{
 const {page,writes}=multiFixture([]);
 await page.load();assert.equal(page.activeProfileId,'a');assert.equal(page.canSync(),true);
 const p=page.profiles[1];
 page.openConfigEdit();assert.equal(page.endpoint,'');assert.equal(page.username,'');assert.equal(page.password,'');assert.equal(page.canSync(),false);
 page.cancelConfigEdit();assert.equal(page.endpoint,'https://a.invalid/local.json');assert.equal(page.canSync(),true);
 page.openConfigEdit(p);assert.equal(page.password,'');assert.equal(page.profilePasswordRetained(),true);assert.equal(page.canSync(),false);
 page.username='changed';assert.equal(page.profilePasswordRetained(),false);page.password='synthetic-input';page.cancelConfigEdit();
 assert.equal(page.password,'');assert.equal(page.endpoint,'https://a.invalid/local.json');assert.deepEqual(writes,[]);
 page.openConfigEdit(p);page.profileName='Beta renamed';await page.save();
 assert.deepEqual(writes.map(w=>w.slice(0,3)),[['save','b','Beta renamed']]);assert.equal(page.activeProfileId,'a');assert.equal(page.editingConfig,false);
 page.openConfigEdit();page.profileName='Gamma';page.endpoint='https://c.invalid/local.json';page.username='fixture-c';page.password='synthetic-input';await page.save();
 assert.equal(page.activeProfileId,'a');assert.equal(page.profiles.length,3);assert.equal(page.password,'');
});
test('switch and off toggle require explicit confirmation, preserve every independent card, no active profile disables sync',async()=>{
 const {page,writes,autoCalls}=multiFixture([0,1,0,1]);
 await page.load();const beta=page.profiles[1];
 await page.changeProfileEnabled(beta,true);assert.equal(page.activeProfileId,'a');assert.deepEqual(writes,[]);
 await page.changeProfileEnabled(beta,true);assert.equal(page.activeProfileId,'b');assert.equal(page.canSync(),true);
 await page.changeProfileEnabled(beta,false);assert.equal(page.activeProfileId,'b');
 await page.changeProfileEnabled(beta,false);assert.equal(page.activeProfileId,'');assert.equal(page.profiles.length,2);assert.equal(page.canSync(),false);
 assert.deepEqual(writes,[['activate','b'],['activate','']]);assert.deepEqual(autoCalls,[]);
});
test('deleting a nonactive profile cannot change the active choice, removing current leaves no active and cancels safely',async()=>{
 const {page,writes}=multiFixture([0,1,1]);
 await page.load();
 page.openConfigEdit(page.profiles[1]);await page.clear();assert.equal(page.profiles.length,2);assert.deepEqual(writes,[]);
 await page.clear();assert.equal(page.profiles.length,1);assert.equal(page.activeProfileId,'a');
 page.openConfigEdit(page.profiles[0]);await page.clear();assert.equal(page.profiles.length,0);assert.equal(page.activeProfileId,'');assert.equal(page.canSync(),false);
 assert.deepEqual(writes,[['remove','b'],['remove','a']]);
});

test('complete sync card is rendered once on the outer page only; add/edit/save/cancel return through the existing editor state', async()=>{
 const s=src(), build=s.slice(s.indexOf('  build()'),s.indexOf('  @Builder configTrailing'));
 const start=build.search(/if \(!this\.editingConfig\) \{\r?\n              Column/);
 assert.ok(start>=0,'complete data sync card must be inside the non-editor branch');
 const end=build.slice(start).search(/\r?\n            \}\r?\n            if \(this\.busy\)/)+start;
 assert.ok(end>start,'only the sync card is guarded, not progress and result feedback');
 const card=build.slice(start,end);
 for(const id of ['webDavAutoCompositeV3','webDavCompositeV3Upload','webDavCompositeV3Download']){
  assert.equal(build.split("id('"+id+"')").length,2);
  assert.ok(card.includes("id('"+id+"')"));
 }
 assert.match(card,/完整数据同步/);
 assert.match(build.slice(0,start),/if \(this\.editingConfig\)[\s\S]*id\('webDavConfigEditor'\)/);
 const {page,writes}=multiFixture([]);
 await page.load();assert.equal(page.editingConfig,false);assert.equal(page.canSync(),true);
 page.openConfigEdit();assert.equal(page.editingConfig,true);assert.equal(page.canSync(),false);
 page.cancelConfigEdit();assert.equal(page.editingConfig,false);assert.equal(page.canSync(),true);assert.deepEqual(writes,[]);
 page.openConfigEdit(page.profiles[1]);assert.equal(page.editingConfig,true);assert.equal(page.canSync(),false);
 await page.save();assert.equal(page.editingConfig,false);assert.equal(page.canSync(),true);
 assert.equal(page.activeProfileId,'a');
});
