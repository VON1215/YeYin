import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  READER_OVERLAY_BOTTOM,
  READER_OVERLAY_CARD_PADDING,
  READER_OVERLAY_CARD_RADIUS,
  READER_OVERLAY_FORM_GAP,
  READER_OVERLAY_GUTTER,
  READER_OVERLAY_SECTION_GAP,
  READER_OVERLAY_TOP,
  READER_OVERLAY_TOUCH,
} from '../entry/src/main/ets/model/ReaderOverlayLayout.ts';
import { READER_STYLE_BASE_HEIGHT, READER_STYLE_CUSTOM_HEIGHT, READER_STYLE_BACKGROUND_HEIGHT, READER_STYLE_FONT_HEIGHT, READER_MORE_PANEL_HEIGHT, READER_FOOTER_ACTION_HEIGHT } from '../entry/src/main/ets/model/ReaderPanelLayout.ts';

const reader = readFileSync('entry/src/main/ets/pages/Reader.ets', 'utf8').replace(/\r\n/g, '\n');
const chromeLayout = readFileSync('entry/src/main/ets/model/ReaderChromeLayout.ts', 'utf8').replace(/\r\n/g, '\n');

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `missing source range: ${startMarker} .. ${endMarker}`);
  return source.slice(start, end);
}

test('N73-D defines one compact in-reader overlay scale without touching page chrome metrics', () => {
  assert.deepEqual(
    [READER_OVERLAY_GUTTER, READER_OVERLAY_TOP, READER_OVERLAY_BOTTOM, READER_OVERLAY_SECTION_GAP, READER_OVERLAY_FORM_GAP, READER_OVERLAY_CARD_RADIUS, READER_OVERLAY_CARD_PADDING, READER_OVERLAY_TOUCH],
    [20, 8, 14, 8, 12, 14, 14, 44],
  );
  // N45/N46 heights stay accepted; N99 expands the background chooser and
  // makes the custom HSV chooser match the typography panel height. N150
  // trims the typography card to 260vp and the reading-tools card to 176vp;
  // the backgrounds sheet stays 280vp because it has two extra swatch rows.
  assert.deepEqual(
    [READER_STYLE_BASE_HEIGHT, READER_STYLE_CUSTOM_HEIGHT, READER_STYLE_BACKGROUND_HEIGHT, READER_STYLE_FONT_HEIGHT, READER_MORE_PANEL_HEIGHT, READER_FOOTER_ACTION_HEIGHT],
    [260, 426, 280, 412, 176, 52],
  );
  // N72's pure overlay contract: no inset is introduced into page layout.
  assert.ok(chromeLayout.includes('READER_TOOLBAR_HEIGHT = 58'));
  assert.ok(!chromeLayout.includes('readerTopInset'), 'N72 must not restore a controls-dependent page inset');
  assert.ok(!reader.includes('readerTopInset'), 'Reader must not consume a controls-dependent page inset');
});

test('N73-D gives every Reader sheet the same compact gutter and section rhythm', () => {
  const padding = '.padding({ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM })';
  assert.equal(reader.split(padding).length - 1, 5, 'search, style, More, replace and note sheets must share one outer inset');
  assert.ok(reader.includes("}.padding({ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM }).height('100%').width('100%').backgroundColor(this.searchSurfaceColor())"));
  assert.ok(reader.includes('Column({ space: READER_OVERLAY_SECTION_GAP })'));
  assert.ok(reader.includes('List({ space: READER_OVERLAY_SECTION_GAP })'));
  assert.ok(reader.includes('Column({ space: READER_OVERLAY_FORM_GAP })'));

  const selection = sliceBetween(reader, '@Builder selectionMenu()', '@Builder replacePanel()');
  assert.match(selection, /Column\(\{ space: READER_OVERLAY_SECTION_GAP \}\)/);
  assert.match(selection, /\.padding\(READER_OVERLAY_CARD_PADDING\)[\s\S]*?\.borderRadius\(READER_OVERLAY_CARD_RADIUS\)/);
  const replace = sliceBetween(reader, '@Builder replacePanel()', '@Builder tocGroupRow(');
  assert.match(replace, /Column\(\{ space: READER_OVERLAY_FORM_GAP \}\)/);
  const note = sliceBetween(reader, '@Builder notePanel()', 'private async saveNote()');
  assert.match(note, /Column\(\{ space: READER_OVERLAY_FORM_GAP \}\)/);
});

