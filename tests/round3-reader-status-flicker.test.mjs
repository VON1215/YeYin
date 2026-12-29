import {READER_PRIMARY_PANEL_SCRIM} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {scrimOver,ensureThemeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
import {WindowColorQueue} from '../entry/src/main/ets/model/WindowColorQueue.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const r=read('pages/Reader.ets'),w=read('service/WindowStyle.ets');
function method(name){const a=r.indexOf('  private '+name),b=r.indexOf('\n  private ',a+3),p=r.indexOf('\n  onPageShow(',a+3);assert.ok(a>=0,name);return r.slice(a,Math.min(b<0?r.length:b,p<a?r.length:p));}
test('direct primary switches keep native status continuously visible with an transparent native palette and readable mask',()=>{
 const paints=[];const ctx={READER_PRIMARY_PANEL_SCRIM,WindowStyle:{apply:(...args)=>paints.push(args)},scrimOver,ensureThemeContrast};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+method('readerStatusAreaBackground()')+method('applyWindowStyle()')+'};globalThis.Reader=Reader;'),ctx);
 const reader=new ctx.Reader();Object.assign(reader,{pageVisible:true,appActive:true,hideReadingStatusBar:true,readerStatusLayoutReady:true,readerStatusInset:24,controls:false,pageTopColor:()=> '#ffffff',pageTopInk:color=>ensureThemeContrast('#303030',color,4.5)});
 for(const [panel,mask] of [['drawer','#33000000'],['showStyle','#33000000'],['showListening','#33000000'],['showMore','#33000000'],['drawer','#33000000']]){
  for(const p of ['drawer','showStyle','showListening','showMore']) reader[p]=p===panel;
  reader.applyWindowStyle();
  assert.deepEqual(paints.at(-1).slice(0,2),['#00000000',ensureThemeContrast('#303030',scrimOver('#ffffff',mask),4.5)]);
  assert.equal(paints.at(-1)[2],'#00000000');assert.equal(paints.at(-1)[4],true);
 }
 assert.match(r,/id\('readerWindowScrim'\)[\s\S]{0,300}?\.transition\(menuBackdropTransition\(\)\)/);
});
test('desktop background and foreground preserve hidden reading status without an artificial show pulse',()=>{
 const calls=[];const ctx={Library:{async bindAccountReadingSession(){}},READER_PRIMARY_PANEL_SCRIM,WindowStyle:{apply:(...args)=>calls.push(args)},scrimOver};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+method('readerStatusAreaBackground()')+method('applyWindowStyle()')+method('cancelProgressSeek()')+method('onAppActivityChanged()')+'};globalThis.Reader=Reader;'),ctx);
 const reader=new ctx.Reader();Object.assign(reader,{pageVisible:true,appActive:true,hideReadingStatusBar:true,readerStatusLayoutReady:true,readerStatusInset:24,controls:false,pageTopColor:()=> '#ffffff',pageTopInk:()=> '#303030',syncReadingClock(){}});
 reader.applyWindowStyle();assert.equal(calls.at(-1)[4],false);
 reader.appActive=false;reader.onAppActivityChanged();reader.applyWindowStyle();assert.equal(calls.length,1);
 reader.appActive=true;reader.onAppActivityChanged();assert.equal(calls.at(-1)[4],false);
 reader.controls=true;reader.onAppActivityChanged();assert.equal(calls.at(-1)[4],true);
 const hide=r.slice(r.indexOf('  onPageHide()'),r.indexOf('  aboutToDisappear()'));
 assert.doesNotMatch(hide,/restoreStatusBar\(/);
});
test('native palette writes omit unchanged status/navigation fields and keep visibility writes deduped',async()=>{
 const paints=[],backgrounds=[],visible=[];const native={getWindowProperties:()=>({id:1}),getWindowAvoidArea:()=>({topRect:{height:24},bottomRect:{height:12}}),setWindowBackgroundColor:v=>backgrounds.push(v),setWindowSystemBarProperties:async v=>paints.push(v),setSpecificSystemBarEnabled:async(...v)=>visible.push(v)};
 const ctx={READER_PRIMARY_PANEL_SCRIM,window:{getLastWindow:async()=>native,AvoidAreaType:{TYPE_SYSTEM:0,TYPE_CUTOUT:1,TYPE_NAVIGATION_INDICATOR:2}},Library:{context:{}},WindowColorQueue,ScreenAwakeQueue:class{}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(w.replace(/^import .*;\r?$/gm,'').replace('export class WindowStyle','class WindowStyle')+'\nglobalThis.WindowStyle=WindowStyle;'),ctx);
 const s=ctx.WindowStyle;
 await s.apply('#ffffff','#303030','#ffffff','#303030',true);
 await s.apply('#ffffff','#303030','#999999','#111111',true);
 await s.apply('#ffffff','#303030','#cccccc','#111111',true);
 await s.apply('#ffffff','#303030','#ffffff','#303030',true);
 assert.equal(paints.length,4);
 for(const p of paints.slice(1)){assert.equal(Object.hasOwn(p,'statusBarColor'),false);assert.equal(Object.hasOwn(p,'statusBarContentColor'),false);}
 assert.deepEqual(visible,[['status',true,false]]);
 await s.apply('#222222','#eeeeee','#ffffff','#303030',true);
 assert.equal(Object.hasOwn(paints.at(-1),'navigationBarColor'),false);assert.equal(backgrounds.length,4);
 await s.apply('#222222','#eeeeee','#ffffff','#303030',false);assert.equal(paints.length,5);assert.deepEqual(visible.at(-1),['status',false,false]);
});

