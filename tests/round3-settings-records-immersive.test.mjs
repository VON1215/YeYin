import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,appThemeFor,scrimOver,themeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/pages/'+p+'.ets',import.meta.url),'utf8');
const pages=['Settings','ReplacementRules','ReadingRecords'];
const edges="ignoresLayoutSafeAreaEdges: [LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM]";
test('three pages extend actual layout at bottom only, compensate measured inset and preserve top paint and stable palette',()=>{
 for(const page of pages){
  const src=read(page);assert.ok(src.includes('.background('+(page==='Settings'?'this.pageBacking()':'this.tv().bg')+', { '+edges+' })'),page);
  assert.match(src,page==='Settings'?/WindowStyle\.apply\('#00000000', t\.statusInk, '#00000000', t\.statusInk, true, this\.pageBacking\(\)\)/:/WindowStyle\.apply\('#00000000', t\.statusInk, '#00000000', t\.statusInk, true, t\.bg\)/,page);
  assert.match(src,/height\(WindowStyle.fullWindowLayout\(\) \? '100%' : \(this.navigationInset >= 0 \? LayoutPolicy.matchParent : '100%'\)\)/,page);
  assert.match(src,/ignoreLayoutSafeArea\(!WindowStyle.fullWindowLayout\(\) && this.navigationInset >= 0 \? \[LayoutSafeAreaType.SYSTEM\] : \[\], !WindowStyle.fullWindowLayout\(\) && this.navigationInset >= 0 \? \[LayoutSafeAreaEdge.BOTTOM\] : \[\]\)/,page);
  if(page==='ReadingRecords'){
    assert.match(src,/id\('readingRecordsList'\)[^\n]*\.contentEndOffset\(Math.max\(0, this.navigationInset\)\)/);
    assert.doesNotMatch(src,/id\('readingRecordsPage'\)[^\n]*bottom:/);
    assert.doesNotMatch(src,/Text\('阅读时长仅统计本机阅读页处于前台的时间'\)/);
  }else{assert.match(src,/bottom: Math.max\(0, this.navigationInset\)/,page);}
  assert.match(src,/WindowStyle.cachedStatusBottomInset\(\)[\s\S]*?this.getUIContext\(\).px2vp\(inset\)/,page);
  assert.doesNotMatch(src,/setWindowLayoutFullScreen\(/,page);
 }
 const settings=read('Settings');assert.ok(settings.includes('.background(this.tv().surface, { '+edges+' })'));
});
test('replacement editor uses one app-painted scrim covering content and status, docked sheet bottom retains base navigation',()=>{
 const src=read('ReplacementRules');
 assert.match(src,/if \(this.showEditor\)\s*\{[\s\S]*?id\('globalRulesScrim'\)[\s\S]*?\.background\(this.tv\(\).scrim, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge.TOP\] \}\)/);
 const binding=src.slice(src.indexOf('.bindSheet($$this.showEditor'));
 assert.match(binding,/height: '52%'[^\n]*keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE[^\n]*maskColor: Color.Transparent/);
 assert.doesNotMatch(binding,/WindowStyle\.apply|applyEditorWindowStyle/);
 assert.match(binding,/mode: SheetMode.EMBEDDED[^\n]*if \(!this.busy\) \{ action.dismiss\(\)/);
});
test('records intentionally transparent embedded sheet preserves its keyboard/closing contract without extra native write',()=>{
 const src=read('ReadingRecords'),binding=src.slice(src.indexOf('.bindSheet($$this.showAnnotationSheet'));
 assert.match(binding,/height: '80%'[^\n]*keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE/);
 assert.match(binding,/maskColor: Color.Transparent, backgroundColor: Color.Transparent, mode: SheetMode.EMBEDDED/);
 assert.match(binding,/if \(this.requestCloseDetails\(\)\) \{ action.dismiss\(\)/);
 assert.doesNotMatch(binding,/WindowStyle\.apply|annotationWindowStyle/);
});
test('actual white and dark app status ink remains readable against base, login surface and single scrim without switching color per dialog',()=>{
 for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){
  const t=appThemeFor(key);for(const background of [t.bg,t.surface,scrimOver(t.bg,t.scrim)])assert.ok(themeContrast(t.statusInk,background)>=4.5,key);
 }
});

test('actual Settings/Rules theme methods and Rules sheet changes request the exact stable transparent native palette; hidden page cannot repaint',()=>{
 function method(src,name,next){
   const a=src.indexOf('  private '+name),b=src.indexOf(next,a+1);assert.ok(a>=0&&b>a);
   return src.slice(a,b);
 }
 for(const page of ['Settings','ReplacementRules']){
   const src=read(page),writes=[],ctx={WindowStyle:{apply:(...args)=>writes.push(args)}};
   const code=page==='Settings'?method(src,'pageBacking()','  private activeChanged()'):method(src,'applyPageWindowStyle()','  private async load()');
   vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class P{'+code+'};globalThis.P=P;'),ctx);
   const p=new ctx.P(),act=page==='Settings'?'onAppearanceThemeChanged':'applyPageWindowStyle';
   for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){
     const t=appThemeFor(key);Object.assign(p,{tv:()=>t,pageShown:true,pageActive:true,disposed:false,showEditor:false});
     p[act]();const base=writes.at(-1);
     p.showEditor=true;p[act]();assert.deepEqual(writes.at(-1),base);
     p.showEditor=false;p[act]();assert.deepEqual(writes.at(-1),base);
     if(page==='Settings'){p.loginVisible=true;p[act]();assert.deepEqual(writes.at(-1),['#00000000',t.statusInk,'#00000000',t.statusInk,true,t.surface]);p.loginVisible=false;p[act]();assert.deepEqual(writes.at(-1),base);}
     assert.deepEqual(base,['#00000000',t.statusInk,'#00000000',t.statusInk,true,t.bg]);
     p.pageShown=false;p.pageActive=false;const count=writes.length;p[act]();assert.equal(writes.length,count);
   }
 }
});