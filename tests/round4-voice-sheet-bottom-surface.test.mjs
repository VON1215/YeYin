import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const s=fs.readFileSync('entry/src/main/ets/pages/VoiceManager.ets','utf8');
const code=(name)=>{const a=s.indexOf('private '+name+'(');assert.ok(a>=0,name);const start=s.indexOf('{',a);let end=start+1,depth=1;while(depth){if(s[end]==='{')depth++;if(s[end]==='}')depth--;end++;}return s.slice(a+8,end);};
test('native sheet bottom continuity follows actual type and measured inset, not fixed phone pixels; keyboard and center sheets do not paint a band',()=>{
 const SheetType={BOTTOM:0,CENTER:1,POPUP:2,SIDE:3,CONTENT_COVER:4};const ctx={SheetType};
 vm.runInNewContext(stripTypeScriptTypes('class V{'+code('sheetPaintRequested')+code('sheetBottomBandHeight')+'};globalThis.V=V;'),ctx);const v=new ctx.V();
 Object.assign(v,{editVisible:true,removalVisible:false,editorSheetMounted:false,removalSheetMounted:false,editorSheetType:undefined,removalSheetType:undefined,sheetViewportWidth:400,sheetKeyboardInset:0,bottomInset:()=>25});
 assert.equal(v.sheetBottomBandHeight(),25);
 v.editorSheetType=SheetType.CENTER;assert.equal(v.sheetBottomBandHeight(),0);
 v.editorSheetType=SheetType.POPUP;assert.equal(v.sheetBottomBandHeight(),0);
 v.editorSheetType=SheetType.BOTTOM;v.sheetViewportWidth=900;assert.equal(v.sheetBottomBandHeight(),25);
 v.sheetKeyboardInset=300;assert.equal(v.sheetBottomBandHeight(),0);
 v.sheetKeyboardInset=0;v.editorSheetClosing=true;assert.equal(v.sheetBottomBandHeight(),0);assert.equal(v.sheetPaintRequested(),false);v.editVisible=false;v.editorSheetMounted=true;assert.equal(v.sheetBottomBandHeight(),0);v.editorSheetClosing=false;
 v.editorSheetMounted=false;assert.equal(v.sheetBottomBandHeight(),0);
 v.removalVisible=true;v.removalSheetType=SheetType.BOTTOM;assert.equal(v.sheetBottomBandHeight(),25);
 v.bottomInset=()=>0;assert.equal(v.sheetBottomBandHeight(),0);
});
test('native fit-content editor remains unchanged and visual band is not a control nor a list spacer',()=>{
 assert.match(s,/id\('voiceSheetBottomSurface'\)\.width\('100%'\)\.height\(this.sheetBottomBandHeight\(\)\)[\s\S]*?backgroundColor\(this.tv\(\).surface\)[\s\S]*?hitTestBehavior\(HitTestMode.None\)\.accessibilityLevel\('no'\)/);
 assert.match(s,/id\('voiceCardsList'\)[^\n]*\s*\.contentEndOffset\(24 \+ this.bottomInset\(\)\)/);
 assert.match(s,/height: SheetSize.FIT_CONTENT, showClose: false, keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE/);
 assert.match(s,/onTypeDidChange: \(type: SheetType\)/);
 assert.match(s,/Slider\(\{ value: this.editSpeed/);
});

test('light and dark sheet surface use shared theme, transparent navigation keeps readable glyphs and status top unchanged',async()=>{
 const {appThemeFor,APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,themeContrast}=await import('../entry/src/main/ets/model/AppTheme.ts');
 const calls=[];const ctx={WindowStyle:{apply:(...args)=>calls.push(args)}};
 vm.runInNewContext(stripTypeScriptTypes('class V{'+code('sheetStyle')+'};globalThis.V=V;'),ctx);
 for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){
  const t=appThemeFor(key),v=new ctx.V();Object.assign(v,{pageShown:true,tv:()=>t});
  v.sheetStyle(false);v.sheetStyle(true);assert.deepEqual(calls.at(-1).slice(0,6),calls.at(-2).slice(0,6));assert.equal(calls.at(-2)[6],true);assert.equal(calls.at(-1)[6],false);
  assert.equal(calls.at(-1)[0],'#00000000');assert.equal(calls.at(-1)[2],'#00000000');
  assert.ok(themeContrast(t.statusInk,t.surface)>=4.5);
 }
 assert.match(s,/voiceSheetBottomSurface[\s\S]*?\.background\(this.tv\(\).surface, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge.BOTTOM\] \}\)/);
});
test('actual observer refreshes safe-area band after a mode or height change and ignores stale callbacks after page hide',async()=>{
 let dimensions,insets,stopped=0;const ctx={WindowStyle:{cachedWindowWidthPx:()=>800,async observeReaderViewport(a,b){dimensions=a;insets=b;return()=>stopped++}}};
 vm.runInNewContext(stripTypeScriptTypes('class V{'+code('stopSheetViewport')+code('startSheetViewport')+'};globalThis.V=V;'),ctx);
 const v=new ctx.V();Object.assign(v,{sheetViewportToken:0,pageShown:true,getUIContext:()=>({px2vp:x=>x/2})});
 v.startSheetViewport();await Promise.resolve();dimensions(800,1400,0);insets(60,50);assert.equal(v.sheetViewportWidth,400);assert.equal(v.navigationInset,25);
 dimensions(1800,900,0);insets(60,0);assert.equal(v.sheetViewportWidth,900);assert.equal(v.navigationInset,0);
 dimensions(1800,900,600);assert.equal(v.sheetKeyboardInset,300);
 v.stopSheetViewport();assert.equal(stopped,1);insets(60,100);assert.equal(v.navigationInset,0);
});

