import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const s=fs.readFileSync('entry/src/main/ets/pages/VoiceManager.ets','utf8');
const code=(name)=>{const a=s.indexOf('private '+name+'(');assert.ok(a>=0,name);const start=s.indexOf('{',a);let end=start+1,depth=1;while(depth){if(s[end]==='{')depth++;if(s[end]==='}')depth--;end++;}return s.slice(a+8,end);};
test('native sheet bottom continuity follows actual type and measured inset, not fixed phone pixels; keyboard and center sheets do not paint a band',()=>{
 const SheetType={BOTTOM:0,CENTER:1,POPUP:2,SIDE:3,CONTENT_COVER:4};const ctx={SheetType};
 vm.runInNewContext(stripTypeScriptTypes('class V{'+code('sheetBottomBandHeight')+'};globalThis.V=V;'),ctx);const v=new ctx.V();
 Object.assign(v,{editVisible:true,removalVisible:false,editorSheetMounted:false,removalSheetMounted:false,editorSheetType:undefined,removalSheetType:undefined,sheetViewportWidth:400,sheetKeyboardInset:0,bottomInset:()=>25});
 assert.equal(v.sheetBottomBandHeight(),25);
 v.editorSheetType=SheetType.CENTER;assert.equal(v.sheetBottomBandHeight(),0);
 v.editorSheetType=SheetType.POPUP;assert.equal(v.sheetBottomBandHeight(),0);
 v.editorSheetType=SheetType.BOTTOM;v.sheetViewportWidth=900;assert.equal(v.sheetBottomBandHeight(),25);
 v.sheetKeyboardInset=300;assert.equal(v.sheetBottomBandHeight(),0);
 v.sheetKeyboardInset=0;v.editVisible=false;v.editorSheetMounted=true;assert.equal(v.sheetBottomBandHeight(),25);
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
  v.sheetStyle(false);v.sheetStyle(true);assert.deepEqual(calls.at(-1),calls.at(-2));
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
