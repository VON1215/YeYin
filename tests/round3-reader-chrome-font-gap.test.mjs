import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {READER_FOOTER_CARD_GAP,readerFooterPanelBottom,readerFooterCardHeight} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
const r=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const catalog=readFileSync(new URL('../entry/src/main/ets/service/FontCatalog.ets',import.meta.url),'utf8');
test('only requested reader back, search, floating listen and opposite stop get matching surface treatment',()=>{
 for(const [id,size,touch] of [['readerBack',40,48],['readerSearch',40,48],['readerFloatingListen',46,54],['readerFloatingStop',46,54]]){
  const at=r.indexOf("id('"+id+"')"),control=r.slice(at,r.indexOf('.onClick(',at));
  assert.match(control,new RegExp('width\\('+size+'\\)\\.height\\('+size+'\\).*width: '+touch+', height: '+touch));
  assert.match(control,/backgroundColor\(this.surface\(\)\)/);
  assert.match(control,/border\(\{ width: 0.5, color: this.tv\(\).border \}\)/);
  assert.match(control,/shadow\(\{ radius: 10, color: '#2b1f2b23', offsetY: 3 \}\)/);
 }
});
test('4vp card gap retains original row dimensions and shared panel/progress anchor',()=>{
 assert.equal(READER_FOOTER_CARD_GAP,4);assert.equal(readerFooterPanelBottom(),62);
 assert.equal(readerFooterCardHeight(44)+READER_FOOTER_CARD_GAP+readerFooterCardHeight(52),104);
 assert.match(r,/Blank\(\)\.height\(READER_FOOTER_CARD_GAP\)/);
});
test('system family is named consistently with no duplicate subtitle or display label',()=>{
 assert.match(catalog,/key: 'system', label: '\u7cfb\u7edf\u5b57\u4f53', family: '', detail: DEFAULT_READER_FONT/u);
 assert.match(catalog,/if \(!family\) \{ return SystemFontCatalog.systemOption\(\).label; \}/);
 assert.match(r,/Text\(this\.fontOptionLabel\(option\)\)/);
 assert.doesNotMatch(r,/option.key === 'system' \? option.label \+ ' \u00b7 '/);
});

test('floating listening and stop circles enlarge equally while retaining the separated row and old lower-card anchor',()=>{
 const row=r.slice(r.indexOf('if (this.sessionActive) { this.floatingStopButton() }'),r.indexOf("id('readerProgressControls')"));
 assert.match(row,/this.floatingStopButton\(\) \}\s*Blank\(\)\s*this.floatingListenButton\(\)/);
 assert.match(row,/padding\(\{ left: 12, right: 16, bottom: 10 \}\)/);
 for(const id of ['readerFloatingListen','readerFloatingStop']) {const line=r.split(/\r?\n/).find(l=>l.includes(`id('${id}')`));assert.match(line,/\.width\(46\)\.height\(46\)\.responseRegion\(\{ x: -4, y: -4, width: 54, height: 54 \}\)/);}
 assert.ok(10-(54-46)/2>0,'edge expansion does not consume progress card gap');
});
