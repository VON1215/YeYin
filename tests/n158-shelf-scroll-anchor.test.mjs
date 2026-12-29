import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const index = fs.readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');

test('N158: both root shelf layouts bind their scroller and report their first visible row', () => {
  assert.match(index, /private gridScroller: Scroller = new Scroller\(\);/);
  assert.match(index, /private listScroller: Scroller = new Scroller\(\);/);
  assert.match(index, /List\(\{ space: SHELF_LIST_SPACE, scroller: this\.listScroller \}\)/);
  assert.match(index, /Grid\(this\.gridScroller\)/);
  assert.equal((index.match(/\.onScrollIndex\(\(start: number\) => \{ this\.rememberRootScroll\(start\); \}\)/g) || []).length, 2);
  assert.match(index, /private rootScroller\(\): Scroller \{[\s\S]*?shelfModeUsesList\(this\.shelfType\) \? this\.listScroller : this\.gridScroller/);
});

test('N158: root scroll is remembered only outside folder/search/manage and anchored by stable book id', () => {
  const remember = index.slice(index.indexOf('private rememberRootScroll('), index.indexOf('private captureRootScroll('));
  assert.match(remember, /if \(this\.showingFolder\(\) \|\| this\.managing \|\| this\.searching\) \{ return; \}/);
  assert.match(remember, /this\.source\.getData\(index\)/);
  assert.match(remember, /this\.rootFirstIndex = index;/);
  assert.match(remember, /this\.rootFirstId = firstId;/);
  assert.match(index, /const offset = this\.rootScroller\(\)\.currentOffset\(\);/);
  assert.match(index, /this\.rootScrollAnchor = \{ yOffset: yOffset, firstIndex: start, firstId: firstId, shelfType: this\.shelfType \};/);
});

test('N158: folder entry captures the root anchor before loading and folder return restores it after root is applied', () => {
  const open = index.slice(index.indexOf('private async openFolderWithMotion('), index.indexOf('private async closeFolderWithMotion('));
  const close = index.slice(index.indexOf('private async closeFolderWithMotion('), index.indexOf('private incomingChanged('));
  assert.ok(open.indexOf('this.captureRootScroll();') >= 0);
  assert.ok(open.indexOf('this.captureRootScroll();') < open.indexOf('this.loadShelfSnapshot('));
  assert.ok(close.indexOf("this.applyShelfSnapshot('', '', snapshot)") < close.indexOf('this.restoreRootScroll();'));
  assert.ok(close.indexOf('this.resetShelfMotion();') < close.indexOf('this.restoreRootScroll();'));
  assert.match(index, /setTimeout\(\(\) => \{[\s\S]*?this\.rootScroller\(\)\.scrollTo\(\{ xOffset: 0, yOffset: anchor\.yOffset \}\)[\s\S]*?scrollToIndex\(index, false\)[\s\S]*?\}, 120\);/);
});

test('N158: returning starts the inverse zoom before awaiting the root scan and applies at rest', () => {
  const close = index.slice(index.indexOf('private async closeFolderWithMotion('), index.indexOf('private incomingChanged('));
  const start = close.indexOf('this.shelfMotionScale = SHELF_FOLDER_ZOOM_START');
  const load = close.indexOf("await this.loadShelfSnapshot('')");
  const wait = close.indexOf('await this.waitForShelfMotion(remaining)');
  const apply = close.indexOf("this.applyShelfSnapshot('', '', snapshot)");
  assert.ok(start >= 0 && start < load && load < wait && wait < apply);
  assert.match(close, /const startedAt: number = Date\.now\(\);/);
  assert.match(close, /const remaining: number = Math\.max\(0, SHELF_FOLDER_ZOOM_MS - \(Date\.now\(\) - startedAt\)\);/);
});
