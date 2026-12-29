import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,appThemeFor} from '../entry/src/main/ets/model/AppTheme.ts';
const i=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
function part(a,b){const s=i.indexOf(a),e=i.indexOf(b,s+a.length);assert.ok(s>=0&&e>s,a);return i.slice(s,e);}
test('R3 shelf uses resolved appearance reactively without rebuilding book/cache data or touching reading appearance',()=>{
 assert.match(i,/@StorageProp\('appUiResolvedThemeKey'\)[\s\S]{0,100}@Watch\('shelfUiThemeChanged'\)[\s\S]{0,70}themeKey: string = APP_UI_THEME_KEY/);
 const watch=part('  private shelfUiThemeChanged(', '  private syncTheme(');
 assert.match(watch,/this\.resetShelfMenuPalette\(\)/);assert.match(watch,/this\.syncShelfWindowStyle\(\)/);
 assert.doesNotMatch(watch,/reload\(|filter\(|rootSnapshot|Library\.style/);
 assert.match(i,/private tv\(\): AppThemeTokens \{ return appThemeFor\(this\.themeKey\); \}/);
 const dissolve=part('  @Builder dissolvePanel(', '  @Builder group');
 assert.match(dissolve,/id\('dissolveCancel'\)[^\n]*fontColor\(this\.tv\(\)\.text\)\.backgroundColor\(this\.tv\(\)\.field\)/);
 assert.match(dissolve,/id\('dissolveConfirm'\)[^\n]*this\.tv\(\)\.danger : this\.tv\(\)\.primary/);
});
test('R3 lazy immersive material uses effective menu palette, resets on actual change once, leaves intensity to system',()=>{
 const code=part('  private resetShelfMenuPalette(', '  private shelfMenuOptions(');
 const creates=[];const c={deviceInfo:{distributionOSApiVersion:260000,apiAvailable:()=>true},uiMaterial:{isImmersiveMaterialSupported:()=>true,getMaterialInfo:()=>({state:1}),MaterialState:{DISABLE:2},ImmersiveStyle:{THICK:3},ImmersiveMaterial:class{constructor(options){creates.push(options);this.options=options}}}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 let theme=APP_UI_THEME_KEY;const h=new c.H();Object.assign(h,{tv:()=>appThemeFor(theme),shelfMenuPalette:'',shelfMenuMaterialProbed:false,shelfMenuMaterialReady:false});
 h.prepareShelfMenuMaterial();h.prepareShelfMenuMaterial();assert.equal(creates.length,1);assert.equal(creates[0].materialColor,'#E6F3F3F3');
 theme=APP_UI_DARK_THEME_KEY;h.resetShelfMenuPalette();assert.equal(h.shelfMenuMaterialReady,false);assert.equal(h.shelfMenuMaterial,undefined);assert.equal(creates.length,1,'appearance change itself does not generate a GPU material');
 h.prepareShelfMenuMaterial();h.prepareShelfMenuMaterial();assert.equal(creates.length,2);assert.equal(creates[1].materialColor,'#E61E1E1E');
 assert.deepEqual(Object.keys(creates[1]).sort(),['materialColor','style']);
});
test('R3 dark-only folder shell uses distinguishable theme surface without changing light book imagery or geometry',()=>{
 const overlay=part('  @Builder folderOverlay(', '  build()');
 assert.match(overlay,/backgroundColor\(this\.folderSurface\(\)\)/);
 assert.match(i,/private folderSurface\(\): string \{ return this\.tv\(\)\.dark \? this\.tv\(\)\.surface : this\.tv\(\)\.bg; \}/);
 assert.match(i,/backgroundColor\(folderPage \? this\.folderSurface\(\) : this\.tv\(\)\.bg\)/);
 assert.match(i,/app\.media\.book_cloth_blue/);assert.match(i,/fontColor\('#f6f4ed'\)/);
});