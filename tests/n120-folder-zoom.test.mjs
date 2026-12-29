import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SHELF_FOLDER_ZOOM_MS,
  SHELF_FOLDER_ZOOM_START,
  shelfFolderZoomOrigin,
} from '../entry/src/main/ets/service/ShelfFolderMotion.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const index = read('entry/src/main/ets/pages/Index.ets').replace(/\r\n/g, '\n');

const between = (text, startMarker, endMarker) => {
  const start = text.indexOf(startMarker);
  assert.ok(start >= 0, 'missing start marker: ' + startMarker);
  const end = text.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, 'missing end marker: ' + endMarker + ' after ' + startMarker);
  return text.slice(start, end);
};

test('N120: zoom geometry anchors on the center of the tapped folder card in window coordinates', () => {
  assert.equal(SHELF_FOLDER_ZOOM_MS, 260);
  assert.ok(SHELF_FOLDER_ZOOM_MS >= 200 && SHELF_FOLDER_ZOOM_MS <= 320, 'zoom stays a short transition');
  assert.equal(SHELF_FOLDER_ZOOM_START, 0.24);
  assert.ok(SHELF_FOLDER_ZOOM_START > 0 && SHELF_FOLDER_ZOOM_START < 0.5, 'the page starts as a small folder-sized panel');
  assert.deepEqual(shelfFolderZoomOrigin(0, 0, 360, 560), { x: 180, y: 280 });
  assert.deepEqual(shelfFolderZoomOrigin(24, 212, 96, 150), { x: 72, y: 287 });
  assert.deepEqual(shelfFolderZoomOrigin(300, 1200, 88, 132), { x: 344, y: 1266 });
  assert.deepEqual(shelfFolderZoomOrigin(Number.NaN, -10, 0, Number.POSITIVE_INFINITY), { x: 0, y: 0 });
});

