import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {appThemeFor,APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY,themeContrast,scrimOver,ensureThemeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
const read=name=>readFileSync(new URL('../entry/src/main/ets/pages/'+name+'.ets',import.meta.url),'utf8');
function method(page,name,calls){
 const src=read(page);const start=src.indexOf('private '+name+'(');const begin=src.indexOf('{',start);let depth=1;let end=begin+1;
 while(depth && end<src.length){if(src[end]==='{')depth++;if(src[end]==='}')depth--;end++;}
 assert.equal(depth,0);
 const code=src.slice(start+8,end);
 return vm.runInNewContext(stripTypeScriptTypes('({'+code+'}).'+name),{WindowStyle:{apply:(...args)=>calls.push(args)},scrimOver,ensureThemeContrast});
}
for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY])test('audio embedded sheet keeps top/backing fixed and nav tied to actual surface: '+key,()=>{
 const t=appThemeFor(key),calls=[];
 const player=method('Player','applyAppearanceWindow',calls),legacy=method('Listening','sheetStyle',calls),voice=method('VoiceManager','sheetStyle',calls);
 const page={appAppearanceVisible:true,pageShown:true,tv:()=>t,voiceSheet:false,colorSheet:false,consentFromSheet:false,finishRemoteSpeech(){this.consentFromSheet=false;this.cancelled=true;}};
 for(const open of [false,true,false]){page.showListening=open;player.call(page);page.voiceSheet=open;legacy.call(page);page.voiceSheet=false;page.colorSheet=open;legacy.call(page);page.colorSheet=false;voice.call(page,open);}
 assert.equal(calls.length,12);
 for(let i=0;i<calls.length;i++){
  const surface=i===7?t.surface:t.bg;const nav='#00000000';const ink=t.statusInk;
  assert.deepEqual(calls[i].slice(0,6),['#00000000',t.statusInk,nav,ink,true,t.bg]);
  if(i%4===3){assert.equal(calls[i].length,7);assert.equal(calls[i][6],i!==7);}else{assert.equal(calls[i].length,6);}
  assert.ok(themeContrast(t.statusInk,t.bg)>=4.5 && themeContrast(t.statusInk,scrimOver(t.bg,t.scrim))>=4.5 && themeContrast(ink,surface)>=4.5);
 }
 calls.length=0;page.appAppearanceVisible=false;page.pageShown=false;page.consentFromSheet=true;
 player.call(page);legacy.call(page);voice.call(page,true);assert.equal(calls.length,0);method('Listening','speechSheetChanged',calls).call(page);assert.equal(page.cancelled,true);
});
test('embedded modal keeps native layout/keyboard/mask with verified palette restoration after VoiceManager closes',()=>{
 const player=read('Player'),legacy=read('Listening'),voice=read('VoiceManager');
 assert.match(player,/mode: SheetMode.EMBEDDED, onDisappear: \(\): void => this\.finishListeningDismiss\(\)/);
 assert.doesNotMatch(legacy,/onAppear: \(\): void => this\.sheetStyle\(\)|onDisappear: \(\): void => this\.sheetStyle\(\)/);
 assert.doesNotMatch(voice,/@Watch\('sheetStyle'\) editVisible/);
 assert.match(voice,/onWillAppear: \(\): void => this\.editorSheetAppearing\(\), onWillDisappear: \(\): void => this\.editorSheetClosingNow\(\), onDisappear: \(\): void => this\.editorSheetDisappeared\(\)/);
 assert.match(voice,/private editorSheetAppearing\(\):void \{[\s\S]*?this\.sheetStyle\(true\)/);assert.match(voice,/private editorSheetDisappeared\(\):void \{[\s\S]*?this\.sheetStyle\(false\)/);assert.match(voice,/private editorSheetClosingNow\(\): void \{[\s\S]*?setTimeout\([\s\S]*?this\.editorSheetClosing=true;this\.sheetStyle\(false\)/);
 for(const src of [player,legacy,voice]){assert.match(src,/mode: SheetMode.EMBEDDED/);assert.match(src,/maskColor: Color\.Transparent/);assert.doesNotMatch(src,/maskColor: this\.tv\(\)\.scrim/);assert.match(src,/\.background\(this\.tv\(\)\.bg, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge\.TOP(?:, LayoutSafeAreaEdge\.BOTTOM)?\] \}\)/);if(src===voice){assert.match(src,/\.background\(this\.tv\(\)\.scrim, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge\.TOP, LayoutSafeAreaEdge\.BOTTOM\] \}\)/);}else{assert.match(src,/\.background\(this\.tv\(\)\.scrim, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge\.TOP\] \}\)/);}assert.match(src,/\.hitTestBehavior\(HitTestMode\.None\)\.accessibilityLevel\('no'\)/);}
 for(const src of [player,voice])assert.match(src,/keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_RESIZE/);
});
test('Player listening scrim ends above measured native dock band, sheet remains same theme and avoids gestures',()=>{
 const player=read('Player'),calls=[];
 const height=method('Player','listeningScrimHeight',calls);
 assert.equal(height.call({playerViewportHeight:800,bottomInset:()=>24}),776);
 assert.equal(height.call({playerViewportHeight:800,bottomInset:()=>0}),800);
 assert.equal(height.call({playerViewportHeight:0,bottomInset:()=>24}),'100%');
 assert.match(player,/id\('playerListeningScrim'\).width\('100%'\).height\(this.listeningScrimHeight\(\)\).position\(\{x:0,y:0\}\)/);
 assert.match(player,/onAreaChange\(\(_:Area,area:Area\):void=>\{const height=Number\(area.height\)/);
 assert.match(player,/backgroundColor: this\.listeningSheetSurface\(\), mode: SheetMode.EMBEDDED/);
 const sheetSurface=method('Player','listeningSheetSurface',calls);
 for(const key of [APP_UI_THEME_KEY,APP_UI_DARK_THEME_KEY]){
  const t=appThemeFor(key);
  assert.equal(sheetSurface.call({tv:()=>t}),key===APP_UI_DARK_THEME_KEY?t.bg:t.surface);
 }
});

test('Player native color sheet preserves its closing height and resets only after native disappearance',()=>{
 const calls=[],page={book:{id:'fixture'},showListening:true,listeningColorOpen:true,allowRoutePop:false,listeningBackHandler:()=>false,notice:'x'};
 const close=method('Player','consumeBack',calls),finish=method('Player','finishListeningDismiss',calls),open=method('Player','openVoiceRoles',calls);
 assert(close.call(page));assert.equal(page.showListening,false);assert.equal(page.listeningColorOpen,true);
 finish.call(page);assert.equal(page.listeningColorOpen,false);
 page.listeningColorOpen=true;open.call(page);assert.equal(page.showListening,true);assert.equal(page.listeningColorOpen,false);
 // An old native disappearance must not reset the height of a newly opened color editor.
 page.listeningColorOpen=true;finish.call(page);assert.equal(page.listeningColorOpen,true);
 const source=read('Player');assert.doesNotMatch(source,/onWillDisappear:[^\n]*listeningColorOpen/);
 assert.match(source,/onColorPanel: \(open: boolean\): void => \{ if \(this.showListening\) \{ this.listeningColorOpen = open; \} \}/);
});
