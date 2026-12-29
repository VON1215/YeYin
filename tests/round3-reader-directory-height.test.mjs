import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as panel from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const start=reader.indexOf('@Builder catalog()'),end=reader.indexOf('@Builder adjust(',start);
const catalog=reader.slice(start,end);
test('R3 Directory card is modestly shorter and anchored at the shared progress-slot lower edge',()=>{
 assert.equal(panel.READER_DIRECTORY_HEIGHT_PERCENT,'92%');
 assert.match(catalog,/\.id\('directoryDrawer'\)\.width\('100%'\)\.height\(READER_DIRECTORY_HEIGHT_PERCENT\)/);
 assert.match(catalog,/\.clip\(true\)\s*\}\.width\('100%'\)\.height\('100%'\)\.padding\(\{ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: 0 \}\)\.justifyContent\(FlexAlign\.End\)\.hitTestBehavior\(HitTestMode\.Transparent\)/);
 assert.equal(panel.READER_FLOATING_SHEET_TOP,8);
 assert.equal(panel.READER_FLOATING_SHEET_BOTTOM,12);
});
test('R3 Directory keeps scrollable tabs, current chapter positioning and original modal transition',()=>{
 assert.match(catalog,/List\(\{ initialIndex: this\.tocInitialIndex\(\), scroller: this\.directoryScrollers\[0\] \}\)/);
 assert.match(catalog,/LazyForEach\(this\.tocSource/);
 for(let i=0;i<3;i++)assert.match(catalog,new RegExp("id\\('directoryContents_"+i+"'\\)\\.height\\('100%'\\)\\.width\\('100%'\\)"));
 assert.match(catalog,/\.id\('directoryTab_' \+ index\)\.height\(64\)/);
 assert.match(catalog,/\.index\(this\.drawerTab\)\.loop\(false\)\.indicator\(false\).*\.layoutWeight\(1\)/);
 assert.match(reader,/this\.catalog\(\)[\s\S]{0,220}?\.transition\(TransitionEffect\.OPACITY\.animation/);
 assert.match(reader,/id\('readerWindowScrim'\)\.width\('100%'\)\.height\('100%'\)[\s\S]{0,300}?\.transition\(menuBackdropTransition\(\)\)/);
 assert.match(reader,/id\('readerPrimaryPanelMask'\)\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(Color.Transparent\)/);
 assert.ok(reader.indexOf("id('readerPrimaryPanelMask')") < reader.indexOf("id('readerPrimaryPanelSlot')"));
});
