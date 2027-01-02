import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as mode from '../entry/src/main/ets/model/AppAppearanceState.ts';
import * as theme from '../entry/src/main/ets/model/AppTheme.ts';
const src=(n)=>fs.readFileSync('entry/src/main/ets/'+n,'utf8');
test('appearance default follows system; explicit modes independent of saved reading palette',()=>{
 assert.equal(mode.normalizeAppAppearance(''),'system'); assert.equal(mode.normalizeAppAppearance('invalid'),'system');
 assert.equal(mode.resolveAppAppearance('system',true),theme.APP_UI_DARK_THEME_KEY);
 assert.equal(mode.resolveAppAppearance('system',false),theme.APP_UI_THEME_KEY);
 assert.equal(mode.resolveAppAppearance('light',true),theme.APP_UI_THEME_KEY);
 assert.equal(mode.resolveAppAppearance('dark',false),theme.APP_UI_DARK_THEME_KEY);
 assert.equal(theme.appThemeFor('paper').key,'paper'); assert.equal(theme.appThemeFor('white').key,'white');
 assert.equal(theme.appThemeFor(theme.APP_UI_THEME_KEY).bg,'#f1f3f5'); assert.equal(theme.appThemeFor(theme.APP_UI_THEME_KEY).surface,'#ffffff');
});
test('dark UI palette is separate and readable on neutral surface hierarchy',()=>{
 const t=theme.appThemeFor(theme.APP_UI_DARK_THEME_KEY);
 assert.equal(t.dark,true); assert.notEqual(t.bg,theme.appThemeFor('night').bg);
 for(const bg of [t.bg,t.surface,t.surfaceAlt,t.field,t.accentSoft,t.dangerSoft])for(const fg of [t.text,t.muted,t.icon,t.accent,t.dangerText])assert.ok(theme.themeContrast(fg,bg)>=4.5,fg+' on '+bg);
 assert.ok(theme.themeContrast(t.onPrimary,t.primary)>=4.5);
 assert.equal(theme.appThemeFor(theme.APP_UI_DARK_THEME_KEY),t);
});
test('serialized mode requests persist then publish; failures do not leave inconsistent preference',async ()=>{
 const seen=[];let current='system';
 const q=new mode.AppAppearanceQueue((v)=>current=v,()=>current);
 const a=q.request('dark',async(v)=>{seen.push('save:'+v);},async(v)=>{seen.push('native:'+v);});
 const b=q.request('light',async(v)=>{seen.push('save:'+v);},async(v)=>{seen.push('native:'+v);});
 await Promise.all([a,b]);assert.equal(current,'light');assert.deepEqual(seen,['save:dark','native:dark','save:light','native:light']);
 await assert.rejects(q.request('dark',async(v)=>{seen.push('save:'+v);},async(v)=>{if(v==='dark')throw Error('native');}));
 assert.equal(current,'light');assert.equal(seen.at(-1),'save:light');
});
test('entry loads only appearance preferences and syncs native palette after page load',()=>{
 const entry=src('entryability/EntryAbility.ets'),service=src('service/AppAppearance.ets');
 assert.match(entry,/AppAppearance.init\(this.context\)[\s\S]*?loadContent\('pages\/Index'[\s\S]*?AppAppearance.windowReady/);
 assert.match(entry,/onConfigurationUpdate[\s\S]*?AppAppearance.configurationChanged/);
 assert.match(service,/getPreferences\(context, \{ name: 'uiAppearance' \}\)/);
 assert.doesNotMatch(service,/Library\.(?:style|setSetting|saveSettingsPreference)|ReadingStyle|setSetting\('theme'/);
});
test('failed preference write never publishes and same-mode retry rewrites selection',async()=>{
 let current='system';const stored=[];const native=[];const q=new mode.AppAppearanceQueue(v=>current=v,()=>current);
 await assert.rejects(q.request('dark',async(v)=>{stored.push(v);if(v==='dark')throw Error('storage');},async(v)=>{native.push(v);}));
 assert.equal(current,'system');assert.deepEqual(stored,['dark','system']);assert.deepEqual(native,['system']);
 await q.request('system',async(v)=>stored.push(v),async(v)=>native.push(v));
 assert.equal(stored.at(-1),'system'); assert.equal(native.at(-1),'system');
});
test('native observer and system reset reconcile only system mode, no stale generation repaint',()=>{
 const service=src('service/AppAppearance.ets');
 assert.match(service,/configurationChanged\(config: Configuration\)[\s\S]*?AppAppearance.mode !== 'system' \|\| AppAppearance.pending > 0/);
 assert.match(service,/deviceInfo.sdkApiVersion < 24/);
 assert.match(service,/AppAppearance.generation === generation/);
 assert.match(service,/COLOR_MODE_NOT_SET/);
 assert.match(service,/foreground \|\| !AppAppearance.systemKnown/);
 const entry=src('entryability/EntryAbility.ets');
 assert.match(entry,/AppAppearance.refresh\(this.context, true\)/);
});
