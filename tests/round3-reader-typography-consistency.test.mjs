import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';
import * as overlay from '../entry/src/main/ets/model/ReaderOverlayLayout.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const fontList=reader.slice(reader.indexOf('ForEach(this.fontOptions'),reader.indexOf(".id('readingStylePanel')"));
test('installed previews center in the combined pending sample and action area without changing the download hit target',()=>{
 assert.match(fontList,/Row\(\{ space: READER_FONT_ACTION_GAP \}\)/);
 assert.match(fontList,/\.width\(readerFontPreviewSlotWidth\(option\.downloadable === true && option\.installed === false, READER_OVERLAY_TOUCH\)\)\.height\(READER_OVERLAY_TOUCH\)/);
 assert.doesNotMatch(fontList,/readerFontPreviewTrailingInset/);
 assert.match(fontList,/if \(option\.downloadable && option\.installed === false\)/);
 assert.match(fontList,/\.onClick\(\(\) => \{ if \(option\.installed !== false\) \{ this\.chooseFont\(option\.family\); \} \}\)/);
 assert.match(fontList,/LongPressGesture[\s\S]*?this\.removeReaderFont\(option\)/);
 for(const innerWidth of [260,320,390,480]){
   const actionWidth=overlay.READER_OVERLAY_TOUCH+typography.READER_FONT_ACTION_GAP;
   const readyWidth=typography.readerFontPreviewSlotWidth(false,overlay.READER_OVERLAY_TOUCH);
   const pendingWidth=typography.readerFontPreviewSlotWidth(true,overlay.READER_OVERLAY_TOUCH);
   const readyStart=innerWidth-readyWidth,pendingStart=innerWidth-actionWidth-pendingWidth;
   assert.equal(readyStart,pendingStart);assert.ok(pendingStart>0);
   assert.equal(readyWidth,pendingWidth+actionWidth);
   const readyCenter=readyStart+readyWidth/2,pendingCenter=pendingStart+pendingWidth/2;
   assert.equal(readyCenter,(pendingStart+innerWidth)/2);
   assert.equal(readyCenter-pendingCenter,actionWidth/2);
   assert.notEqual(readyCenter,pendingCenter);
   assert.ok(readyWidth>=4*typography.READER_FONT_PREVIEW_READY_SIZE);
 }
 assert.equal(typography.READER_FONT_PREVIEW_READY_SIZE,20);
});
test('typography card gives all settings-field labels and values the same responsive size and keeps action hierarchy',()=>{
 assert.equal(typography.readerStyleFieldTextSize(276),13);assert.equal(typography.readerStyleFieldTextSize(350),14);
 assert.equal(typography.readerStyleActionTextSize(54),12);assert.equal(typography.readerStyleActionTextSize(60),13);
 const labels=reader.slice(reader.indexOf('@Builder adjust('),reader.indexOf('@Builder themeChip('));
 assert.match(labels,/Text\(appUiText\(label, this.appUiLanguage\)\)\.fontSize\(this\.styleFieldTextSize\(\)\)/);
 assert.match(labels,/readingValue_' \+ kind\)\.fontSize\(this\.styleFieldTextSize\(\)\)/);
 const panel=reader.slice(reader.indexOf('@Builder stylePanel('),reader.indexOf('@Builder morePanel('));
 assert.equal((panel.match(/\.fontSize\(this\.styleFieldTextSize\(\)\)/g)||[]).length,4);
 assert.equal((panel.match(/\.fontSize\(this\.primaryStyleActionTextSize\(\)\)/g)||[]).length,3);
 assert.match(panel,/\.fontSize\(readerPrimaryFontPickerSize\(this\.primaryStyleActionWidth\(\)\)\)/);
 assert.match(panel,/readingFontName'\)\.fontSize\(this\.styleFieldTextSize\(\)\)/);
 assert.match(panel,/\.maxFontSize\(this\.styleFieldTextSize\(\)\)/);
 assert.match(panel,/\.fontSize\(16\)\.fontColor\(this\.fg\(\)\)\.layoutWeight\(1\)/);
});
