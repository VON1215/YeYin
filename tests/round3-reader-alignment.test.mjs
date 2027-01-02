import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';
import * as panel from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import * as overlay from '../entry/src/main/ets/model/ReaderOverlayLayout.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const row=(id)=>{const line=reader.split(/\r?\n/).find(l=>l.includes(".id('"+id+"'"));assert.ok(line,id);return line;};
test('historical N92/N95/N98 shared columns align on every supported phone width',()=>{
 for(const screen of [320,360,390,430,480]){
  const width=screen-2*panel.READER_FLOATING_SHEET_SIDE-2*typography.READER_STYLE_GRID_GUTTER;
  const label=typography.readerStyleSwatchLabelWidth(width), action=typography.readerStyleButtonWidth(width), gap=typography.READER_STYLE_GAP;
  const value=width-label-2*action-3*gap;
  const customValue=width-typography.READER_STYLE_LABEL_WIDTH-2*action-3*gap;
  assert.ok(action>=54 && action>=overlay.READER_OVERLAY_TOUCH,'four 12fp CJK plus padding, touch width');
  assert.ok(value>=7*13,'current font fits 7 CJK at nominal 13fp');
  assert.ok(customValue>=4*14,'custom labels/value fit');
  assert.ok(width-label-action-2*gap>=4*overlay.READER_OVERLAY_TOUCH,'four independent background hit slots');
  const leftButton=width-2*action-gap,rightButton=width-action;
  assert.equal(label+gap+value+gap,leftButton);
  assert.equal(leftButton+action+gap,rightButton);
 }
});
test('actual controls share aligned columns, with current font single-line center and retained presets',()=>{
 for(const id of ['readingMinus_','readingPlus_','readingTraditional','readingFontPicker','readingCustomLayout','readingMoreBackgrounds']){
   assert.match(row(id),/\.width\(this\.(?:primaryStyleActionWidth|styleButtonWidth)\(\)\)/,id);
   assert.match(row(id),/height: READER_OVERLAY_TOUCH/,id);
 }
 assert.match(row('readingValue_'),/\.layoutWeight\(1\)\.textAlign\(TextAlign\.Center\)/);
 const font=reader.slice(reader.indexOf(".id('readingFontName')"),reader.indexOf(".id('readingTraditional')"));
 assert.match(font,/\.layoutWeight\(1\)/);assert.match(font,/\.maxLines\(1\)/);
 assert.match(font,/\.textAlign\(TextAlign\.Center\)/);
 assert.match(font,/\.fontFamily\(this\.renderFontFamily\(\)\)/);
 assert.doesNotMatch(font,/TextOverflow\.Ellipsis/);
 assert.match(reader,/Text\(appUiText\(label, this.appUiLanguage\)\)[^\n]*\.width\(kind === 0 \? this\.styleRowLabelWidth\(\) : READER_STYLE_LABEL_WIDTH\)/);
 for(const label of ['字体','排版','背景'])assert.match(reader,new RegExp("Text\\('"+label+"'\\)[^\\n]*\\.width\\(this\\.styleRowLabelWidth\\(\\)\\)"));
 assert.deepEqual(typography.READER_STYLE_PRESET_LINES.map(lines=>lines.length),[4,3,2]);
 assert.deepEqual([0,1,2].map(typography.readerPresetIconLineSpace),[3,4,5]);
 assert.equal(typography.READER_STYLE_PRESET_SIZE,30);
 assert.equal(typography.READER_STYLE_PRESET_LINE_WIDTH,14);
 assert.equal(typography.READER_STYLE_PRESET_LINE_HEIGHT,1.5);
});
test('font picker still separates preview and download and keeps names readable',()=>{
 const list=reader.slice(reader.indexOf('ForEach(this.fontOptions'),reader.indexOf(".id('readingStylePanel')"));
 assert.match(list,/Text\(this\.fontOptionLabel\(option\)\)[\s\S]{0,400}\.minFontSize\(12\)\.maxFontSize\(15\)/);
 assert.match(list,/\.width\(readerFontPreviewSlotWidth\(option\.downloadable === true && option\.installed === false, READER_OVERLAY_TOUCH\)\)\.height\(READER_OVERLAY_TOUCH\)/);
 assert.match(list,/\.id\('readerFontAction_' \+ option\.key\)\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
 assert.match(list,/\(option\.installed === false \|\| option\.registered === false\) && this\.hasStaticFontPreview/);
});