test('N73-D keeps search results and dictionary cards compact and aligned', () => {
  const search = sliceBetween(reader, '@Builder searchSuggestionsBlock()', '@Builder selectionMenu()');
  assert.match(search, /Column\(\{ space: READER_OVERLAY_SECTION_GAP \}\)/);
  assert.match(search, /List\(\{ space: READER_OVERLAY_SECTION_GAP \}\)/);
  assert.match(search, /\.padding\(READER_OVERLAY_CARD_PADDING\)\.width\('100%'\)\.backgroundColor\(this\.searchFieldColor\(\)\)\.borderRadius\(READER_OVERLAY_CARD_RADIUS\)/);
  // N84's warm surface, gold highlight and referenced search controls stay intact.
  for (const required of ["id('bookSearchBack')", "id('bookSearchQuery')", "id('bookSearchClear')", "id('bookSearchSubmit')", "id('bookSearchSuggestTitle')", "id('bookSearchSuggestion_' + index)", 'this.tv().accent', 'this.searchSurfaceColor()']) {
    assert.ok(reader.includes(required), required);
  }
  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  assert.match(style, /\.id\('readerFontOption_' \+ option\.key\)[\s\S]*?\.padding\(\{ left: READER_OVERLAY_CARD_PADDING, right: READER_OVERLAY_CARD_PADDING \}\)\.borderRadius\(READER_OVERLAY_CARD_RADIUS\)/);
});

