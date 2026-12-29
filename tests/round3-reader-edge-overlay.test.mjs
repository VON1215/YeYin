import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  READER_EDGE_DEFAULT_MARGIN, READER_EDGE_LAYOUT_REVISION, READER_HEADER_BASE_HEIGHT,
  READER_FOOTER_BASE_HEIGHT, READER_EDGE_MAX_MARGIN, resolveReaderEdgePreferences
} from '../entry/src/main/ets/model/ReaderEdgeLayout.ts';
import { readerHeaderOpacity } from '../entry/src/main/ets/model/ReaderChromeLayout.ts';

const source = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url),'utf8');
function headerFrame() {
  const start=source.indexOf(".id('readerHeaderFrame')");
  const end=source.indexOf('Stack({ alignContent: Alignment.TopStart })',start);
  assert.ok(start>=0 && end>start);
  return source.slice(start,end);
}
function footerFrame(){
  const start=source.indexOf(".id('readerFooterFrame')");
  const end=source.indexOf("}.height(this.readerStableContentHeight()).width(this.readerStableContentWidth()).translate",start);
  assert.ok(start>=0 && end>start);
  return source.slice(start,end);
}

test('R3 edge preference v2 increases defaults without overwriting explicit custom margins',()=>{
  assert.equal(READER_EDGE_DEFAULT_MARGIN,8);
  assert.equal(READER_EDGE_LAYOUT_REVISION,2);
  const check=(rev,h,f,expectedH,expectedF,needsSave=true,expectedRevision=2)=>{
    assert.deepEqual({...resolveReaderEdgePreferences(rev,h,f)},{headerMargin:expectedH,footerMargin:expectedF,revision:expectedRevision,needsSave});
  };
  check(0,null,null,8,8); check(0,0,0,8,8);
  check(1,2,2,8,8); check(1,2,12,8,12);
  check(1,0,18,0,18); check(1,12,0,12,0);
  check(2,2,0,2,0,false);
  check(2,8,8,8,8,false);
  check(3,4,6,4,6,false,3);
  check(2,NaN,81,8,READER_EDGE_MAX_MARGIN);
});

test('R3 edge margins are body-facing gaps, leaving text on the outer safe edges',()=>{
  assert.equal(READER_HEADER_BASE_HEIGHT,22);
  assert.equal(READER_FOOTER_BASE_HEIGHT,18);
  assert.match(headerFrame(),/height\(READER_HEADER_BASE_HEIGHT \+ this\.headerMargin\)/);
  assert.match(headerFrame(),/padding\(\{ left: this\.horizontalMargin, right: this\.horizontalMargin, bottom: this\.headerMargin \}\)/);
  assert.match(headerFrame(),/alignItems\(VerticalAlign.Top\)/);
  assert.doesNotMatch(headerFrame(),/top: this\.headerMargin/);
  assert.match(footerFrame(),/height\(READER_FOOTER_BASE_HEIGHT \+ this\.footerMargin\)/);
  assert.match(footerFrame(),/padding\(\{ left: this\.horizontalMargin, right: this\.horizontalMargin, top: this\.footerMargin \}\)/);
  assert.match(footerFrame(),/alignItems\(VerticalAlign.Bottom\)/);
  assert.doesNotMatch(footerFrame(),/bottom: this\.footerMargin/);
});

test('R3 top floating buttons only occlude their actual shapes; header stays painted',()=>{
  assert.equal(readerHeaderOpacity(),0.5);
  assert.match(source,/Text\(this\.headerTitle\(\)\)\.id\('readerPageHeader'\)[\s\S]{0,150}\.opacity\(readerHeaderOpacity\(\)\)/);
  assert.doesNotMatch(headerFrame(),/\.opacity\(|\.visibility\(/);
  assert.match(headerFrame(),/hitTestBehavior\(this\.controls \? HitTestMode.None : HitTestMode.Default\)/);
  const top=source.slice(source.indexOf(".id('readerTopToolbar')"),source.indexOf('// Primary controls are sibling overlays',source.indexOf(".id('readerTopToolbar')")));
  assert.doesNotMatch(top,/\.backgroundColor\(/);
  assert.match(top,/opacity\(this\.controls \? 1 : 0\)/);
  for(const id of ['readerBack','readerSearch','readerToolbarTitle']){
    assert.match(source,new RegExp("id\\('"+id+"'\\)"));
  }
  assert.match(source,/\.id\('readerTapSurface'\)\.layoutWeight\(1\)/);
  assert.doesNotMatch(source,/readerTopInset/);
});