test('N120: folder opening loads the snapshot, swaps state, then zooms the page out of the folder card without a blank fade', () => {
  const openFolder = between(index, '  private async openFolderWithMotion(', '  private async closeFolderWithMotion(');
  const startZoom = between(index, '  private startShelfZoom(', '  private async openFolderWithMotion(');

  const loadAt = openFolder.indexOf("await this.loadShelfSnapshot(groupId ? '' : root)");
  const applyAt = openFolder.indexOf('this.applyShelfSnapshot(root, book.title, snapshot)');
  const startAt = openFolder.indexOf('this.shelfMotionScale = SHELF_FOLDER_ZOOM_START');
  const zoomAt = openFolder.indexOf('this.startShelfZoom(request');
  assert.ok(loadAt >= 0 && applyAt > loadAt && startAt > applyAt && zoomAt > startAt, 'load -> apply -> shrink to start -> animate');

  const originAt = openFolder.indexOf('this.shelfMotionOriginX = origin.x; this.shelfMotionOriginY = origin.y');
  assert.ok(originAt >= 0 && originAt < loadAt, 'the scale anchor is captured before the async snapshot load');
  assert.match(openFolder, /this\.folderAreas\.get\(book\.id\)/);
  assert.match(openFolder, /shelfFolderZoomOrigin\(area\.x, area\.y, area\.width, area\.height\)/);
  assert.match(openFolder, /shelfFolderZoomOrigin\(0, 0, 360, 560\)/, 'menu/direct opens have a sensible centered fallback');
  assert.match(openFolder, /this\.folderMotion = 'opening'/);
  assert.match(openFolder, /this\.folderMotion = 'entering'/);
  assert.match(openFolder, /this\.shelfMotionOpacity = 1; this\.shelfMotionX = 0; this\.shelfMotionScale = SHELF_FOLDER_ZOOM_START/);
  assert.doesNotMatch(openFolder, /shelfMotionOpacity = 0/, 'opening never fades the page to an empty frame');
  assert.doesNotMatch(openFolder, /SHELF_FOLDER_EXIT_MS|shelfFolderExitShift|startShelfEnter|waitForShelfMotion/, 'the old exit/blank handoff is not used when opening');
  assert.doesNotMatch(openFolder, /this\.cancelled|await this\.reload\(/);
  assert.match(openFolder, /this\.syncFolder\(root\)/);

  assert.match(startZoom, /SHELF_FOLDER_ZOOM_MS, curve: Curve\.FastOutSlowIn/);
  assert.match(startZoom, /this\.shelfMotionScale = 1/);
  assert.match(startZoom, /this\.folderMotion = 'idle'/);
  assert.match(startZoom, /onDone\(\)/);
  assert.equal((startZoom.match(/request !== this\.folderMotionRequest/g) || []).length, 2, 'a stale zoom timer cannot unlock or navigate');
  assert.doesNotMatch(startZoom, /this\.cancelled/);
});

test('N120: folder cards report their window-space area and keep both entry points in sync', () => {
  const folderList = between(index, '  @Builder folderListBook(book: Book) {', '  @Builder folderGridBook(book: Book) {');
  const folderGrid = between(index, '  @Builder folderGridBook(book: Book) {', '  private recentPlacement(index: number)');
  for (const [name, block] of [['list', folderList], ['grid', folderGrid]]) {
    assert.match(block, /\.onAreaChange\(\(_oldValue, newValue\) => \{ this\.rememberFolderArea\(book\.id, newValue\); \}\)/, name + ' folder reports its area');
    assert.match(block, /\.id\('book_' \+ book\.id\)/, name + ' folder keeps its stable card id');
    assert.match(block, /\.onClick\(\(\) => \{ if \(this\.managing\) \{ this\.toggle\(book\); \} else \{ this\.open\(book\); \} \}\)/, name + ' folder keeps selection/open semantics');
    assert.match(block, /\.bindContextMenu\(this\.bookMenu\(book\), ResponseType\.RightClick\)/, name + ' folder keeps its context menu');
    assert.match(block, /LongPressGesture\(\{ repeat: false, duration: 500 \}\)\.onAction\(\(\) => \{ this\.beginFolderManage\(book\); \}\)/, name + ' folder keeps long-press management');
    assert.match(block, /id\('bookTitle_' \+ book\.id\)/, name + ' folder keeps its title id');
  }
  const remember = between(index, '  private rememberFolderArea(bookId: string, area: Area): void {', '  private startShelfEnter(');
  assert.match(remember, /const position = area\.globalPosition;/);
  assert.match(remember, /Number\(area\.width\)/);
  assert.match(remember, /if \(!\(x >= 0\) \|\| !\(y >= 0\) \|\| !\(width > 0\) \|\| !\(height > 0\)\) \{ return; \}/);
  assert.match(remember, /this\.folderAreas\.set\(bookId, \{ x: x, y: y, width: width, height: height \}\)/);
});

test('N120: zoom lifecycle is guarded, resets to a visible resting state, and keeps folder navigation/return working', () => {
  const lifecycle = between(index, '  aboutToDisappear(): void {', '  private async readShelfMode(): Promise<string> {');
  const backPress = between(index, '  onBackPress(): boolean {', '  private backToShelf(): void {');
  const reset = between(index, '  private resetShelfMotion(): void {', '  private rememberFolderArea(');
  const closeFolder = between(index, '  private async closeFolderWithMotion(', '  private incomingChanged(');
  const openBook = between(index, '  private open(book: Book): void {', '  private openRecent(): void {');
  const rootAt = index.indexOf('  build() {');
  assert.ok(rootAt > 0, 'Index.build() exists');
  const root = index.slice(rootAt);

  assert.match(lifecycle, /this\.folderMotionRequest\+\+/);
  assert.match(lifecycle, /this\.shelfMotionOpacity = 1; this\.shelfMotionX = 0; this\.shelfMotionScale = 1; this\.folderMotion = 'idle'/);
  assert.match(lifecycle, /clearTimeout\(this\.folderMotionTimer\)/);
  assert.match(reset, /this\.shelfMotionOpacity = 1; this\.shelfMotionX = 0; this\.shelfMotionScale = 1; this\.folderMotion = 'idle'/);
  assert.match(backPress, /if \(this\.folderMotion !== 'idle'\) \{ return true; \}/, 'back during the zoom is swallowed instead of racing');
  assert.match(backPress, /if \(this\.activeRoot \|\| this\.activeGroup\) \{ this\.backToShelf\(\); return true; \}/);
  assert.match(openBook, /if \(book\.folderUri\) \{\s*this\.openFolderWithMotion\(book\);\s*return;\s*\}/);
  assert.match(openBook, /this\.folderMotion !== 'idle'/);
  assert.match(closeFolder, /this\.folderMotion = 'closing'/);
  assert.match(closeFolder, /this\.applyShelfSnapshot\('', '', snapshot\)/);
  // N155: leaving the folder is the exact reverse of the zoom: the current
  // folder page scales back to the folder card instead of fading/sliding out.
  const closeStartAt = closeFolder.indexOf('this.shelfMotionScale = SHELF_FOLDER_ZOOM_START');
  const closeLoadAt = closeFolder.indexOf("await this.loadShelfSnapshot('')");
  const closeApplyAt = closeFolder.indexOf("this.applyShelfSnapshot('', '', snapshot)");
  const closeResetAt = closeFolder.indexOf('this.resetShelfMotion();', closeApplyAt);
  assert.ok(closeStartAt >= 0 && closeLoadAt > closeStartAt && closeApplyAt > closeLoadAt && closeResetAt > closeApplyAt, 'close must begin shrinking immediately, load the root in parallel, swap at rest, then reset');
  assert.match(closeFolder, /const startedAt: number = Date\.now\(\)/);
  assert.match(closeFolder, /const remaining: number = Math\.max\(0, SHELF_FOLDER_ZOOM_MS - \(Date\.now\(\) - startedAt\)\)/);
  assert.match(closeFolder, /if \(remaining > 0\) \{ await this\.waitForShelfMotion\(remaining\); \}/);
  assert.match(closeFolder, /duration: SHELF_FOLDER_ZOOM_MS, curve: Curve\.FastOutSlowIn/);
  assert.match(closeFolder, /this\.shelfMotionScale = SHELF_FOLDER_ZOOM_START/);
  assert.doesNotMatch(closeFolder, /SHELF_FOLDER_EXIT_MS|SHELF_FOLDER_ENTER_MS|shelfFolderExitShift|shelfFolderEnterShift|startShelfEnter|shelfMotionOpacity = 0/, 'return uses reverse zoom rather than the old fade/slide handoff');
  assert.equal((closeFolder.match(/request !== this\.folderMotionRequest/g) || []).length, 2, 'stale close timers cannot write state after a newer navigation');
  assert.match(index, /private backToShelf\(\): void \{ this\.closeFolderWithMotion\(\); \}/);

  assert.ok(root.length > 0, 'the root reading dock and embedded sheet host remain in place');
  assert.match(root, /Stack\(\{ alignContent: Alignment\.BottomEnd \}\) \{\n      Column\(\) \{\n/, 'the root Column and overlay dock share one BottomEnd Stack');
  assert.match(root, /\.bindSheet\(\$\$this\.sortSheet[^\n]*\n\s+if \(!this\.showingFolder\(\) && !this\.managing && !this\.searching && this\.recent\.length > 0\) \{ this\.readingDock\(\) \}\n\s+\}\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(this\.tv\(\)\.bg\)/, 'the 52vp dock overlays the root Column at the Stack end instead of taking Column flow space');
  assert.match(index, /\.backgroundColor\(this\.tv\(\)\.bg\)\s*\.opacity\(this\.shelfMotionOpacity\)\s*\.translate\(\{ x: this\.shelfMotionX \}\)\s*\.scale\(\{ x: this\.shelfMotionScale, y: this\.shelfMotionScale, centerX: this\.shelfMotionOriginX, centerY: this\.shelfMotionOriginY \}\)/);
  assert.match(index, /\.bindSheet\(\$\$this\.sortSheet/);
});

test('N120: shelf/folder management, search, groups and stable entry ids are preserved alongside the zoom', () => {
  for (const id of ['shelfBack', 'shelfSearch', 'shelfMenu', 'shelfQuery', 'shelfSort', 'shelfManage', 'shelfReadingRecords', 'shelfBatchShare', 'shelfBatchGroup', 'shelfBatchExport', 'shelfBatchDelete', 'shelfSelectAll', 'shelfBatchCount', 'shelfBatchCancel', 'folderRename', 'folderDelete', 'folderSelectionBar', 'groupNameInput', 'groupCreate', 'groupChoice_']) {
    assert.ok(index.includes("'" + id), 'missing stable shelf id: ' + id);
  }
  assert.ok(!index.includes("id('shelfRemoveSelected')"), 'N155 removes the top batch-remove button; moving stays in shelfBatchBar');
  assert.equal((index.match(/\.bindContextMenu\(this\.bookMenu\(book\), ResponseType\.RightClick\)/g) || []).length, 4, 'menu bindings on ordinary and folder cards stay intact');
  assert.match(index, /@Builder recentShelf\(\)/);
  assert.match(index, /@Builder readingDock\(\)/);
  assert.match(index, /@Builder groupPickerPage\(\)/);
  assert.match(index, /private recentPlacement\(index: number\)/);
  assert.ok((index.match(/await this\.reload\(\)/g) || []).length >= 6, 'ordinary refresh still uses reload()');
});
