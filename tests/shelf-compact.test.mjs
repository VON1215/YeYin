// N73-A: shelf-only compact rhythm, touch targets and AA secondary ink.
// Pure tokens + source wiring; no device or native build is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SHELF_PAGE_GUTTER, SHELF_SECTION_GAP, SHELF_CHIP_GAP, SHELF_MIN_TOUCH, SHELF_CONTROL_SIZE,
  SHELF_CTA_HEIGHT, SHELF_BATCH_ACTION_HEIGHT, SHELF_INPUT_HEIGHT,
  SHELF_SHEET_PADDING, SHELF_SHEET_PADDING_BOTTOM, SHELF_SHEET_GAP,
  SHELF_CARD_RADIUS, SHELF_INSET_RADIUS,
  SHELF_LIST_COVER_WIDTH, SHELF_LIST_ROW_PADDING_Y, SHELF_LIST_ROW_GAP, SHELF_LIST_SPACE,
  SHELF_GRID_COLUMN_GAP, SHELF_GRID_ROW_GAP, SHELF_GRID_TITLE_GAP, SHELF_HEADER_PADDING_Y,
  SHELF_DOCK_CIRCLE_SIZE, SHELF_DOCK_CIRCLE_GAP, SHELF_DOCK_ICON_SIZE,
  SHELF_DOCK_PADDING_TOP, SHELF_DOCK_PADDING_BOTTOM, SHELF_RECENT_PADDING_TOP, SHELF_RECENT_PADDING_BOTTOM,
  SHELF_RECENT_STACK_EXTRA,
  shelfGridCardWidth
} from '../entry/src/main/ets/service/ShelfRhythm.ts';
import { APP_THEME_KEYS, appThemeFor } from '../entry/src/main/ets/model/AppTheme.ts';
import {
  shelfGridGap, shelfGridRowGap, shelfGridGutter, shelfGridTitleGap
} from '../entry/src/main/ets/service/ShelfModes.ts';

const index = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function slice(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, 'missing start marker: ' + startMarker);
  const end = source.indexOf(endMarker, start);
  assert.ok(end > start, 'missing end marker: ' + endMarker);
  return source.slice(start, end);
}

const buildAt = index.indexOf('  build() {');
assert.ok(buildAt > 0, 'Index.build() must exist');
const headerStart = index.indexOf('      if (!this.managing) {', buildAt);
const manageStart = index.indexOf('      } else {\n        Row() {', headerStart);
assert.ok(manageStart > headerStart, 'management header must replace the normal header row');
const searchStart = index.indexOf('      if (this.searching) {', manageStart);
const busyStart = index.indexOf('      if (this.busy || this.status) {', searchStart);
const listStart = index.indexOf('      } else if (shelfModeUsesList(this.shelfType)) {', buildAt);
 const gridStart = index.indexOf('        Grid(this.gridScroller) {', buildAt);
const folderBarStart = index.indexOf('      if (this.showsFolderActions()) {', gridStart);
const batchBarStart = index.indexOf('      if (this.managing && this.selected.length > 0 && !this.showsFolderActions()) {', folderBarStart);
const dockStart = index.indexOf('      if (!this.showingFolder() && !this.managing && !this.searching && this.recent.length > 0) { this.readingDock() }', batchBarStart);

const headerBlock = index.slice(headerStart, manageStart);
const manageBlock = index.slice(manageStart, searchStart);
const searchBlock = index.slice(searchStart, busyStart);
const listBranch = index.slice(listStart, gridStart);
const folderBarBlock = index.slice(folderBarStart, batchBarStart);
const batchBarBlock = index.slice(batchBarStart, dockStart);
const panelBlock = slice(index, '  @Builder sortPanel() {', '  private toast(message: string): void');
const dockBlock = slice(index, '  @Builder readingDock() {', '  @Builder miniCover(book: Book) {');
const listBlock = slice(index, '  @Builder listBook(book: Book) {', '  @Builder folderListBook(book: Book) {');
const folderListBlock = slice(index, '  @Builder folderListBook(book: Book) {', '  @Builder folderGridBook(book: Book) {');
const folderGridBlock = slice(index, '  @Builder folderGridBook(book: Book) {', '  private recentPlacement(');
 const gridBuildBlock = slice(index, '        Grid(this.gridScroller) {', '.columnsTemplate(');