test('the viewport itself reaches the physical bottom and reserves only scrolling tail; scrim and sheet band close together before native completion',()=>{
 assert.match(s,/\.id\('voiceManagerViewport'\)\.width\('100%'\)\.height\(this.navigationInset >= 0 \? LayoutPolicy.matchParent : '100%'\)[\s\S]*?\.ignoreLayoutSafeArea\(this.navigationInset >= 0 \? \[LayoutSafeAreaType.SYSTEM\] : \[\], this.navigationInset >= 0 \? \[LayoutSafeAreaEdge.BOTTOM\] : \[\]\)/);
 assert.match(s,/if \(this.sheetPaintRequested\(\)\) \{[\s\S]*?voiceManagerScrim/);
 assert.match(s,/onWillDisappear: \(\): void => this.editorSheetClosingNow\(\)/);
 assert.match(s,/onWillDisappear: \(\): void => this.removalSheetClosingNow\(\)/);
 assert.match(s,/if \(!this.editSaving\) \{ this.editVisible = false; action.dismiss\(\); \}/);
 assert.match(s,/if \(!this.removalBusy\) \{ this.removalVisible = false; action.dismiss\(\); \}/);
 const events=[],queue=[];const ctx={setTimeout:f=>queue.push(f),WindowStyle:{apply:(...a)=>events.push(a)}};vm.runInNewContext(stripTypeScriptTypes('class V{'+['sheetPaintRequested','editorSheetClosingNow','editorSheetDisappeared','removalSheetClosingNow','removalSheetDisappeared','sheetStyle'].map(code).join('\n')+'};globalThis.V=V;'),ctx);
 const v=new ctx.V();Object.assign(v,{pageShown:true,editVisible:true,editorSheetMounted:true,editorSheetClosing:false,editorSheetEpoch:0,removalSheetEpoch:0,removalVisible:false,removalSheetMounted:false,removalSheetClosing:false,tv:()=>({bg:'paper',statusInk:'ink'})});
 assert.equal(v.sheetPaintRequested(),true);v.editorSheetClosingNow();assert.equal(v.sheetPaintRequested(),true);queue.shift()();assert.equal(v.sheetPaintRequested(),false);assert.equal(events.at(-1)[6],true);
 v.editVisible=false;v.editorSheetDisappeared();assert.equal(v.editorSheetMounted,false);
 v.removalVisible=true;v.removalSheetMounted=true;v.removalSheetClosingNow();assert.equal(v.sheetPaintRequested(),true);queue.shift()();assert.equal(v.sheetPaintRequested(),false);
 v.removalVisible=false;v.removalSheetDisappeared();assert.equal(v.removalSheetMounted,false);
 v.pageShown=false;let count=events.length;v.editorSheetClosingNow();if(queue.length)queue.shift()();assert.equal(events.length,count);
});
test('voice management inherits the shared gray canvas and white islands without a second palette swap',async()=>{
 const {appThemeFor,APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,themeContrast}=await import('../entry/src/main/ets/model/AppTheme.ts');const calls=[];
 const ctx={appThemeFor,WindowStyle:{apply:(...a)=>calls.push(a)}};vm.runInNewContext(stripTypeScriptTypes('class V{'+code('tv')+code('sheetStyle')+'};globalThis.V=V;'),ctx);
 const v=Object.assign(new ctx.V(),{pageShown:true,themeKey:APP_UI_THEME_KEY});const base=appThemeFor(APP_UI_THEME_KEY),light=v.tv();assert.deepEqual(JSON.parse(JSON.stringify(light)),base);assert.equal(appThemeFor(APP_UI_THEME_KEY).bg,base.bg);
 assert.ok(themeContrast(light.text,light.surface)>=4.5&&themeContrast(light.statusInk,light.bg)>=4.5);v.sheetStyle(false);assert.equal(calls.at(-1)[5],light.bg);
 v.themeKey=APP_UI_DARK_THEME_KEY;const dark=v.tv();assert.deepEqual(JSON.parse(JSON.stringify(dark)),appThemeFor(APP_UI_DARK_THEME_KEY));v.sheetStyle(false);assert.equal(calls.at(-1)[5],dark.bg);
});