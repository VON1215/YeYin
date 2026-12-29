import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const panel=reader.indexOf('@Builder stylePanel(');
const main=reader.slice(reader.indexOf('if (this.styleSection === 0) {',panel),reader.indexOf('} else if (this.styleSection === 1) {',panel));
const other=reader.slice(reader.indexOf('@Builder adjust('),reader.indexOf('@Builder primaryFontSizeRow('));
test('main card preserves the original value-minus-plus order and vertical centering in the shared main card geometry',()=>{
 const a=reader.indexOf('@Builder primaryFontSizeRow()'),b=reader.indexOf('private themeAccessibilityLabel(',a);assert.ok(a>=0&&b>a);
 const font=reader.slice(a,b);
 assert.ok(font.indexOf("id('readingValue_0')")<font.indexOf("id('readingMinus_0')"));
 assert.ok(font.indexOf("id('readingMinus_0')")<font.indexOf("id('readingPlus_0')"));
 assert.equal((font.match(/\.width\(this\.primaryStyleActionWidth\(\)\)/g)||[]).length,2);
 assert.equal((font.match(/height: READER_OVERLAY_TOUCH/g)||[]).length,2);
 assert.match(font,/\.width\('100%'\)\.height\(READER_OVERLAY_TOUCH\)\.alignItems\(VerticalAlign.Center\)/);
 assert.match(main,/this\.primaryFontSizeRow\(\)/);
 assert.doesNotMatch(other,/READER_STYLE_PRIMARY_TEXT_Y|\.translate\(/);
 assert.equal(typography.READER_STYLE_PRIMARY_TEXT_Y,0.75);
 assert.equal((main.match(/\.translate\(\{ y: READER_STYLE_PRIMARY_TEXT_Y \}\)/g)||[]).length,4);
 assert.equal((main.match(/top: READER_STYLE_PRIMARY_TEXT_Y \* 2, bottom: 0/g)||[]).length,4);
 assert.match(reader,/readingPreset_' \+ index\)\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
 assert.match(main,/this\.themeChip\(theme, 28\)/);
});
test('the measured synthetic card glyph centers receive a sub-vp vertical optical correction only',()=>{
 const measured=[[1874.5,1877.5],[1875,1877.5],[2050,2052.5],[2049.5,2052.5],[2225,2227],[2400,2402]];
 for(const [ink,center] of measured){const corrected=ink+typography.READER_STYLE_PRIMARY_TEXT_Y*3.5;assert.ok(Math.abs(corrected-center)<Math.abs(ink-center));}
});