const recentBlock = slice(index, '  @Builder recentShelf() {', '  build() {');

function luminance(hex) {
  const channels = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('N73 rhythm tokens are shared, tighter, and keep 44vp+ independent targets', () => {
  assert.equal(SHELF_PAGE_GUTTER, 24);
  assert.equal(SHELF_SECTION_GAP, 12);
  assert.equal(SHELF_CHIP_GAP, 8);
  assert.ok(SHELF_MIN_TOUCH >= 44);
  assert.equal(SHELF_CONTROL_SIZE, 44);
  assert.equal(SHELF_BATCH_ACTION_HEIGHT, 44);
  assert.equal(SHELF_CTA_HEIGHT, 48);
  assert.equal(SHELF_INPUT_HEIGHT, 48);
  assert.equal(SHELF_SHEET_PADDING, 16);
  assert.equal(SHELF_SHEET_PADDING_BOTTOM, 20);
  assert.ok(SHELF_SHEET_PADDING < 22, 'sheets must be tighter than the old 22vp padding');
  assert.equal(SHELF_SHEET_GAP, 12);
  assert.equal(SHELF_CARD_RADIUS, 16);
  assert.equal(SHELF_INSET_RADIUS, 12);
  assert.equal(SHELF_LIST_COVER_WIDTH, 58);
  assert.equal(SHELF_LIST_ROW_PADDING_Y, 8);
  assert.equal(SHELF_LIST_ROW_GAP, 12);
  assert.equal(SHELF_LIST_SPACE, 12);
  assert.equal(SHELF_GRID_COLUMN_GAP, 24);
  assert.equal(SHELF_GRID_ROW_GAP, 16);
  assert.equal(SHELF_GRID_TITLE_GAP, 8);
  assert.equal(SHELF_HEADER_PADDING_Y, 16);
  // ShelfModes (pure, no imports) must agree with the shared Index rhythm.
  assert.equal(shelfGridGap('classic'), SHELF_GRID_COLUMN_GAP);
  assert.equal(shelfGridGap('simple'), SHELF_GRID_COLUMN_GAP);
  assert.equal(shelfGridGutter('classic'), SHELF_PAGE_GUTTER);
  assert.equal(shelfGridRowGap('classic'), SHELF_GRID_ROW_GAP);
  assert.equal(shelfGridRowGap('simple'), SHELF_GRID_ROW_GAP);
  assert.equal(shelfGridRowGap('compact'), SHELF_GRID_ROW_GAP);
  assert.equal(shelfGridTitleGap('classic'), SHELF_GRID_TITLE_GAP);
  assert.equal(shelfGridTitleGap('simple'), SHELF_GRID_TITLE_GAP);
  assert.equal(shelfGridTitleGap('compact'), 6);
});

test('N73 grid cards fit 360vp and 320vp without shrinking title type', () => {
  // 360vp classic: 24 gutter + 24 column gap -> 88vp cards (inside the plan's 84-90 window).
  assert.equal(shelfGridCardWidth(360, 3, shelfGridGutter('classic'), shelfGridGap('classic')), 88);
  assert.ok(shelfGridCardWidth(360, 3, shelfGridGutter('classic'), shelfGridGap('classic')) >= 84);
  assert.ok(shelfGridCardWidth(360, 3, shelfGridGutter('classic'), shelfGridGap('classic')) <= 90);
  // 360vp compact: 20 gutter + 14 column gap -> 69.5vp cards (denser than classic).
  assert.equal(shelfGridCardWidth(360, 4, shelfGridGutter('compact'), shelfGridGap('compact')), 69.5);
  // 320vp: both grids remain positive and inside the viewport; compact stays denser.
  const classic320 = shelfGridCardWidth(320, 3, shelfGridGutter('classic'), shelfGridGap('classic'));
  const compact320 = shelfGridCardWidth(320, 4, shelfGridGutter('compact'), shelfGridGap('compact'));
  assert.ok(classic320 > 70 && classic320 < 80, 'classic 320vp card width: ' + classic320);
  assert.equal(compact320, 59.5);
  assert.ok(compact320 < classic320);
  // Old 32vp column gap no longer fits the tighter rhythm; pure helper never returns negative.
  assert.ok(shelfGridColumnGapFor('classic') < 32);
  assert.equal(shelfGridCardWidth(50, 4, 24, 24), 0);
  assert.equal(shelfGridCardWidth(360, 0, 24, 24), 0);
  assert.equal(shelfGridCardWidth(360, 2.5, 24, 24), 0);
  assert.equal(shelfGridCardWidth(Number.NaN, 3, 24, 24), 0);
});

function shelfGridColumnGapFor(mode) {
  return shelfGridGap(mode);
}

test('N73 header, search and management row align on the 24vp gutter with 44vp targets', () => {
  assert.ok(headerBlock.includes('if (!this.managing) {'), 'normal header is rendered only outside management mode');
  assert.ok(manageBlock.includes('} else {'), 'management mode replaces the entire normal header');
  assert.ok(!headerBlock.includes("id('shelfBatchCancel')") && !headerBlock.includes("id('shelfBatchCount')"), 'batch controls do not share the normal title row');
  assert.ok(headerBlock.includes('.padding({ top: SHELF_HEADER_PADDING_Y, bottom: SHELF_HEADER_PADDING_Y, left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER })'));
  for (const id of ['shelfBack', 'shelfSearch', 'shelfMenu']) {
    assert.match(headerBlock, new RegExp("\\.id\\('" + id + "'\\)\\.width\\(SHELF_CONTROL_SIZE\\)\\.height\\(SHELF_CONTROL_SIZE\\)"));
  }
  const headerActionsAt = headerBlock.indexOf('if (!this.showingFolder()) {');
  assert.ok(headerActionsAt > headerBlock.indexOf("Text(this.showingFolder() ? this.rootTitle : '书架')"), 'root actions are guarded after the title');
  const headerActions = headerBlock.slice(headerActionsAt);
  assert.ok(headerActions.includes("id('shelfSearch')") && headerActions.includes("id('shelfMenu')"), 'opening a folder hides search and menu');
  assert.ok(!headerBlock.includes('width(46)') && !headerBlock.includes('width(40)'), 'old 40/46 header targets are gone');
  assert.match(headerBlock, /fontSize\(this\.showingFolder\(\) \? 23 : 30\)/, 'title hierarchy is unchanged for both real and book folders');
  // Search field lives inside the padded Row: no 88% + margin overflow at 320/360vp.
  assert.match(searchBlock, /Row\(\) \{\s*TextInput\(/);
  assert.match(searchBlock, /id\('shelfQuery'\)\.layoutWeight\(1\)\.height\(SHELF_CONTROL_SIZE\)/);
  assert.ok(searchBlock.includes('.padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, bottom: SHELF_SECTION_GAP })'));
  assert.ok(!index.includes("width('88%').onChange"), 'old overflowing search width is removed');
  assert.ok(!searchBlock.includes(".margin({ left: 24, right: 24"));
  // N155 management header: cancel + 已选 N 本 + select-all only, 44vp targets on the same gutter.
  assert.ok(!index.includes("id('shelfRemoveSelected')"), 'top removal button is gone; moving lives in the bottom batch bar');
  assert.ok(!manageBlock.includes('rootTitle') && !manageBlock.includes("Text('书架')"), 'the shelf/folder title row is hidden while managing');
  for (const id of ['shelfSelectAll', 'shelfBatchCancel']) {
    assert.match(manageBlock, new RegExp("id\\('" + id + "'\\)[^\\n]*\\.height\\(SHELF_CONTROL_SIZE\\)"));
  }
  assert.match(manageBlock, /id\('shelfSelectAll'\)[^\n]*\.width\(88\)\.height\(SHELF_CONTROL_SIZE\)\.fontSize\(13\)\.fontColor\(this\.tv\(\)\.accent\)\.backgroundColor\(this\.tv\(\)\.accentSoft\)\.padding\(\{ left: 0, right: 0 \}\)/);
  assert.match(manageBlock, /id\('shelfBatchCancel'\)[^\n]*\.width\(88\)\.height\(SHELF_CONTROL_SIZE\)\.fontSize\(13\)\.fontColor\(this\.tv\(\)\.accent\)\.backgroundColor\(this\.tv\(\)\.accentSoft\)\.padding\(\{ left: 0, right: 0 \}\)/);
  assert.equal((manageBlock.match(/backgroundColor\(this\.tv\(\)\./g) || []).length, 2, 'select-all and cancel are the only filled controls in the management header');
  assert.ok(!/#2f5dff|#0a59f7|#007dff/i.test(manageBlock), 'no system-default bright blue fill remains in the management row');
  assert.ok(manageBlock.includes("Text('已选 ' + this.selected.length + ' 本').id('shelfBatchCount').layoutWeight(1).fontSize(18).fontWeight(FontWeight.Bold)"), 'count reads 已选 N 本 as the single centred title');
  assert.ok(manageBlock.includes("Button(this.allVisibleSelected() ? '取消全选' : '全选').id('shelfSelectAll')"), 'right action toggles the select-all label');
  assert.ok(manageBlock.includes('.padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, top: SHELF_HEADER_PADDING_Y, bottom: SHELF_SECTION_GAP })'));
  // N148: old group filter chips are gone; saved groups now appear as virtual book-folder cards on the root shelf.
  assert.ok(!index.includes("id('shelfGroup_all')") && !index.includes('shelfGroup_'), 'no top group filter chips remain');
  assert.ok(!index.includes('chooseGroupFilter'), 'no group filter picker remains');
  assert.ok(!index.includes('height(34)'), 'old 34vp group chips are gone');
});

test('N116 circular dock keeps recent reading and removes the shelf listening circle', () => {
  assert.equal(SHELF_DOCK_CIRCLE_SIZE, 52);
  assert.equal(SHELF_DOCK_CIRCLE_GAP, 10);
  assert.equal(SHELF_DOCK_ICON_SIZE, 22);
  assert.equal(SHELF_DOCK_PADDING_TOP, 6);
  assert.equal(SHELF_DOCK_PADDING_BOTTOM, 12);
  assert.ok(SHELF_DOCK_CIRCLE_SIZE >= SHELF_MIN_TOUCH, 'circular dock targets stay at least 44vp');
  assert.equal(SHELF_RECENT_STACK_EXTRA, 24, 'recent stack cover/overlap geometry must stay intact');
  assert.ok(recentBlock.includes('width(this.recentPlacement(index).width)'));
  assert.ok(recentBlock.includes('translate({ x: this.recentPlacement(index).x, y: -8 })'));
  assert.ok(recentBlock.includes('height((this.recent.length ? this.recentPlacement(0).width : 0) / 0.69 + SHELF_RECENT_STACK_EXTRA)'));
  assert.ok(recentBlock.includes(".padding({ top: SHELF_RECENT_PADDING_TOP, bottom: SHELF_RECENT_PADDING_BOTTOM })"));
  assert.ok(SHELF_RECENT_PADDING_TOP + SHELF_RECENT_PADDING_BOTTOM < 6 + 36, 'recent whitespace is tighter than 6+36vp');

  assert.ok(dockBlock.includes('Row() {'));
  assert.ok(!dockBlock.includes('Column({ space: SHELF_DOCK_CIRCLE_GAP })'), 'the listening circle is no longer stacked above recent reading');
  assert.ok(!/shelfPlayer|dockBook|dockIsPlaying|onDockPlayerTap|Speech\./.test(dockBlock), 'the dock no longer owns listening state');
  assert.ok(dockBlock.includes(".id('shelfRecentReading')"), 'the recent-reading circle keeps its stable id');
  assert.ok(dockBlock.includes("AppIcon({ name: 'book-open', iconSize: SHELF_DOCK_ICON_SIZE })"));
  assert.equal((dockBlock.match(/\.width\(SHELF_DOCK_CIRCLE_SIZE\)\.height\(SHELF_DOCK_CIRCLE_SIZE\)/g) || []).length, 1, 'only the recent-reading circle remains');
  assert.match(dockBlock, /\.id\('shelfRecentReading'\)[\s\S]*?\.onClick\(\(\) => \{ this\.openRecent\(\); \}\)/);
  assert.ok(dockBlock.includes(".id('shelfReadingDock').padding({ right: SHELF_PAGE_GUTTER, bottom: SHELF_DOCK_PADDING_BOTTOM }).alignItems(VerticalAlign.Center)"), 'dock only reserves right/bottom inset as an overlay');
  assert.ok(!dockBlock.includes('SHELF_DOCK_PADDING_TOP') && !dockBlock.includes(".width('100%')") && !dockBlock.includes('justifyContent'), 'dock no longer occupies a full-width row in the Column flow');
  assert.ok(!/shelfPlayerTitle|shelfPlayerStatus|\bText\(/.test(dockBlock), 'no text block remains in the recent dock');
  assert.ok(!dockBlock.includes('width(38)'), 'old 38vp toggle is gone');
  assert.ok(!dockBlock.includes('fontSize(11)'), 'dock/label ink moved from 11sp to 12sp');
  // N116: the root Column keeps its full height and the 52vp dock overlays the Grid at the Stack end.
  assert.match(index, /build\(\) \{\n    Stack\(\{ alignContent: Alignment\.BottomEnd \}\) \{\n      Column\(\) \{/);
  const rootColumnEnd = index.indexOf('bindSheet($$this.sortSheet, this.sortPanel()', buildAt);
  const overlayDockAt = index.indexOf('if (!this.showingFolder() && !this.managing && !this.searching && this.recent.length > 0) { this.readingDock() }', rootColumnEnd);
  assert.ok(rootColumnEnd > buildAt && overlayDockAt > rootColumnEnd, 'dock is layered after the root Column inside the Stack, not in normal flow');
});

test('N73 list cards, grid title gaps and list spacing share the same rhythm', () => {
  for (const block of [listBlock, folderListBlock]) {
    assert.ok(block.includes('Row({ space: SHELF_LIST_ROW_GAP })'));
    assert.ok(block.includes('.width(SHELF_LIST_COVER_WIDTH)'));
    assert.ok(block.includes('.padding({ left: 12, right: 14, top: SHELF_LIST_ROW_PADDING_Y, bottom: SHELF_LIST_ROW_PADDING_Y })'));
    assert.ok(block.includes('.borderRadius(SHELF_CARD_RADIUS)'));
    assert.ok(!block.includes('fontSize(11)'), 'author/progress rows are 12sp or larger');
  }
  assert.ok(listBlock.includes(".fontColor(this.tv().muted)"));
  assert.ok(folderListBlock.includes(".fontColor(this.tv().muted)"));
  assert.ok(listBranch.includes('List({ space: SHELF_LIST_SPACE, scroller: this.listScroller })'));
  assert.ok(listBranch.includes('.padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, bottom: 24 })'));
  for (const block of [folderGridBlock, gridBuildBlock]) {
    assert.ok(block.includes('Column({ space: shelfGridTitleGap(this.shelfType) })'), 'all grid cards share the same title gap');
    assert.ok(!block.includes("this.shelfType === 'compact' ? 6 : 9"));
  }
  assert.ok(index.includes(".id('recentBookStack').width('100%').height((this.recent.length ? this.recentPlacement(0).width : 0) / 0.69 + SHELF_RECENT_STACK_EXTRA)"));
});

test('N73 batch and folder bars keep 44vp buttons on the shared gutter', () => {
  for (const id of ['shelfBatchShare', 'shelfBatchGroup', 'shelfBatchExport', 'shelfBatchDelete']) {
    assert.match(batchBarBlock, new RegExp("id\\('" + id + "'\\)\\.layoutWeight\\(1\\)\\.height\\(SHELF_BATCH_ACTION_HEIGHT\\)"));
  }
  assert.ok(batchBarBlock.includes('Row({ space: SHELF_CHIP_GAP })'));
  assert.ok(batchBarBlock.includes('.padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, top: 8, bottom: 12 })'));
  assert.ok(!batchBarBlock.includes('height(42)'), 'old 42vp batch buttons are gone');
  for (const id of ['folderRename', 'folderDelete']) {
    assert.match(folderBarBlock, new RegExp("id\\('" + id + "'\\)\\.height\\(SHELF_BATCH_ACTION_HEIGHT\\)"));
  }
  assert.ok(folderBarBlock.includes('Row({ space: SHELF_CHIP_GAP })'));
  assert.ok(folderBarBlock.includes('.padding({ left: SHELF_PAGE_GUTTER, right: SHELF_PAGE_GUTTER, top: 8, bottom: 12 })'));
  assert.ok(!folderBarBlock.includes('height(40)'));
  // Existing functional rows/actions are untouched by the visual-only rhythm change.
  assert.ok(index.includes('bindSheet($$this.sortSheet, this.sortPanel(), { height: 370'));
  assert.ok(index.includes(".bindContextMenu(this.bookMenu(book), ResponseType.RightClick)"));
  assert.equal((index.match(/LongPressGesture\(\{ repeat: false, duration: 500 \}\)/g) || []).length, 4, 'four shelf long-presses; the dock no longer opens Player');
});

test('N73 every shelf sheet shares padding, radii, 44vp closes and 48vp primary actions', () => {
  const padding = '.padding({ left: SHELF_SHEET_PADDING, right: SHELF_SHEET_PADDING, top: SHELF_SHEET_PADDING, bottom: SHELF_SHEET_PADDING_BOTTOM }).width(\'100%\').backgroundColor(this.tv().bg)';
  assert.equal(panelBlock.split(padding).length - 1, 6, 'sort, rename, delete, dissolve, group and export panels share one padding');
  assert.equal((panelBlock.match(/Column\(\{ space: SHELF_SHEET_GAP \}\)/g) || []).length, 6);
  assert.equal((panelBlock.match(/Row\(\{ space: SHELF_SHEET_GAP \}\)/g) || []).length, 5);
  assert.ok(!panelBlock.includes('padding(22)'), 'old 22vp sheet inset is gone');
  assert.equal((panelBlock.match(/\.width\(SHELF_CONTROL_SIZE\)\.height\(SHELF_CONTROL_SIZE\)/g) || []).length, 6, 'every sheet close/round control is 44vp');
  for (const id of ['folderRenameClose', 'batchDeleteClose', 'dissolveClose', 'groupClose', 'exportClose']) {
    assert.match(panelBlock, new RegExp("id\\('" + id + "'\\)\\.width\\(SHELF_CONTROL_SIZE\\)\\.height\\(SHELF_CONTROL_SIZE\\)"));
  }
  assert.equal((panelBlock.match(/height\(SHELF_CTA_HEIGHT\)/g) || []).length, 11, 'cancel + confirm on the five action sheets plus the leave-folder CTA are 48vp');
  assert.equal((panelBlock.match(/height\(SHELF_INPUT_HEIGHT\)/g) || []).length, 2, 'rename/group inputs are 48vp');
  assert.equal((panelBlock.match(/borderRadius\(SHELF_INSET_RADIUS\)/g) || []).length, 5, 'option rows/inputs share the 12vp inset radius');
  assert.ok(panelBlock.includes(".id('groupChoice_' + group.id).width('100%')"), 'group targets are preview cards and keep their stable ids');
  assert.ok(panelBlock.includes(".id('groupCreateCard').width('100%')"), 'new group target shares the preview card width');
  assert.ok(panelBlock.includes(".id('exportChooseDir').width('100%').height(SHELF_CONTROL_SIZE)"));
  assert.ok(panelBlock.includes(".id('batchDeleteConfirm').layoutWeight(1).height(SHELF_CTA_HEIGHT).fontSize(15)"));
  assert.ok(!panelBlock.includes('width(36)') && !panelBlock.includes('height(40)') && !panelBlock.includes('height(44)') && !panelBlock.includes('height(48)'));
});

test('N73 shelf secondary ink follows theme tokens and clears WCAG AA on every background', () => {
  assert.equal(APP_THEME_KEYS.length, 17);
  for (const key of APP_THEME_KEYS) {
    const t = appThemeFor(key);
    for (const surface of [t.bg, t.surface, t.surfaceAlt, t.field, t.accentSoft, t.dangerSoft]) {
      assert.ok(contrast(t.muted, surface) >= 4.5, key + ' muted on ' + surface + ': ' + contrast(t.muted, surface));
    }
  }
  for (const oldInk of ['#7e857d', '#8a9087', '#8d9388', '#6e7d6c', '#647064']) {
    assert.ok(!index.includes(oldInk), 'legacy low-contrast ink still in Index: ' + oldInk);
  }
  assert.ok(!/\.fontSize\(11\)/.test(index), 'no shelf text dropped below 12sp');
  assert.ok(!index.includes('SHELF_TEXT_SECONDARY') && !index.includes('SHELF_TEXT_META') && !index.includes('SHELF_TEXT_PROGRESS'));
  assert.ok(index.includes('.fontColor(this.tv().muted)'));
});
