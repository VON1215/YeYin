import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  READER_FOOTER_ACTION_HEIGHT,
  READER_MORE_PANEL_HEIGHT,
  READER_STYLE_BACKGROUND_HEIGHT,
  READER_STYLE_BASE_HEIGHT,
  READER_STYLE_CUSTOM_HEIGHT,
  READER_STYLE_FONT_HEIGHT,
  readerStylePanelHeight,
} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';

const reader = readFileSync('entry/src/main/ets/pages/Reader.ets', 'utf8').replace(/\r\n/g, '\n');

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `missing source range: ${startMarker} .. ${endMarker}`);
  return source.slice(start, end);
}

test('N45 moves both the typography and reading-tools sheets downward without removing preview space', () => {
  assert.equal(readerStylePanelHeight(0), READER_STYLE_BASE_HEIGHT);
  assert.equal(readerStylePanelHeight(1), READER_STYLE_CUSTOM_HEIGHT);
  assert.equal(readerStylePanelHeight(2), READER_STYLE_BACKGROUND_HEIGHT);
  assert.equal(readerStylePanelHeight(3), READER_STYLE_FONT_HEIGHT);
  assert.equal(readerStylePanelHeight(99), READER_STYLE_BASE_HEIGHT);

  // Previous fixed heights were base 320, custom 480, backgrounds 320,
  // fonts 440 and the More sheet 280. Every section must move at least 24vp.
  for (const [previous, current, label] of [
    [320, readerStylePanelHeight(0), 'base'],
    [480, readerStylePanelHeight(1), 'custom'],
    [320, readerStylePanelHeight(2), 'backgrounds'],
    [440, readerStylePanelHeight(3), 'fonts'],
    [280, READER_MORE_PANEL_HEIGHT, 'more'],
  ]) {
    assert.ok(previous - current >= 24, `${label} panel only shrank by ${previous - current}vp`);
  }

  assert.match(reader, /\.bindSheet\(\$\$this\.showStyle, this\.stylePanel\(\), \{ height: readerStylePanelHeight\(this\.styleSection\)/);
  assert.match(reader, /\.bindSheet\(\$\$this\.showMore, this\.morePanel\(\), \{ height: READER_MORE_PANEL_HEIGHT/);

  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  assert.match(style, /Column\(\{ space: READER_OVERLAY_SECTION_GAP \}\)/);
  assert.match(style, /Column\(\{ space: READER_OVERLAY_SECTION_GAP \}\)[\s\S]*?\.id\('readingStylePanel'\)\.padding\(\{ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM \}\)/);
  assert.doesNotMatch(style, /Column\(\{ space: 10 \}\)/);
  assert.ok(style.includes('this.adjust(\'页眉边距\', 6') && style.includes('this.adjust(\'页脚边距\', 7'));
  // N47 removes that caption; the live preview controls above remain the checked surface.
});

test('N45 More panel trims spacing only, keeping both existing entries', () => {
  const more = sliceBetween(reader, '@Builder morePanel()', '@Builder listeningPanel()');
  // N73-D tightens the More panel to the shared reader-overlay rhythm.
  assert.match(more, /Column\(\{ space: READER_OVERLAY_SECTION_GAP \}\)/);
  assert.match(more, /\.id\('readingMorePanel'\)\.padding\(\{ left: READER_OVERLAY_GUTTER, right: READER_OVERLAY_GUTTER, top: READER_OVERLAY_TOP, bottom: READER_OVERLAY_BOTTOM \}\)/);
  assert.ok(more.includes("this.panelHeader('阅读工具'"));
  assert.ok(more.includes("Button('本书替换规则')"));
  assert.ok(more.includes("Button('书籍设置').id('readerBookSettings')"));
});

test('N46 bottom bar shows only four icons and keeps ids, handlers, labels and hit area', () => {
  const catalogAt = reader.indexOf(".id('readerCatalog')");
  assert.ok(catalogAt > 0);
  const rowStart = reader.lastIndexOf('Row() {', catalogAt);
  const rowEnd = reader.indexOf(".id('readerBottomControls')", catalogAt);
  assert.ok(rowStart > 0 && rowEnd > rowStart);
  const bar = reader.slice(rowStart, rowEnd);

  assert.doesNotMatch(bar, /\bText\s*\(/);
  assert.deepEqual(
    [...bar.matchAll(/AppIcon\(\{ name: '([^']+)', iconSize: 24/g)].map((match) => match[1]),
    ['list', 'type', 'headphones', 'ellipsis'],
  );
  assert.deepEqual(
    [...bar.matchAll(/\.id\('(readerCatalog|readerStyle|readerListen|readerMore)'\)/g)].map((match) => match[1]),
    ['readerCatalog', 'readerStyle', 'readerListen', 'readerMore'],
  );
  assert.deepEqual(
    [...bar.matchAll(/\.accessibilityText\('([^']+)'\)/g)].map((match) => match[1]),
    ['目录', '字体', '听书', '更多'],
  );
  assert.equal((bar.match(/\.layoutWeight\(1\)/g) || []).length, 4);
  assert.equal((bar.match(/\.onClick\(/g) || []).length, 4);
  assert.ok(bar.includes("this.showDirectory()"));
  assert.ok(bar.includes("this.showStyle = true"));
  assert.ok(bar.includes("this.showListening = true"));
  assert.ok(bar.includes("this.showMore = true"));

  assert.ok(READER_FOOTER_ACTION_HEIGHT >= 48, 'icon action hit target must stay at least 48vp tall');
  assert.match(bar, /\.height\(READER_FOOTER_ACTION_HEIGHT\)\.justifyContent\(FlexAlign\.Center\)\.layoutWeight\(1\)/);
  assert.match(bar, /\.width\('100%'\)\.height\(READER_FOOTER_ACTION_HEIGHT\)/);
  // The bar keeps its 92% width; at the 360vp reference phone each of the four
  // equal-width actions is about 78vp wide, well over the 44vp minimum.
  assert.match(reader, /\.id\('readerBottomControls'\)\.padding\(\{ left: 8, right: 8, top: 8, bottom: 10 \}\)\.width\('92%'\)/);
});
