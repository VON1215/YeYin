import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { APP_UI_THEME_KEY, APP_UI_DARK_THEME_KEY, appThemeFor } from '../entry/src/main/ets/model/AppTheme.ts';
const root=new URL('../entry/src/main/',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const src=read('ets/service/NativeDialogAppearance.ets').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
test('native dialog surface disables blur only for resolved default light app UI',()=>{
 let key;const ctx={APP_UI_THEME_KEY,APP_UI_RESOLVED_STORAGE_KEY:'appUiResolvedThemeKey',appThemeFor,AppStorage:{get(name){assert.equal(name,'appUiResolvedThemeKey');return key;}},BlurStyle:{NONE:99}};
 vm.runInNewContext(stripTypeScriptTypes(src)+';globalThis.bg=nativeDialogBackground;globalThis.blur=nativeDialogBlur;',ctx);
 for(const light of [undefined,APP_UI_THEME_KEY]){key=light;assert.equal(ctx.bg(),'#ffffff');assert.equal(ctx.blur(),99);}
 for(const other of [APP_UI_DARK_THEME_KEY,'paper','white','night','custom:#c0ffee']){key=other;assert.equal(ctx.bg(),undefined);assert.equal(ctx.blur(),undefined);}
});
test('every native direct confirm uses the shared appearance while keeping native action semantics',()=>{
 let total=0;
 for(const dir of ['ets/components/','ets/pages/'])for(const f of readdirSync(new URL(dir,root)).filter(n=>n.endsWith('.ets'))){
  const source=read(dir+f);const calls=[...source.matchAll(/\.showDialog\(\{/g)];total+=calls.length;
  for(const c of calls)assert.match(source.slice(c.index,c.index+120),/\.showDialog\(\{ backgroundColor: nativeDialogBackground\(\), backgroundBlurStyle: nativeDialogBlur\(\),/,f);
 }
 assert.equal(total,51);
});
test('initial light window and settings route backing match shell gray; dark splash is unchanged',()=>{
 const light=appThemeFor(APP_UI_THEME_KEY),dark=appThemeFor(APP_UI_DARK_THEME_KEY);
 const window=read('ets/service/WindowStyle.ets');assert.ok(window.includes(`background: '${light.bg}', foreground: '${light.statusInk}', navigation: '${light.bg}', navigationForeground: '${light.statusInk}'`));
 const resources=variant=>JSON.parse(read(`resources/${variant}/element/color.json`)).color.find(x=>x.name==='start_window_background').value;
 assert.equal(resources('base'),light.bg);assert.equal(resources('dark'),dark.bg);
 const destination=read('ets/components/SettingsIslandDestination.ets');assert.match(destination,/@StorageProp\('appUiResolvedThemeKey'\)/);assert.match(destination,/\.hideTitleBar\(true\)\.backgroundColor\(appThemeFor\(this.uiThemeKey\)\.bg\)/);
});