test('measured Reader primary switches never repaint whole-window backing behind transparent status, while both bars stay transparent',async()=>{
 const paints=[],backgrounds=[],visible=[];
 const native={getWindowProperties:()=>({id:1}),getWindowAvoidArea:()=>({topRect:{height:24},bottomRect:{height:12}}),setWindowBackgroundColor:v=>backgrounds.push(v),setWindowSystemBarProperties:async v=>paints.push(v),setSpecificSystemBarEnabled:async(...v)=>visible.push(v)};
 const ctx={READER_PRIMARY_PANEL_SCRIM,window:{getLastWindow:async()=>native,AvoidAreaType:{TYPE_SYSTEM:0,TYPE_CUTOUT:1,TYPE_NAVIGATION_INDICATOR:2}},Library:{context:{}},WindowColorQueue,ScreenAwakeQueue:class{},scrimOver,ensureThemeContrast};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(w.replace(/^import .*;\r?$/gm,'').replace('export class WindowStyle','class WindowStyle')+';globalThis.W=WindowStyle;class Reader{'+method('readerStatusAreaBackground()')+method('applyWindowStyle()')+'};globalThis.Reader=Reader;'),ctx);
 const reader=new ctx.Reader();let base='#ffffff';Object.assign(reader,{pageVisible:true,appActive:true,hideReadingStatusBar:true,readerStatusLayoutReady:true,readerStatusInset:24,controls:true,pageTopColor:()=>base,pageTopInk:color=>ensureThemeContrast('#303030',color,4.5)});
 reader.applyWindowStyle();await ctx.W.settled();
 for(const [panel,mask] of [['drawer','#33000000'],['showStyle','#33000000'],['showListening','#33000000'],['showMore','#33000000'],['drawer','#33000000']]){
  for(const p of ['drawer','showStyle','showListening','showMore']) reader[p]=p===panel;
  reader.controls=false;reader.applyWindowStyle();await ctx.W.settled();
  assert.equal(paints.at(-1).navigationBarColor,'#00000000');
 }
 assert.equal(paints.length,1,'primary panel transitions never repaint native bars');assert.deepEqual(backgrounds,['#ffffff']);assert.equal(paints.filter(p=>Object.hasOwn(p,'statusBarColor')).length,1);assert.deepEqual(visible,[['status',true,false]]);
 // Actual paper change must update fixed backing, search still owns native
 // sheet paint, while the unmeasured fallback keeps the paper backing.
 base='#f4f2ec';reader.applyWindowStyle();await ctx.W.settled();assert.equal(backgrounds.at(-1),base);
 reader.drawer=false;reader.showSearch=true;reader.applyWindowStyle();await ctx.W.settled();assert.equal(backgrounds.at(-1),base);
 reader.showSearch=false;reader.readerStatusInset=0;reader.readerStatusLayoutReady=false;reader.drawer=true;reader.applyWindowStyle();await ctx.W.settled();assert.equal(backgrounds.at(-1),base);
 const fallback=paints.at(-1),fallbackTop=scrimOver(base,'#33000000');assert.equal(fallback.statusBarColor,fallbackTop);
 // Search may require a different readable ink from the primary-panel mask.
 // WindowStyle writes the transparent navigation color alongside changed ink,
 // but must never paint an opaque navigation band.
 assert.ok(paints.every(p=>p.navigationBarColor===undefined||p.navigationBarColor==='#00000000'));
 if(Object.hasOwn(fallback,'navigationBarContentColor'))assert.equal(fallback.navigationBarContentColor,ensureThemeContrast('#303030',fallbackTop,4.5));
});
test('actual primary switch and close handlers keep one shaded top/ink/body/nav palette throughout primary switches, including custom contrast',()=>{
 const paints=[];const ctx={READER_PRIMARY_PANEL_SCRIM,WindowStyle:{apply:(...args)=>paints.push(args)},scrimOver,ensureThemeContrast,DIRECTORY_MENU_MS:120,Curve:{FastOutSlowIn:0}};vm.createContext(ctx);
 const methods=['readerStatusAreaBackground()','readerSafeAreaBackground()','applyWindowStyle()','readerPrimaryPanel()','readerPrimaryPanelActive()','clearReaderPrimaryFlags()','switchReaderPrimaryPanel(','closeReaderPrimaryPanel('];
 vm.runInContext(stripTypeScriptTypes('class Reader{'+methods.map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 for(const base of ['#f4f2ec','#777777','#182434','#b25c11']){
  const reader=new ctx.Reader();let controls=true;
  const ink=color=>ensureThemeContrast('#34392e',color,4.5);Object.assign(reader,{pageVisible:true,appActive:true,hideReadingStatusBar:true,readerStatusLayoutReady:true,readerStatusInset:24,drawer:false,showStyle:false,showListening:false,showMore:false,showSearch:false,showNote:false,showReplace:false,pageTopColor:()=>base,pageTopInk:ink,bg:()=>base,moreHandoff:{hasPending:()=>false},detailsReady:[false],refreshToc(){},ensureReaderDetails(){},save(){},async loadListeningRecord(){},getUIContext:()=>({animateTo(_,change){change()}})});
  Object.defineProperty(reader,'controls',{get:()=>controls,set:v=>{controls=v;reader.applyWindowStyle()}});
  for(const [target,mask] of [['directory','#33000000'],['style','#33000000'],['listening','#33000000'],['more','#33000000'],['directory','#33000000']]){
   reader.switchReaderPrimaryPanel(target);
   assert.equal(reader.readerPrimaryPanel(),target);assert.equal(reader.readerStatusAreaBackground(),scrimOver(base,mask));
   assert.equal(reader.readerSafeAreaBackground(),scrimOver(base,mask));assert.deepEqual(paints.at(-1).slice(0,2),['#00000000',ink(scrimOver(base,mask))]);assert.equal(paints.at(-1)[2],'#00000000');assert.equal(paints.at(-1)[4],true);
  }
  reader.closeReaderPrimaryPanel();assert.equal(reader.readerPrimaryPanel(),'none');assert.equal(reader.readerStatusAreaBackground(),base);assert.equal(paints.at(-1)[4],true);
  reader.controls=false;assert.equal(paints.at(-1)[4],false);
  // Native search still owns its separately dimmed status backdrop.
  reader.showSearch=true;reader.applyWindowStyle();assert.equal(paints.at(-1)[0],'#00000000');
 }
});