import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SHELF_MODES, shelfGridTitleGap, shelfModeShowsProgress, shelfTitleFrameHeight
} from '../entry/src/main/ets/service/ShelfModes.ts';

const index = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');

function slice(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, 'missing start marker: ' + startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(end > start, 'missing end marker: ' + endMarker);
  return source.slice(start, end);
}

 const gridBlock = slice(index, '        Grid(this.gridScroller) {', '.columnsTemplate(');
const listBlock = slice(index, '  @Builder listBook(book: Book) {', '  private recentPlacement(');
const folderCoverBlock = slice(index, '  @Builder folderCover(book: Book) {', '  @Builder cover(book: Book) {');

test('N58: only list mode advertises reading progress', () => {
  assert.deepEqual(SHELF_MODES.filter((mode) => mode.showsProgress).map((mode) => mode.id), ['list']);
  assert.equal(shelfModeShowsProgress('list'), true);
  for (const mode of ['classic', 'simple', 'compact']) {
    assert.equal(shelfModeShowsProgress(mode), false, mode + ' has no progress line');
  }
});

test('N58: the shared cover grid renders no "读至"/unread progress text for root or folder contents', () => {
  assert.ok(gridBlock.length > 0);
  assert.ok(!gridBlock.includes('读至'), 'no read-to-chapter text in the cover grid');
  assert.ok(!gridBlock.includes('未读'), 'no unread/format text in the cover grid');
  assert.ok(!gridBlock.includes('bookProgress_'), 'no progress node in the cover grid');
  assert.ok(!gridBlock.includes('shelfModeShowsProgress'), 'the grid must not branch on progress visibility');
  assert.ok(!/Row\(\)\.height\(14\)/.test(gridBlock), 'the old folder alignment placeholder is gone too');
  assert.ok(!gridBlock.includes('activeRoot'), 'root and folder-content grids share this single block');
  assert.match(gridBlock, /LazyForEach\(this\.source, \(book: Book\) =>/);
});

test('N58: each grid card is just the cover plus a fixed-height title frame', () => {
  assert.match(gridBlock, /Column\(\{ space: shelfGridTitleGap\(this\.shelfType\) \}\) \{/);
  assert.equal(shelfGridTitleGap('classic'), 8);
  assert.equal(shelfGridTitleGap('compact'), 6);
  assert.match(gridBlock, /this\.cover\(book\)/);
  assert.equal((gridBlock.match(/Text\(/g) || []).length, 1, 'the title is the only text child under a grid cover');
  assert.match(
    gridBlock,
    /Column\(\) \{ Text\(book\.title\)\.id\('bookTitle_' \+ book\.id\)\.fontSize\(shelfTitleFontSize\(this\.shelfType\)\)[\s\S]*?\.id\('bookTitleFrame_' \+ book\.id\)\.height\(shelfTitleFrameHeight\(this\.shelfType\)\)\.width\('100%'\)\.justifyContent\(FlexAlign\.Start\)/,
  );
  assert.equal(shelfTitleFrameHeight('classic'), 40);
  assert.equal(shelfTitleFrameHeight('simple'), 40);
  assert.equal(shelfTitleFrameHeight('compact'), 34);
  const coverAt = gridBlock.indexOf('this.cover(book)');
  const titleFrameAt = gridBlock.indexOf(".id('bookTitleFrame_'");
  assert.ok(coverAt >= 0 && titleFrameAt > coverAt, 'title frame still follows the cover');
  assert.ok(!gridBlock.slice(titleFrameAt).includes('bookProgress_'), 'nothing follows the fixed-height title frame');
});

test('N58: list mode keeps its right-side author, progress, unread and folder-count rows', () => {
  assert.match(listBlock, /\.id\('bookAuthor_' \+ book\.id\)/);
  assert.match(listBlock, /shelfModeShowsAuthor\(this\.shelfType\) && book\.author/);
  assert.match(listBlock, /'读至 ' \+ \(book\.chapter \+ 1\) \+ ' \/ ' \+ book\.chapters\.length \+ ' 节'/);
  assert.match(listBlock, /book\.format\.toUpperCase\(\) \+ ' · 未读'/);
  assert.match(listBlock, /book\.bookCount > 0 \? '文件夹 · ' \+ book\.bookCount \+ ' 本' : '文件夹'/);
  assert.equal((listBlock.match(/bookProgress_/g) || []).length, 3, 'book rows, folder fallback and the explicit folder list row remain in list mode');
});

test('N58: no progress text or progress node remains anywhere outside the list builder', () => {
  const outsideList = index.slice(0, index.indexOf('  @Builder listBook(book: Book) {')) + index.slice(index.indexOf('  private recentPlacement('));
  assert.ok(!outsideList.includes('读至'));
  assert.ok(!outsideList.includes('· 未读'));
  assert.ok(!outsideList.includes('bookProgress_'));
  assert.equal((index.match(/bookProgress_/g) || []).length, 3, 'only the list builders keep bookProgress ids');
  assert.ok(!folderCoverBlock.includes('bookProgress_'));
  assert.ok(!folderCoverBlock.includes('读至'));
});
