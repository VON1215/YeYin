import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {appThemeFor,APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,themeContrast,scrimOver} from '../entry/src/main/ets/model/AppTheme.ts';
const read=name=>readFileSync(new URL('../entry/src/main/ets/'+name,import.meta.url),'utf8');
const names=['About','AnalysisSettings','CastLibrary','DataStorage','WebDavSettings'];
function method(src,name){const start=src.indexOf('  private '+name+'(');assert.ok(start>=0);const p=src.indexOf('{',start);let depth=1,end=p+1;while(depth&&end<src.length){if(src[end]==='{')depth++;if(src[end]==='}')depth--;end++;}assert.equal(depth,0);return src.slice(start+10,end);}
test('all remaining ordinary pages use actual bottom layout and transparent native bars, while native dialogs keep own mask',()=>{
 for(const name of names){const src=read('pages/'+name+'.ets');assert.match(src,/\.background\(this\.tv\(\)\.bg, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM\] \}\)/,name);
  assert.match(src,/\.height\(WindowStyle.fullWindowLayout\(\) \? '100%' : \(this\.navigationInset >= 0 \? LayoutPolicy\.matchParent : '100%'\)\)/,name);
  assert.match(src,/\.ignoreLayoutSafeArea\(!WindowStyle.fullWindowLayout\(\) && this\.navigationInset >= 0 \? \[LayoutSafeAreaType.SYSTEM\] : \[\], !WindowStyle.fullWindowLayout\(\) && this\.navigationInset >= 0 \? \[LayoutSafeAreaEdge.BOTTOM\] : \[\]\)/,name);
  assert.match(src,/\.padding\(\{ top: \(WindowStyle.fullWindowLayout\(\) \? this.getUIContext\(\).px2vp\(WindowStyle.cachedStatusTopInset\(\)\) : 0\), bottom: Math\.max\(0, this\.navigationInset\) \}\)/,name);
  assert.equal((src.match(/\.ignoreLayoutSafeArea\(/g)||[]).length,1,name);assert.doesNotMatch(src,/setWindowLayoutFullScreen\(|WindowStyle\.apply\(t\.bg/,name);
  assert.ok(src.includes('onPageHide()'));assert.doesNotMatch(src,/showDialog\([\s\S]{0,400}maskColor:/,name);}
 const about=read('pages/About.ets');assert.equal((about.match(/ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM\]/g)||[]).length,1);
});
test('actual page palette methods only set native bar paint while shown, no changes for hidden outgoing routes; app contrast remains readable',()=>{
 for(const name of names){const src=read('pages/'+name+'.ets'),calls=[];const ctx={WindowStyle:{apply:(...args)=>calls.push(args)}};
 const fn=vm.runInNewContext(stripTypeScriptTypes('({'+method(src,'uiThemeChanged')+'}).uiThemeChanged'),ctx);
 for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){const t=appThemeFor(key);const ui={pageShown:true,shown:true,tv:()=>t};fn.call(ui);
  assert.deepEqual(calls.pop(),['#00000000',t.statusInk,'#00000000',t.statusInk,true,t.bg],name);assert.ok(themeContrast(t.statusInk,t.bg)>=4.5);assert.ok(themeContrast(t.statusInk,scrimOver(t.bg,t.scrim))>=4.5);
  ui.pageShown=false;ui.shown=false;fn.call(ui);assert.equal(calls.length,0,name);}}
});
test('actual EntryAbility stage binds main before asynchronous load, reconciles only after current theme publication, invalidates on destruction',async()=>{
 const src=read('entryability/EntryAbility.ets');const code=src.replace(/^import[^\n]*\n/gm,'').replace('export default class EntryAbility','class EntryAbility')+'\nglobalThis.Ability=EntryAbility;';
 const calls=[];let resolveInit;const init=new Promise(r=>resolveInit=r);const window={id:'main'};const shell={getMainWindowSync:()=>window,loadContent(path,callback){calls.push(['load',path]);callback({code:0})}};
 const ctx={UIAbility:class{context={}},WindowStyle:{bindMainWindow:w=>calls.push(['bind',w.id]),prepareFullWindowLayout:async w=>calls.push(['layout',w.id]),unbindMainWindow:()=>calls.push(['unbind']),reconcileForeground:()=>calls.push(['reconcile'])},AppAppearance:{init:()=>{calls.push(['init']);return init},windowReady:()=>true,refresh:()=>calls.push(['appearance']),dispose:()=>calls.push(['dispose'])},AppServices:{whenReady:async()=>{},prepare:()=>calls.push(['prepare']),setForeground:v=>calls.push(['foreground',v]),clearShelf:()=>calls.push(['clearShelf']),dispose:()=>calls.push(['disposeServices'])},hilog:{info(){},error(){}},AppStorage:{get:()=>false,setOrCreate:()=>calls.push(['active'])},Speech:{resumeAfterForeground:async()=>calls.push(['speech'])},HuaweiAccount:{suspend:()=>calls.push(['suspend'])},GeneratedServiceGate:{revoke:()=>calls.push(['gateRevoke'])}};
 vm.runInNewContext(stripTypeScriptTypes(code),ctx);const a=new ctx.Ability();a.onCreate({},{});assert.deepEqual(calls,[['foreground',false],['active']]);calls.length=0;a.onWindowStageCreate(shell);assert.deepEqual(calls,[['clearShelf'],['bind','main'],['prepare'],['init']]);resolveInit();await new Promise(setImmediate);assert.deepEqual(calls,[['clearShelf'],['bind','main'],['prepare'],['init'],['layout','main'],['load','pages/Index']]);
 calls.length=0;a.onForeground();assert.deepEqual(calls,[['foreground',true],['active'],['appearance'],['reconcile'],['speech']]);
 calls.length=0;a.onBackground();assert.deepEqual(calls,[['foreground',false],['suspend'],['active']]);
 calls.length=0;a.onWindowStageDestroy();assert.deepEqual(calls,[['clearShelf'],['unbind'],['dispose']]);
 let finish;ctx.AppAppearance.init=()=>new Promise(r=>finish=r);calls.length=0;a.onWindowStageCreate(shell);a.onWindowStageDestroy();finish();await Promise.resolve();await Promise.resolve();assert.deepEqual(calls,[['clearShelf'],['bind','main'],['prepare'],['clearShelf'],['unbind'],['dispose']],'destroyed stage must not load a late page');
 calls.length=0;a.onDestroy();assert.deepEqual(calls,[['gateRevoke'],['disposeServices'],['suspend']]);
});

test('actual ordinary-page inset update converts real native pixels, preserves unknown fallback and zero, never reads keyboard',()=>{
 let inset=-1;const ctx={WindowStyle:{cachedStatusBottomInset:()=>inset}};
 for(const name of names){const src=read('pages/'+name+'.ets');const fn=vm.runInNewContext(stripTypeScriptTypes('({'+method(src,'updateNavigationInset')+'}).updateNavigationInset'),ctx);const ui={navigationInset:-1,getUIContext:()=>({px2vp:px=>px/3})};
 inset=-1;fn.call(ui);assert.equal(ui.navigationInset,-1);inset=84;fn.call(ui);assert.equal(ui.navigationInset,28);inset=0;fn.call(ui);assert.equal(ui.navigationInset,0);assert.doesNotMatch(method(src,'updateNavigationInset'),/KEYBOARD|windowHeight/);}
});
