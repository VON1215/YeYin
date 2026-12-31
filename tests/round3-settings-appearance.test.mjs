import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import * as language from '../entry/src/main/ets/service/AppLanguage.ts';
const settings=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
test('Settings has separate three-mode appearance page, follow-system initial state and reactive UI theme',()=>{
 assert.match(settings,/@StorageProp\('appUiAppearanceMode'\) appearanceMode: string = 'system'/);
 assert.match(settings,/@StorageProp\('appUiResolvedThemeKey'\) @Watch\('onAppearanceThemeChanged'\) themeKey: string = APP_UI_THEME_KEY/);
 assert.match(settings,/id\('appearanceEntry'\)/);
 assert.match(settings,/this.onOpen\('Settings', settingsIslandParams\('appearance'\)\)/);
 const start=settings.indexOf('@Builder appearancePicker()'),end=settings.indexOf('  @Builder ',start+1),panel=settings.slice(start,end);
 assert.match(panel,/ForEach\(\['system', 'light', 'dark'\]/);
 assert.match(panel,/this\.appearanceMode === mode/);
 assert.match(panel,/this\.saveAppearanceMode\(mode\)/);
 assert.match(panel,/id\('appearanceOption_' \+ mode\)/);
 assert.match(panel,/constraintSize\(\{ minHeight: 56 \}\)/);
 assert.doesNotMatch(panel,/仅改变应用界面，不改变书籍的阅读背景与正文排版/);
 assert.doesNotMatch(panel,/Library\.style/);
 assert.match(settings,/PageHeader\(\{ title:[^\n]*themeKey: this\.themeKey/);
 assert.match(settings,/AppIcon\(\{[^}]*themeKey: this\.themeKey/);
 assert.match(settings,/onAppearanceThemeChanged\(\): void \{\s*if \(!this\.pageActive \|\| this\.disposed\) \{ return; \}/);
 assert.match(settings,/hideSettingsPage\(\): void \{\s*this\.communityLinkGeneration\+\+;(?:\s|\/\/[^\n]*\n)*this\.pageActive = false;/);
 assert.match(settings,/\$r\('app.color.app_dialog_cancel'\)/);
 assert.match(settings,/\$r\('app.color.app_dialog_danger'\)/);
});
test('Settings call commits appearance only through AppAppearance and rejects duplicate or failing writes',async()=>{
 const start=settings.indexOf('private async saveAppearanceMode('),end=settings.indexOf('  private ',start+1);
 assert.ok(start>=0&&end>start);
 const code=settings.slice(start,end).trim().replace(/^private async \w+\(/,'async function(');
 const writes=[],notices=[];let release,fail=false;
 const ctx={appearanceMode:'system',appearanceSaving:false,disposed:false,settingsSaving(){return this.appearanceSaving},t:v=>v,toast:v=>notices.push(v),getUIContext:()=>({getHostContext:()=>({id:'synthetic'})})};
 const run=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{AppAppearance:{async setMode(context,mode){writes.push([context.id,mode]);if(fail)throw Error('failure');await new Promise(r=>release=r);ctx.appearanceMode=mode;}}});
 await run.call(ctx,'system');assert.equal(writes.length,0);
 await run.call(ctx,'invalid');assert.equal(writes.length,0);
 const task=run.call(ctx,'dark');await run.call(ctx,'light');assert.equal(writes.length,1);assert.equal(ctx.appearanceMode,'system');release();await task;
 assert.deepEqual(writes,[['synthetic','dark']]);assert.equal(ctx.appearanceMode,'dark');assert.equal(ctx.appearanceSaving,false);
 fail=true;await run.call(ctx,'light');assert.equal(ctx.appearanceMode,'dark');assert.equal(ctx.appearanceSaving,false);assert.ok(notices.some(v=>v.includes('未保存')));
});
test('appearance labels remain localized after removing the annotation',()=>{
 for(const label of ['应用外观','浅色','深色']){
  assert.notEqual(language.localizeText(label,'en'),label,label);
  assert.notEqual(language.localizeText(label,'zh-Hant'),label,label);
 }
});

test('actual appearance watcher cannot write system colors during Settings OUT or after disposal',()=>{
 const extract=(mark)=>{const start=settings.indexOf(mark);assert.ok(start>=0);return settings.slice(start,settings.indexOf('\n  }',start)+4).replace(/^  private /,'  ');};
 const calls=[];const ctx={WindowStyle:{apply(...args){calls.push(args);}}};
 const source='class Settings{'+settings.slice(settings.indexOf('  private pageBacking()'),settings.indexOf('  private onAppearanceThemeChanged()'))+extract('  private onAppearanceThemeChanged()')+'\n'+extract('  private activeChanged()')+'\n'+extract('  private hideSettingsPage()')+'\n'+extract('  private cancelVoiceSummary()')+'} ;globalThis.Settings=Settings;';
 vm.runInNewContext(stripTypeScriptTypes(source),ctx);
 const avatar={id:'synthetic-authenticated-avatar'},ui=new ctx.Settings();Object.assign(ui,{pageActive:true,disposed:false,loading:true,loadGeneration:3,voiceSummaryGeneration:0,voiceSummaryTimer:-1,preferencesPending:false,huaweiAvatar:avatar,huaweiAvatarUri:'fixture',tv:()=>({bg:'#FFFFFF',statusInk:'#111111'})});
 ui.onAppearanceThemeChanged();assert.deepEqual(calls,[['#00000000','#111111','#00000000','#111111',true,'#FFFFFF']]);
 ui.active=false;ui.activeChanged();assert.equal(ui.pageActive,false);assert.equal(ui.loading,false);assert.equal(ui.loadGeneration,4);assert.equal(ui.preferencesPending,true);assert.equal(ui.huaweiAvatar,avatar);
 ui.onAppearanceThemeChanged();assert.equal(calls.length,1,'hidden outgoing page must never overwrite incoming native palette');
 ui.pageActive=true;ui.disposed=true;ui.onAppearanceThemeChanged();assert.equal(calls.length,1,'disposed page cannot write native palette either');
});
