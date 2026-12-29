import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {ReaderMoreHandoff} from '../entry/src/main/ets/service/SettingsMotion.ts';
import * as panel from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
test('R3 primary footer geometry preserves touch sizes and shares progress/panel bottom anchor',()=>{
 assert.equal(panel.READER_FOOTER_ACTION_HEIGHT,52);
 assert.equal(panel.READER_FOOTER_CARD_GAP,4);
 assert.equal(panel.READER_FOOTER_CARD_PAD,1);
 assert.equal(panel.READER_FOOTER_BOTTOM_INSET,4);
 assert.equal(panel.readerFooterCardHeight(44),46);
 assert.equal(panel.readerFooterCardHeight(52),54);
 assert.equal(panel.readerFooterPanelBottom(),62);
 assert.equal(panel.readerFooterCardHeight(44)+panel.READER_FOOTER_CARD_GAP+panel.readerFooterCardHeight(52),104);
 assert.match(reader,/id\('readerProgressControls'\)/);
 assert.match(reader,/id\('readerBottomControls'\)/);
 assert.match(reader,/id\('readerPrimaryPanelSlot'\)/);
 assert.match(reader,/READER_FOOTER_CARD_GAP/);
 assert.match(reader,/READER_FOOTER_BOTTOM_INSET/);
});
test('R3 primary panel host uses one mask and no competing native sheets, leaving dedicated sheets native',()=>{
 assert.match(reader,/if \(this.readerPrimaryPanelActive\(\)\) \{[\s\S]+?id\('readerPrimaryPanelMask'\)/);
 assert.match(reader,/if \(this.readerPrimaryPanelActive\(\)\) \{[\s\S]+?this.catalog\(\)[\s\S]+?this.stylePanel\(\)[\s\S]+?this.listeningPanel\([\s\S]+?this.morePanel\(\)/);
 assert.doesNotMatch(reader,/\.bindSheet\(\$\$this.show(?:Style|Listening|More),/);
 assert.doesNotMatch(reader,/\.bindSheet\(\$\$this.showSearch,/); assert.match(reader,/id\('readerSearchOverlay'\)/);
 assert.match(reader,/\.bindSheet\(\$\$this.showNote,/);
 assert.match(reader,/\.bindSheet\(\$\$this.showReplace,/);
 assert.ok(reader.indexOf("id('readerPrimaryPanelMask')")<reader.indexOf("id('readerBottomControls')"));
});
test('R3 primary keys select a single panel, retain touch rows and status visibility and handoff',()=>{
 for(const [id,target] of [['readerCatalog','directory'],['readerStyle','style'],['readerListen','listening'],['readerMore','more']]){
  const line=reader.split('\n').find(l=>l.includes(".id('"+id+"')"));assert.match(line,new RegExp("switchReaderPrimaryPanel\\('"+target+"'\\)"));assert.match(line,/height\(READER_FOOTER_ACTION_HEIGHT\)/);
 }
 assert.match(reader,/private clearReaderPrimaryFlags\(/);
 assert.match(reader,/private closeReaderPrimaryPanel\(/);
 assert.match(reader,/private dismissReaderMoreForAction\(/);
 assert.match(reader,/statusVisible: boolean =[^\n]+this.drawer[^\n]+this.showStyle[^\n]+this.showListening[^\n]+this.showMore/);
});

test('Actual Reader primary panel switches are mutually exclusive and do not alter reading geometry',()=>{
 const callbacks=[],routes=[],loads=[];const ctx={DIRECTORY_MENU_MS:120,Curve:{FastOutSlowIn:'fast'},setTimeout(fn){callbacks.push(fn);return callbacks.length;}};
 const getMethod=name=>{const a=reader.indexOf('  private '+name),b=reader.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return reader.slice(a,b);};
 const names=['readerPrimaryPanel()','readerPrimaryPanelActive()','clearReaderPrimaryFlags()','switchReaderPrimaryPanel(','closeReaderPrimaryPanel(','requestBookSettings()','requestBookReplacement()','beginReplacementSheetFlow(','finishReplacementSheetFlow()','dismissReaderMoreForAction()','openPendingMoreAction()','finishSettingsNavigation()'];
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+names.map(getMethod).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{drawer:false,showStyle:false,showListening:false,showMore:false,showSearch:false,showNote:false,showReplace:false,
  pageVisible:true,controls:true,bodyWidth:320,bodyHeight:640,layoutGeneration:3,page:4,moreHandoffGeneration:0,moreHandoff:new ReaderMoreHandoff(),
  listeningPanelGeneration:0,listeningColorOpen:false,detailsReady:[true,false,false],refreshToc(){loads.push('toc');},ensureReaderDetails(t){loads.push(t);},
  loadListeningRecord:async()=>{loads.push('listening');},save(){},beginSearchGeometryHold(){},pauseBackground(){},cancelProgressSeek(){},scheduleSearchGeometryRelease(){},syncVolumeKeys(){},applyWindowStyle(){},getUIContext(){return {animateTo:(opts,fn)=>{fn();if(opts.onFinish)callbacks.push(opts.onFinish);},getRouter:()=>({})};},route:{push:async(name,params)=>routes.push({name,params})}});
 const verify=(target)=>{
  assert.equal(r.readerPrimaryPanel(),target);
  assert.equal([r.drawer,r.showStyle,r.showListening,r.showMore].filter(Boolean).length,target==='none'?0:1);
  assert.equal(r.bodyWidth,320);assert.equal(r.bodyHeight,640);assert.equal(r.layoutGeneration,3);assert.equal(r.page,4);
 };
 r.switchReaderPrimaryPanel('directory');verify('directory');assert.equal(r.controls,false);
 r.switchReaderPrimaryPanel('style');verify('style');assert.equal(r.styleSection,0);
 r.switchReaderPrimaryPanel('listening');verify('listening');r.listeningColorOpen=true;r.listeningBackHandler=()=>true;
 r.switchReaderPrimaryPanel('more');verify('more');assert.equal(r.listeningColorOpen,false);assert.equal(r.listeningBackHandler,undefined);
 r.switchReaderPrimaryPanel('more');verify('none');assert.equal(r.controls,true);
 r.switchReaderPrimaryPanel('more');r.requestBookReplacement();verify('none');assert.equal(r.showReplace,true);
 r.switchReaderPrimaryPanel('directory');verify('none');assert.equal(callbacks.length,0);assert.equal(routes.length,0);
 r.showReplace=false;r.finishReplacementSheetFlow();r.switchReaderPrimaryPanel('more');r.requestBookSettings();assert.equal(callbacks.length,0);assert.equal(routes.length,1);assert.equal(routes[0].name,'Settings');
 verify('more');r.finishSettingsNavigation();verify('none');
});
