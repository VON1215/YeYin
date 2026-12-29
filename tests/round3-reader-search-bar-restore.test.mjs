import {READER_PRIMARY_PANEL_SCRIM} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {scrimOver,ensureThemeContrast} from '../entry/src/main/ets/model/AppTheme.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const start=source.indexOf('  private '+name);assert.ok(start>=0,name);const end=source.indexOf('\n  private ',start+3);return source.slice(start,end);}
function harness(bg){
 const paints=[],cancelled=[],stopped=[];
 const ctx={READER_PRIMARY_PANEL_SCRIM,WindowStyle:{apply(...args){paints.push(args)}},scrimOver,ensureThemeContrast,clearTimeout:id=>cancelled.push(id)};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+['readerStatusAreaBackground()','applyWindowStyle()','closeSearch()','onSearchVisibilityChanged()','onSearchDisappeared()'].map(method).join('\n')+'\n};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{pageVisible:true,readerStatusInset:24,readerStatusLayoutReady:true,showSearch:true,drawer:false,showListening:false,showStyle:false,showNote:false,showReplace:false,showMore:false,searchFocusTimer:3,searchRunning:true,pageTopColor:()=>bg,pageTopInk:color=>ensureThemeContrast('#34392e',color,4.5),searchInputController:{stopEditing(){stopped.push(true)}},cancelSearch(){cancelled.push('search');this.searchRunning=false},pauseBackground(){},beginSearchGeometryHold(){this.searchGeometryHolding=true},scheduleSearchGeometryRelease(){}});
 return{r,paints,cancelled,stopped};
}
test('search result/back closes and restores both system strips even before native disappear callback',()=>{
 for(const bg of ['#f4f2ec','#222823','#262b25','#e9e4d8','#ffffff']){
  const h=harness(bg);h.r.applyWindowStyle();assert.equal(h.paints.at(-1)[0],'#00000000');assert.equal(h.paints.at(-1)[2],'#00000000');
  h.r.closeSearch();assert.equal(h.r.showSearch,false);assert.equal(h.paints.at(-1)[0],'#00000000');assert.equal(h.paints.at(-1)[2],'#00000000');assert.equal(h.paints.at(-1)[5],bg);assert.equal(h.paints.at(-1)[1],h.paints.at(-1)[3]);
  h.r.onSearchDisappeared();assert.equal(h.paints.at(-1)[0],'#00000000');assert.equal(h.paints.at(-1)[2],'#00000000');assert.equal(h.paints.at(-1)[5],bg);assert.equal(h.stopped.length,1);assert.equal(h.cancelled.filter(v=>v==='search').length,1);
 }
});
test('native binding update out of order restores latest reading colors; a reopened search or other modal remains correctly dimmed',()=>{
 const h=harness('#f4f2ec');h.r.onSearchDisappeared();assert.equal(h.r.showSearch,true);
 // Framework may deliver the visibility change after onDisappear.
 h.r.showSearch=false;h.r.onSearchVisibilityChanged();assert.equal(h.paints.at(-1)[0],'#00000000');assert.equal(h.paints.at(-1)[2],'#00000000');
 h.r.showSearch=true;h.r.onSearchVisibilityChanged();h.r.onSearchDisappeared();assert.equal(h.paints.at(-1)[0],'#00000000');
 h.r.showSearch=false;h.r.showListening=true;h.r.onSearchVisibilityChanged();assert.equal(h.paints.at(-1)[0],'#00000000');assert.equal(h.paints.at(-1)[2],'#00000000');
});
test('inline search overlay uses explicit close, disappearance and visibility watcher; no embedded native sheet',()=>{
 assert.match(source,/@Watch\('onSearchVisibilityChanged'\) showSearch/);
 const layer=source.slice(source.indexOf("Column().id('readerSearchMask')"),source.indexOf('.bindSheet($$this.showNote'));
 assert.match(layer,/onClick\(\(\) => this.closeSearch\(\)\)/);
 assert.match(layer,/onDisAppear\(\(\): void => this.onSearchDisappeared\(\)\)/);
 assert.doesNotMatch(source,/\.bindSheet\(\$\$this.showSearch/);
 assert.match(source,/if \(this.showSearch\) \{ this.readerSearchBack\(\); return true; \}/);
});
test('result click retains exact chapter/paragraph/character and no unrelated theme persistence or repagination',()=>{
 assert.match(source,/this.closeSearch\(\); this.controls = false; this.navigateChapter\(hit.chapter, hit.paragraph, hit.character\)/);
 for(const m of ['closeSearch()','onSearchVisibilityChanged()','onSearchDisappeared()'])assert.doesNotMatch(method(m),/repaginate\(|Library.style|this.theme\s*=/);
});
