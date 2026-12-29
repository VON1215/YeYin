import {READER_PRIMARY_PANEL_SCRIM} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {APP_THEME_KEYS,appThemeFor,ensureThemeContrast,scrimOver,themeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
import {READER_IMAGE_WINDOW_BG,READER_IMAGE_INK,readerThemeColor} from '../entry/src/main/ets/model/ReaderTheme.ts';
const source=fs.readFileSync('entry/src/main/ets/pages/Reader.ets','utf8');
function method(name){const a=source.indexOf('  private '+name),n=source.indexOf('\n  private ',a+3),p=source.indexOf('\n  onPageShow(',a+3);assert.ok(a>=0,name);return source.slice(a,Math.min(n<0?source.length:n,p<0?source.length:p));}
test('reader paints real top safe area through transparent native bar, one mask and legible ink',()=>{
 const calls=[],ctx={READER_PRIMARY_PANEL_SCRIM,WindowStyle:{apply:(...args)=>calls.push(args)},scrimOver,ensureThemeContrast,READER_IMAGE_WINDOW_BG,READER_IMAGE_INK};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+['readerStatusAreaBackground()','pageTopColor()','pageTopInk(','applyWindowStyle()'].map(method).join('\n')+'};globalThis.R=Reader;'),ctx);
 for(const k of [...APP_THEME_KEYS,'custom:#b25c11','custom:#273940'])for(const image of [false,true]){
  const r=new ctx.R();Object.assign(r,{pageVisible:true,appActive:true,readerStatusLayoutReady:true,readerStatusInset:24,hideReadingStatusBar:true,controls:true,hasImageBackground:()=>image,bg:()=>readerThemeColor(k),readingTv:()=>appThemeFor(k)});
  const base=image?READER_IMAGE_WINDOW_BG:readerThemeColor(k);
  for(const [flag,mask] of [['controls',''],['drawer','#33000000'],['showListening','#33000000'],['showStyle','#33000000'],['showMore','#33000000']]){
   for(const p of ['drawer','showListening','showStyle','showMore'])r[p]=p===flag;
   r.applyWindowStyle();const expected=mask?scrimOver(base,mask):base;
   assert.equal(r.readerStatusAreaBackground(),expected);
   assert.equal(calls.at(-1)[0],'#00000000',k+flag);
   assert.ok(themeContrast(calls.at(-1)[1],expected)>=4.5,k+flag);
   assert.equal(calls.at(-1)[2],'#00000000');assert.equal(calls.at(-1)[5],base);assert.ok(themeContrast(calls.at(-1)[3],expected)>=4.5,k+flag);assert.equal(calls.at(-1)[4],true);
  }
  r.readerStatusInset=0;r.drawer=true;r.showMore=false;r.applyWindowStyle();assert.equal(calls.at(-1)[0],scrimOver(base,'#33000000'));
 }
});
test('immersive status paint never alters fixed reader safe-area geometry or native visibility policy',()=>{
 assert.match(source,/id\('readerWindowScrim'\)[\s\S]{0,300}?\.transition\(menuBackdropTransition\(\)\)/);
  assert.match(source,/\.ignoreLayoutSafeArea\(!WindowStyle.fullWindowLayout\(\) && this.readerStatusInset > 0/); assert.match(source,/id\('readerChromeSafeFrame'\)[^\n]+\.padding\(\{ top: this.readerStatusInset, bottom: this.readerChromeBottomInset\(\) \}\)/);
 assert.match(source,/height\(this.readerStableContentHeight\(\)\)/);
 const w=fs.readFileSync('entry/src/main/ets/service/WindowStyle.ets','utf8');assert.match(w,/if \(statusChanged\)/);assert.match(w,/enableStatusBarAnimation = false/);
});
import {WindowColorQueue} from '../entry/src/main/ets/model/WindowColorQueue.ts';
test('native transparent status paint remains single-write across drawer/listen/style switches and search restores',async()=>{
 const paints=[],visibles=[];const native={getWindowProperties:()=>({id:1}),getWindowAvoidArea:()=>({topRect:{height:24},bottomRect:{height:12}}),
  setWindowBackgroundColor(){},setWindowSystemBarProperties:async v=>paints.push(v),setSpecificSystemBarEnabled:async(...args)=>visibles.push(args)};
 const ctx={READER_PRIMARY_PANEL_SCRIM,window:{getLastWindow:async()=>native,AvoidAreaType:{TYPE_SYSTEM:0,TYPE_CUTOUT:1,TYPE_NAVIGATION_INDICATOR:2}},Library:{context:{}},
  WindowColorQueue,ScreenAwakeQueue:class{},scrimOver,ensureThemeContrast,READER_IMAGE_WINDOW_BG,READER_IMAGE_INK};
 const ws=fs.readFileSync('entry/src/main/ets/service/WindowStyle.ets','utf8');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(ws.replace(/^import .*;\r?$/gm,'').replace('export class WindowStyle','class WindowStyle')+
  '\nglobalThis.W=WindowStyle;class Reader{'+['readerStatusAreaBackground()','pageTopColor()','pageTopInk(','applyWindowStyle()'].map(method).join('\n')+'};globalThis.R=Reader;'),ctx);
 const r=new ctx.R();Object.assign(r,{pageVisible:true,appActive:true,readerStatusLayoutReady:true,readerStatusInset:24,hideReadingStatusBar:true,controls:true,hasImageBackground:()=>false,bg:()=> '#ffffff',readingTv:()=>appThemeFor('white')});
 for(const flag of ['controls','drawer','showListening','showStyle','showMore']){
  for(const p of ['drawer','showListening','showStyle','showMore'])r[p]=flag===p;
  r.applyWindowStyle();await ctx.W.settled();
 }
 assert.equal(paints.filter(v=>Object.hasOwn(v,'statusBarColor')).length,1);
 assert.equal(paints[0].statusBarColor,'#00000000');
 assert.deepEqual(visibles,[['status',true,false]]);
 r.showMore=false;r.showSearch=true;r.applyWindowStyle();await ctx.W.settled();assert.equal(paints.at(-1).statusBarColor,'#00000000');assert.equal(paints.length,1);
 r.showSearch=false;r.applyWindowStyle();await ctx.W.settled();assert.equal(paints.at(-1).statusBarColor,'#00000000');
 assert.deepEqual(visibles,[['status',true,false]]);
 r.readerStatusLayoutReady=false;r.applyWindowStyle();await ctx.W.settled();assert.equal(paints.at(-1).statusBarColor,'#ffffff');
});
