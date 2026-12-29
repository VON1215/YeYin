import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,appThemeFor,ensureThemeContrast,scrimOver,themeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
import {shelfBoardStyle} from '../entry/src/main/ets/service/ShelfRhythm.ts';
import {shelfModeShowsRecent} from '../entry/src/main/ets/service/ShelfModes.ts';
const index=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
function method(name){const a=index.indexOf('  private '+name),b=index.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return index.slice(a,b);}
function harness(){
 const calls=[];const ctx={shelfBoardStyle,shelfModeShowsRecent,ensureThemeContrast,scrimOver,WindowStyle:{apply:(...args)=>calls.push(args)}};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Shelf{'+['shelfStatusTop()','folderOverlayScrimColor()','folderSurface()','shelfNavigationColor()','pageManaging(','pageSearching(','syncTheme()','shelfSheetVisible()','shelfSheetMaskVisible()','nativeShelfPaintRequested()','nativeShelfSheetVisible()','syncShelfWindowStyle()','shelfBackdropChanged()'].map(method).join('\n')+'};globalThis.Shelf=Shelf;'),ctx);
 const h=new ctx.Shelf();Object.assign(h,{foreground:true,appActive:true,shelfType:'classic',managing:false,searching:false,activeRoot:'',activeGroup:'',shelfBackdropPaintQueued:false,nativeDockedClosingSheets:[],sortSheetNativeClosing:false,
 themeKey:APP_UI_THEME_KEY,updateAutoSyncVisibility(){},tv(){return appThemeFor(this.themeKey);},showingFolder(){return Boolean(this.activeRoot||this.activeGroup);}});
 return{h,calls};
}
test('classic root status band exactly matches light/dark reference header color but keeps lower nav base',()=>{
 const {h,calls}=harness();
 for(const theme of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){
  h.themeKey=theme; const t=appThemeFor(theme),backdrop=shelfBoardStyle(t.dark).backdrop;
  h.syncShelfWindowStyle();assert.equal(calls.at(-1)[0],'#00000000');assert.equal(h.shelfStatusTop(),backdrop);assert.equal(calls.at(-1)[2],'#00000000');assert.equal(calls.at(-1)[5],t.bg);assert.ok(themeContrast(calls.at(-1)[1],backdrop)>=4.5);
  for(const n of ['searching','managing']){const before=h[n];h[n]=true;h.syncShelfWindowStyle();assert.equal(calls.at(-1)[0],'#00000000');assert.equal(h.shelfStatusTop(),n==='searching'?backdrop:t.bg);assert.equal(calls.at(-1)[5],t.bg);h[n]=before;}
  for(const key of ['activeRoot','activeGroup']){
   h[key]='fixture';h.syncShelfWindowStyle();
   const masked=scrimOver(backdrop,h.folderOverlayScrimColor());assert.equal(calls.at(-1)[0],'#00000000');assert.equal(h.shelfStatusTop(),backdrop);assert.equal(calls.at(-1)[2],'#00000000');assert.equal(calls.at(-1)[5],t.bg);assert.ok(themeContrast(calls.at(-1)[1],masked)>=4.5);
   h.folderSortOverlayOpen=true;h.syncShelfWindowStyle();assert.equal(calls.at(-1)[0],'#00000000');assert.equal(calls.at(-1)[2],'#00000000');h.folderSortOverlayOpen=false;h.folderSortOverlayClosing=true;h.syncShelfWindowStyle();assert.equal(calls.at(-1)[0],'#00000000');h.folderSortOverlayClosing=false;
   h.renameSheet=true;h.syncShelfWindowStyle();assert.equal(calls.at(-1)[0],'#00000000');assert.equal(calls.at(-1)[2],'#00000000');assert.ok(h.shelfSheetMaskVisible());h.renameSheet=false;
   h.sortSheet=false;h[key]='';
  }
  h.shelfType='compact';h.syncShelfWindowStyle();assert.equal(calls.at(-1)[0],'#00000000');assert.equal(h.shelfStatusTop(),t.bg);h.shelfType='classic';
  h.sortSheet=true;h.syncShelfWindowStyle();assert.equal(calls.at(-1)[0],'#00000000');assert.ok(h.shelfSheetMaskVisible());h.sortSheet=false;
 }
});
test('backdrop watch coalesces synchronous folder/search/management changes, and hidden page never overwrites next window style',async()=>{
 const {h,calls}=harness();h.activeRoot='fixture';h.shelfBackdropChanged();h.activeRoot='';h.searching=true;h.shelfBackdropChanged();h.searching=false;h.shelfBackdropChanged();
 await Promise.resolve();assert.equal(calls.length,1);assert.equal(calls[0][0],'#00000000');assert.equal(h.shelfStatusTop(),shelfBoardStyle(false).backdrop);
 h.managing=true;h.shelfBackdropChanged();h.foreground=false;await Promise.resolve();assert.equal(calls.length,1);
 h.foreground=true;h.appActive=false;h.shelfBackdropChanged();await Promise.resolve();assert.equal(calls.length,1);
});
test('shelf status palette is reactive only on visual state, no safe-area or native geometry rewrite',()=>{
 for(const key of ['searching','managing','activeRoot','activeGroup','shelfType'])assert.match(index,new RegExp("@State @Watch\\('shelfBackdropChanged'\\) "+key));
 const methodSource=method('shelfBackdropChanged()');assert.doesNotMatch(methodSource,/reload\(|filter\(|setTimeout\(|setWindowLayoutFullScreen|ignoreLayoutSafeArea/);
 assert.match(index,/WindowStyle.apply\('#00000000', ensureThemeContrast\(t.statusInk, top, 4.5\), '#00000000', ensureThemeContrast\(t.statusInk, nav, 4.5\), true, nav\)/);
});

test('folder open/close keeps identical native status fields and applies one animated TOP scrim over retained root paint',()=>{const {h,calls}=harness();for(const theme of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){h.themeKey=theme;for(const scope of ['activeRoot','activeGroup']){h[scope]='';h.syncTheme();const base=calls.at(-1).slice(0,2);h[scope]='fixture';h.syncTheme();assert.deepEqual(calls.at(-1).slice(0,2),base);h[scope]='';h.syncTheme();assert.deepEqual(calls.at(-1).slice(0,2),base);}}const build=index.slice(index.indexOf('  build() {'));assert.match(build,/id\('rootShelfLayer'\)\.width\('100%'\)\.height\('100%'\)\s*\.background\(this\.shelfStatusTop\(\), \{ ignoresLayoutSafeAreaEdges: this\.shelfHasTopInset\(\) \? \[\] : \[LayoutSafeAreaEdge.TOP\] \}\)/);const overlay=index.slice(index.indexOf('  @Builder folderOverlay()'),index.indexOf('  build() {'));assert.match(overlay,/id\('folderOverlayScrim'\)\.width\('100%'\)\.height\('100%'\)\s*\.background\(this\.folderOverlayScrimColor\(\), \{ ignoresLayoutSafeAreaEdges: this\.shelfHasTopInset\(\) \? \[\] : \[LayoutSafeAreaEdge.TOP\] \}\)\s*\.opacity\(this\.folderFrameOpacity\)/);assert.equal((overlay.match(/folderOverlayScrimColor\(\)/g)||[]).length,1);});