test('N73-D raises small in-panel controls to at least 44vp without changing chrome or page flow', () => {
  assert.equal(READER_OVERLAY_TOUCH, 44);
  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  for (const id of ['readingStyleBack', 'readingStyleClose', 'readingTraditional', 'readingFontPicker', 'readingCustomLayout', 'readingFontImport', 'readingMoreBackgrounds']) {
    const line = style.split('\n').find((entry) => entry.includes(`id('${id}')`));
    assert.ok(line, id);
    assert.ok(line.includes('responseRegion(') && line.includes('height: READER_OVERLAY_TOUCH'), `${id} needs a 44vp hit region`);
  }
  for (const marker of ["id('readingMinus_' + kind)", "id('readingPlus_' + kind)"]) {
    const line = reader.split('\n').find((entry) => entry.includes(marker));
    assert.ok(line && line.includes('height: READER_OVERLAY_TOUCH'), marker);
  }
  assert.match(style, /id\('readingPreset_' \+ index\)[\s\S]*?\.width\(READER_OVERLAY_TOUCH\)[\s\S]*?height: READER_OVERLAY_TOUCH/);
  const theme = sliceBetween(reader, '@Builder themeChip(', '@Builder stylePanel()');
  assert.match(theme, /\.responseRegion\(\{[^\n]*width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH \}\)/);
  assert.ok(theme.includes('this.themeSelected(theme) ? 2 : 0.5'));

  const search = sliceBetween(reader, '@Builder searchSuggestionsBlock()', '@Builder selectionMenu()');
  assert.match(search, /id\('bookSearchSuggestion_' \+ index\)[\s\S]*?\.padding\(\{ left: 14, right: 14, top: 12, bottom: 12 \}\)[\s\S]*?\.constraintSize\(\{ minHeight: READER_OVERLAY_TOUCH \}\)/);
  assert.match(search, /id\('bookSearchClear'\)\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
  const selection = sliceBetween(reader, '@Builder selectionMenu()', '@Builder replacePanel()');
  for (const id of ['selectionNote', 'selectionCopy', 'selectionDictionary', 'selectionReplace']) {
    const line = selection.split('\n').find((entry) => entry.includes(`id('${id}')`));
    assert.ok(line && line.includes(`.height(READER_OVERLAY_TOUCH)`), `${id} must keep a 44vp touch height`);
  }
  const replace = sliceBetween(reader, '@Builder replacePanel()', '@Builder tocGroupRow(');
  for (const marker of ["id('replacementApply')", "id('replacementDelete_' + index)", "id('replacementNew')"]) {
    const line = replace.split('\n').find((entry) => entry.includes(marker));
    assert.ok(line && line.includes('height(READER_OVERLAY_TOUCH)'), marker);
  }
  assert.match(replace, /id\('replacementClose'\)\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
  const note = sliceBetween(reader, '@Builder notePanel()', 'private async saveNote()');
  assert.match(note, /id\('saveSelectionNote'\)\.height\(READER_OVERLAY_TOUCH\)/);
  assert.match(note, /id\('notePanelClose'\)\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);

  // N46 icon-only strip, N72 toolbar/floating-listen overlays and directory geometry stay untouched.
  const barStart = reader.indexOf(".id('readerCatalog')");
  const bar = reader.slice(reader.lastIndexOf('Row() {', barStart), reader.indexOf(".id('readerBottomControls')", barStart));
  assert.doesNotMatch(bar, /\bText\s*\(/);
  assert.match(reader, /\.id\('readerTopToolbar'\)\.width\('100%'\)\.height\(READER_TOOLBAR_HEIGHT\)/);
  assert.match(reader, /\.id\('readerFloatingListen'\)\.width\('100%'\)\.constraintSize\(\{ maxWidth: 280 \}\)/);
  for (const id of ['readerFloatingPrevious', 'readerFloatingToggle', 'readerFloatingNext']) {
    assert.match(reader, new RegExp("\\.id\\('" + id + "'\\)[^\\n]*\\.height\\(44\\)"), id + ' keeps a 44vp touch height');
  }
  // N147: the directory drawer floats as an inset rounded card like the other
  // reader panels: a full-size padded layer carries the slide transition and
  // the card inside keeps the drawer's own id, callbacks and list geometry.
  assert.match(reader, /\.id\('directoryDrawer'\)\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(this\.surface\(\)\)\.borderRadius\(READER_FLOATING_SHEET_RADIUS\)/);
  assert.match(reader, /@Builder catalog\(\) \{\s*Column\(\) \{\s*Column\(\) \{[\s\S]*?\.id\('directoryDrawer'\)[\s\S]*?\.clip\(true\)\s*\}\.width\('100%'\)\.height\('100%'\)\.padding\(\{ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: READER_FLOATING_SHEET_BOTTOM \}\)\.onClick\(\(\) => this\.closeDirectory\(\)\)\s*\.transition\(TransitionEffect\.move\(TransitionEdge\.START\)\.combine\(TransitionEffect\.OPACITY\)\)/);
  // N147/N150: taps on the narrow floating margin still close the drawer.
  // ClickEvent.stopPropagation is not available to the compiler on this SDK
  // target, so the card must keep its inner actions independent by wiring them
  // directly and by not using a parent gesture that would swallow child clicks.
  assert.match(reader, /padding\(\{ left: READER_FLOATING_SHEET_SIDE, right: READER_FLOATING_SHEET_SIDE, top: READER_FLOATING_SHEET_TOP, bottom: READER_FLOATING_SHEET_BOTTOM \}\)\.onClick\(\(\) => this\.closeDirectory\(\)\)/);
  const toc = sliceBetween(reader, '@Builder tocGroupRow(', '@Builder adjust(');
  assert.ok(!toc.includes('READER_OVERLAY_'), 'N77 directory geometry must not inherit the N73-D sheet inset');
});
