import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  SHELF_DOCK_CIRCLE_GAP,
  SHELF_DOCK_CIRCLE_SIZE,
  SHELF_DOCK_ICON_SIZE,
  SHELF_DOCK_PADDING_BOTTOM,
  SHELF_DOCK_PADDING_TOP,
  SHELF_MIN_TOUCH,
} from '../entry/src/main/ets/service/ShelfRhythm.ts';
import {
  SHELF_FOLDER_ENTER_MS,
  SHELF_FOLDER_EXIT_MS,
  SHELF_FOLDER_MOTION_MS,
  SHELF_FOLDER_SHIFT,
  SHELF_FOLDER_ZOOM_MS,
  SHELF_FOLDER_ZOOM_START,
  shelfFolderEnterShift,
  shelfFolderExitShift,
  shelfFolderZoomOrigin,
} from '../entry/src/main/ets/service/ShelfFolderMotion.ts';
import { isDefaultTxtCover } from '../entry/src/main/ets/model/TxtCovers.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('entry/src/main/ets/pages/Index.ets');
const index = source.replace(/\r\n/g, '\n');
const rhythm = read('entry/src/main/ets/service/ShelfRhythm.ts');

const between = (text, startMarker, endMarker) => {
  const start = text.indexOf(startMarker);
  assert.ok(start >= 0, 'missing start marker: ' + startMarker);
  const end = text.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, 'missing end marker: ' + endMarker + ' after ' + startMarker);
  return text.slice(start, end);
};

test('N85/N120: legacy slide helpers remain importable; folder opening/return use the bounded inverse zoom', () => {
  assert.equal(SHELF_FOLDER_EXIT_MS, 120);
  assert.equal(SHELF_FOLDER_ENTER_MS, 200);
  assert.equal(SHELF_FOLDER_MOTION_MS, SHELF_FOLDER_EXIT_MS + SHELF_FOLDER_ENTER_MS);
  assert.equal(SHELF_FOLDER_SHIFT, 10);
  assert.ok(SHELF_FOLDER_EXIT_MS > 0 && SHELF_FOLDER_ENTER_MS > SHELF_FOLDER_EXIT_MS);
  assert.equal(shelfFolderExitShift('folder'), -10);
  assert.equal(shelfFolderEnterShift('folder'), 10);
  assert.equal(shelfFolderExitShift('shelf'), 10);
  assert.equal(shelfFolderEnterShift('shelf'), -10);
  assert.equal(SHELF_FOLDER_ZOOM_MS, 260);
  assert.ok(SHELF_FOLDER_ZOOM_MS > SHELF_FOLDER_EXIT_MS);
  assert.equal(SHELF_FOLDER_ZOOM_START, 0.24);
  assert.ok(SHELF_FOLDER_ZOOM_START > 0 && SHELF_FOLDER_ZOOM_START < 1);
  assert.deepEqual(shelfFolderZoomOrigin(200, 500, 90, 140), { x: 245, y: 570 });
  assert.deepEqual(shelfFolderZoomOrigin(Number.NaN, -1, 0, -3), { x: 0, y: 0 });
});

test('N120/N155: folder open and return are inverse zoom transitions without fading to a blank frame', () => {
  const openFolder = between(index, '  private async openFolderWithMotion(', '  private async closeFolderWithMotion(');
  const closeFolder = between(index, '  private async closeFolderWithMotion(', '  private incomingChanged(');
  const startEnter = between(index, '  private startShelfEnter(', '  private startShelfZoom(');
  const startZoom = between(index, '  private startShelfZoom(', '  private async openFolderWithMotion(');
  const back = between(index, '  private backToShelf(): void {', '  private waitForShelfMotion(');
  const openBook = between(index, '  private open(book: Book): void {', '  private openRecent(): void {');
  const lifecycle = between(index, '  aboutToDisappear(): void {', '  private async readShelfMode(): Promise<string> {');
  const backPress = between(index, '  onBackPress(): boolean {', '  private backToShelf(): void {');
  const folderList = between(index, '  @Builder folderListBook(book: Book) {', '  @Builder folderGridBook(book: Book) {');
  const folderGrid = between(index, '  @Builder folderGridBook(book: Book) {', '  private recentPlacement(index: number)');
  const rootAt = index.indexOf('  build() {');
  assert.ok(rootAt > 0, 'Index.build() exists');
  const root = index.slice(rootAt);

  assert.match(back, /this\.closeFolderWithMotion\(\)/);
  assert.match(openBook, /this\.openFolderWithMotion\(book\)/);
  assert.match(openBook, /if \(book\.folderUri\) \{\s*this\.openFolderWithMotion\(book\);\s*return;\s*\}/);
  assert.match(backPress, /if \(this\.folderMotion !== 'idle'\) \{ return true; \}/);

  // Open: keep the current shelf visible while its snapshot loads, swap state,
  // then grow the destination page out of the tapped folder card. There is no
  // opacity-zero exit phase, so no blank frame is shown between pages.
  const openLoad = openFolder.indexOf("await this.loadShelfSnapshot(groupId ? '' : root)");
  const openApply = openFolder.indexOf('this.applyShelfSnapshot(root, book.title, snapshot)');
  const openZoomStart = openFolder.indexOf('this.shelfMotionScale = SHELF_FOLDER_ZOOM_START');
  const openZoom = openFolder.indexOf('this.startShelfZoom(request');
  assert.ok(openLoad >= 0 && openApply > openLoad && openZoomStart > openApply && openZoom > openZoomStart, 'open transition order must be load -> apply -> set zoom start -> zoom');
  assert.ok(openFolder.indexOf('const request = ++this.folderMotionRequest') > 0 && openFolder.indexOf('const request = ++this.folderMotionRequest') < openLoad, 'open captures its request before loading');
  assert.match(openFolder, /this\.folderAreas\.get\(book\.id\)/);
  assert.match(openFolder, /shelfFolderZoomOrigin\(area\.x, area\.y, area\.width, area\.height\)/);
  assert.match(openFolder, /shelfFolderZoomOrigin\(0, 0, 360, 560\)/);
  assert.match(openFolder, /this\.shelfMotionOriginX = origin\.x; this\.shelfMotionOriginY = origin\.y/);
  assert.doesNotMatch(openFolder, /shelfMotionOpacity = 0/, 'opening must never fade the shelf to an empty frame');
  assert.doesNotMatch(openFolder, /SHELF_FOLDER_EXIT_MS|shelfFolderExitShift|startShelfEnter|waitForShelfMotion/, 'opening must not run the old exit/fade handoff');
  assert.match(openFolder, /this\.folderMotion = 'opening'/);
  assert.match(openFolder, /this\.folderMotion = 'entering'/);
  assert.match(openFolder, /this\.syncFolder\(root\)/);
  assert.doesNotMatch(openFolder, /this\.cancelled/);
  assert.doesNotMatch(openFolder, /await this\.reload\(/);

  // N155: Return is the exact reverse of opening: preload the root snapshot,
  // shrink the current folder page back to the saved folder-card centre, then
  // swap to the resting root at full scale. No opacity fade or slide-out.
  const closeZoomStart = closeFolder.indexOf('this.shelfMotionScale = SHELF_FOLDER_ZOOM_START');
  const closeLoad = closeFolder.indexOf("await this.loadShelfSnapshot('')");
  const closeApply = closeFolder.indexOf("this.applyShelfSnapshot('', '', snapshot)");
  const closeReset = closeFolder.indexOf('this.resetShelfMotion();', closeApply);
  assert.ok(closeZoomStart >= 0 && closeLoad > closeZoomStart && closeApply > closeLoad && closeReset > closeApply, 'return starts shrinking immediately, loads root in parallel, then applies at rest and resets');
  assert.match(closeFolder, /duration: SHELF_FOLDER_ZOOM_MS, curve: Curve\.FastOutSlowIn/);
  assert.match(closeFolder, /this\.shelfMotionScale = SHELF_FOLDER_ZOOM_START/);
  assert.doesNotMatch(closeFolder, /SHELF_FOLDER_EXIT_MS|SHELF_FOLDER_ENTER_MS|shelfFolderExitShift|shelfFolderEnterShift|startShelfEnter|shelfMotionOpacity = 0/, 'return uses the inverse zoom rather than the old fade/slide handoff');
  assert.match(closeFolder, /const startedAt: number = Date\.now\(\)/);
  assert.match(closeFolder, /if \(remaining > 0\) \{ await this\.waitForShelfMotion\(remaining\); \}/);
  assert.equal((closeFolder.match(/request !== this\.folderMotionRequest/g) || []).length, 2, 'a stale close timer cannot write state after newer navigation');
  assert.match(closeFolder, /this\.folderMotion = 'closing'/);
  assert.doesNotMatch(closeFolder, /this\.cancelled/);
  assert.doesNotMatch(closeFolder, /await this\.reload\(/);

  // Enter animation only runs for the current request; stale timers cannot
  // unlock or write state after a newer navigation started.
  assert.match(startEnter, /SHELF_FOLDER_ENTER_MS, curve: Curve\.EaseOut/);
  assert.match(startEnter, /this\.shelfMotionOpacity = 1; this\.shelfMotionX = 0/);
  assert.match(startEnter, /this\.folderMotion = 'idle'/);
  assert.match(startEnter, /onDone\(\)/);
  assert.equal((startEnter.match(/request !== this\.folderMotionRequest/g) || []).length, 2);
  assert.doesNotMatch(startEnter, /this\.cancelled/);
  assert.match(startZoom, /SHELF_FOLDER_ZOOM_MS, curve: Curve\.FastOutSlowIn/);
  assert.match(startZoom, /this\.shelfMotionScale = 1/);
  assert.match(startZoom, /this\.folderMotion = 'idle'/);
  assert.match(startZoom, /onDone\(\)/);
  assert.equal((startZoom.match(/request !== this\.folderMotionRequest/g) || []).length, 2);
  assert.doesNotMatch(startZoom, /this\.cancelled/);
  assert.match(openFolder, /this\.folderMotion !== 'idle'/);
  assert.match(closeFolder, /this\.folderMotion !== 'idle'/);
  assert.match(closeFolder, /request !== this\.folderMotionRequest/);

  // A page that disappears mid-transition gets a clean, visible resting state.
  assert.match(lifecycle, /this\.folderMotionRequest\+\+/);
  assert.match(lifecycle, /this\.shelfMotionOpacity = 1; this\.shelfMotionX = 0; this\.shelfMotionScale = 1; this\.folderMotion = 'idle'/);
  assert.match(lifecycle, /clearTimeout\(this\.folderMotionTimer\)/);

  // Folder cards remember their window-space area (vp) for the scale anchor;
  // the full-page root scales around that point.
  assert.match(folderList, /\.onAreaChange\(\(_oldValue, newValue\) => \{ this\.rememberFolderArea\(book\.id, newValue\); \}\)/);
  assert.match(folderGrid, /\.onAreaChange\(\(_oldValue, newValue\) => \{ this\.rememberFolderArea\(book\.id, newValue\); \}\)/);
  assert.match(index, /private rememberFolderArea\(bookId: string, area: Area\): void \{/);
  assert.match(index, /this\.folderAreas\.set\(bookId, \{ x: x, y: y, width: width, height: height \}\)/);

  // Root surface carries the N85 fade/slide states plus the N120 scale/origin.
  assert.match(index, /\.backgroundColor\(this\.tv\(\)\.bg\)\s*\.opacity\(this\.shelfMotionOpacity\)\s*\.translate\(\{ x: this\.shelfMotionX \}\)\s*\.scale\(\{ x: this\.shelfMotionScale, y: this\.shelfMotionScale, centerX: this\.shelfMotionOriginX, centerY: this\.shelfMotionOriginY \}\)/);
  assert.match(root, /Stack\(\{ alignContent: Alignment\.BottomEnd \}\) \{\n      Column\(\) \{\n/, 'the root Column sits inside a BottomEnd Stack for the overlay dock');
  assert.match(root, /\.bindSheet\(\$\$this\.sortSheet[^\n]*\n\s+if \(!this\.showingFolder\(\) && !this\.managing && !this\.searching && this\.recent\.length > 0\) \{ this\.readingDock\(\) \}\n\s+\}\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(this\.tv\(\)\.bg\)/, 'the reading dock overlays the Grid from the Stack end');

  // Ordinary reload is still the path for imports, sorting and deletion.
  assert.match(index, /  private async reload\(\): Promise<void> \{/);
  assert.ok((index.match(/await this\.reload\(\)/g) || []).length >= 6, 'non-folder refresh paths stay on reload()');
});

test('N86: folder mini previews and opened TXT covers choose the same default light treatment', () => {
  assert.equal(isDefaultTxtCover('txt', '', ''), true);
  assert.equal(isDefaultTxtCover('txt', '', 'file:///folder'), false);
  assert.equal(isDefaultTxtCover('txt', '/cache/cover.png', ''), false);
  assert.equal(isDefaultTxtCover('epub', '', ''), false);

  const mini = between(index, '  @Builder miniCover(book: Book) {', '  @Builder folderCover(book: Book) {');
  const full = between(index, '  @Builder cover(book: Book) {', '  @Builder listBook(book: Book) {');
  const realAt = mini.indexOf('if (book.cover)');
  const txtAt = mini.indexOf("else if (isDefaultTxtCover(book.format, book.cover, book.folderUri))");
  const txtCoverAt = mini.indexOf('TxtCover({ title: book.title, bookId: book.id, compact: true, preview: true })');
  const blueAt = mini.indexOf("Image($r('app.media.book_cloth_blue'))");
  assert.ok(realAt >= 0 && txtAt > realAt && txtCoverAt > txtAt && blueAt > txtCoverAt, 'real cover, then light TXT cover, then blue fallback');
  assert.ok(mini.indexOf('folderImage_') < txtAt, 'real cover image stays first');
  assert.ok(mini.indexOf('folderImage_') >= 0 && mini.lastIndexOf('folderImage_') > txtCoverAt, 'legacy fallback keeps its folderImage_ id');
  assert.doesNotMatch(mini.slice(txtAt, blueAt), /book_cloth_blue|folderImage_/, 'light TXT branch must not use the old blue cloth');
  assert.match(mini, /hitTestBehavior\(HitTestMode\.None\)/);

  const fullTxtAt = full.indexOf("else if (isDefaultTxtCover(book.format, book.cover, book.folderUri))");
  assert.ok(fullTxtAt >= 0 && fullTxtAt < full.indexOf('else {', fullTxtAt), 'full cover keeps the same helper before fallback');
  assert.match(full, /isDefaultTxtCover\(book\.format, book\.cover, book\.folderUri\)\) \{ TxtCover\(\{ title: book\.title, bookId: book\.id \}\) \}/);
  assert.match(index, /TxtCover\(\{ title: book\.title, bookId: book\.id, compact: true, preview: true \}\)/);
  const txtCover = read('entry/src/main/ets/components/TxtCover.ets');
  assert.match(txtCover, /\.id\('txtCover_' \+ this\.bookId\)/);
  assert.match(txtCover, /txtCoverTone\(this\.title, this\.bookId\)/);
  assert.match(txtCover, /@Prop compact: boolean = false/);
  assert.match(txtCover, /@Prop preview: boolean = false/);

  const folderCover = between(index, '  @Builder folderCover(book: Book) {', '  @Builder cover(book: Book) {');
  assert.match(folderCover, /this\.miniCover\(book\.folderPreview\[row \* 2 \+ column\]\)/);
  assert.match(folderCover, /folderPreview_' \+ book\.id \+ '_' \+ \(row \* 2 \+ column\)/);
});

test('N86: real cover previews still win and the TXT mini branch is the only added fallback', () => {
  const mini = between(index, '  @Builder miniCover(book: Book) {', '  @Builder folderCover(book: Book) {');
  assert.equal((mini.match(/if \(book\.cover\)/g) || []).length, 1);
  assert.equal((mini.match(/isDefaultTxtCover/g) || []).length, 1);
  assert.equal((mini.match(/\bTxtCover\(/g) || []).length, 1);
  assert.equal((mini.match(/Image\(\$r\('app\.media\.book_cloth_blue'\)\)/g) || []).length, 1);
  assert.doesNotMatch(mini, /selectMark|shelfSelectMark_/);
});

test('N116: the shelf dock keeps only the 52vp recent-reading circle at the right edge', () => {
  assert.equal(SHELF_DOCK_CIRCLE_SIZE, 52);
  assert.equal(SHELF_DOCK_CIRCLE_GAP, 10);
  assert.equal(SHELF_DOCK_ICON_SIZE, 22);
  assert.equal(SHELF_DOCK_PADDING_TOP, 6);
  assert.equal(SHELF_DOCK_PADDING_BOTTOM, 12);
  assert.ok(SHELF_DOCK_CIRCLE_SIZE >= SHELF_MIN_TOUCH, '52vp stays above the 44vp touch minimum');
  assert.ok(SHELF_DOCK_ICON_SIZE * 2 < SHELF_DOCK_CIRCLE_SIZE, 'icon fits comfortably inside the circle');
  assert.ok(!/SHELF_DOCK_(GAP|HEIGHT|RADIUS)|SHELF_RECENT_WIDTH|SHELF_RECENT_HEIGHT/.test(read('entry/src/main/ets/service/ShelfRhythm.ts')));

  const dock = between(index, '  @Builder readingDock() {', '  @Builder miniCover(book: Book) {');
  assert.equal((dock.match(/Button\(\{ type: ButtonType\.Circle \}\)/g) || []).length, 1);
  assert.equal((dock.match(/\.width\(SHELF_DOCK_CIRCLE_SIZE\)\.height\(SHELF_DOCK_CIRCLE_SIZE\)/g) || []).length, 1, 'only the recent button remains');
  assert.doesNotMatch(dock, /shelfPlayerToggle|shelfPlayerCard|shelfPlayerTitle|shelfPlayerStatus|dockBook|dockIsPlaying|onDockPlayerTap/);
  assert.equal((dock.match(/\.id\('shelfRecentReading'\)/g) || []).length, 1);
  assert.doesNotMatch(dock, /shelfPlayerTitle|shelfPlayerStatus|\bText\(/);
  assert.doesNotMatch(dock, /Column\(\{ space: SHELF_DOCK_CIRCLE_GAP \}\)/);
  assert.match(dock, /AppIcon\(\{ name: 'book-open', iconSize: SHELF_DOCK_ICON_SIZE \}\)/);
  assert.doesNotMatch(dock, /LongPressGesture/);
  assert.match(dock, /\.id\('shelfRecentReading'\)[\s\S]*?\.onClick\(\(\) => \{ this\.openRecent\(\); \}\)/);
  assert.match(dock, /\.id\('shelfReadingDock'\)\.padding\(\{ right: SHELF_PAGE_GUTTER, bottom: SHELF_DOCK_PADDING_BOTTOM \}\)\.alignItems\(VerticalAlign\.Center\)/, 'the overlay dock keeps only right/bottom inset and its vertical alignment');
  assert.doesNotMatch(dock, /\.width\('100%'\)|SHELF_DOCK_PADDING_TOP|justifyContent/, 'the dock no longer occupies a full-width row in the Column flow');
});

test('N116: the shelf dock only opens recent reading while the Reader card owns listening controls', () => {
  assert.ok(!/shelfPlayer|dockBook|dockIsPlaying|dockIconName|onDockPlayerTap|togglePlayerFromShelf|openPlayer\(|attachSpeech|Speech\./.test(index), 'shelf no longer owns the listening state machine');
  assert.match(between(index, '  private open(book: Book): void {', '  private openRecent(): void {'), /getRouter\(\)\.pushUrl\(\{ url: 'pages\/Reader' \}\)/);
  assert.match(between(index, '  private openRecent(): void {', '  private async remove(book: Book): Promise<void> {'), /this\.open\(this\.recent\[0\]\)/);
  assert.match(index, /if \(!this\.showingFolder\(\) && !this\.managing && !this\.searching && this\.recent\.length > 0\) \{ this\.readingDock\(\) \}/);
  const reader = read('entry/src/main/ets/pages/Reader.ets');
  const card = between(reader, '  @Builder floatingListeningCard() {', '  build() {');
  for (const id of ['readerFloatingListen', 'readerFloatingOpenPlayer', 'readerFloatingPrevious', 'readerFloatingToggle', 'readerFloatingNext', 'readerFloatingTitle', 'readerFloatingMeta']) {
    assert.ok(card.includes("id('" + id + "')"), 'floating listening card is missing ' + id);
  }
  assert.match(card, /\.id\('readerFloatingListen'\)\.width\('100%'\)\.constraintSize\(\{ maxWidth: 280 \}\)/);
  assert.match(card, /\.id\('readerFloatingToggle'\)[^\n]*\.onClick\(\(\) => \{ this\.toggleSpeech\(\); \}\)/);
  assert.match(card, /\.id\('readerFloatingOpenPlayer'\)[^\n]*\.onClick\(\(\) => \{ this\.openPlayerFromFloating\(\); \}\)/);
  assert.match(reader, /private async openPlayerFromFloating\(\): Promise<void> \{[\s\S]*?url: 'pages\/Player'/);
  assert.match(reader, /private skipFloatingSentence\(direction: number\): void \{[\s\S]*?Speech\.skipSentence/);
  assert.match(reader, /private listeningMeta\(\): string \{[\s\S]*?listeningProgressLabel\(\)[\s\S]*?listeningTotalMs\(\)/);
  assert.match(reader, /private listeningDurationLabel\(ms: number\): string \{/);
  // N70 stack and its per-index identity remain untouched.
  const recent = between(index, '  @Builder recentShelf() {', '  build() {');
  assert.match(recent, /ForEach\(this\.recent\.slice\(0, 5\), \(book: Book, index: number\)/);
  assert.match(recent, /recentBook_' \+ book\.id/);
  assert.match(recent, /\(book: Book, index: number\) => book\.id \+ ':' \+ index/);
  assert.match(recent, /this\.recentPlacement\(index\)\.width/);
  assert.match(recent, /this\.cover\(book\)/);
});

test('N102/N85/N86: the runnable device script targets the stable ids and final-state controls', () => {
  const path = new URL('../tests/R2ShelfPolishRegression.ps1', import.meta.url);
  assert.ok(existsSync(path), 'R2ShelfPolishRegression.ps1 must exist');
  const script = readFileSync(path, 'utf8');
  assert.doesNotMatch(script, /[^\x00-\x7F]/, 'device script stays ASCII so Windows PowerShell does not misdecode labels');
    for (const marker of ['shelfReadingDock', 'shelfRecentReading', 'readerFloatingListen', 'readerFloatingStop', 'playerPage', 'playerSentenceList', 'txtCover_', 'folderImage_', 'shelfBack', 'ShelfBatchFixture#prepareShelfBatchFixture', 'ShelfBatchFixture#cleanupShelfBatchFixture', 'Snapshot']) {
    assert.ok(script.includes(marker), 'device script must reference ' + marker);
  }
  const adapted = ['tests/ListeningPlayerRegression.ps1', 'tests/N73FinalUiRegression.ps1'].map(read).join('\n');
  assert.doesNotMatch(adapted, /shelfPlayerTitle|shelfPlayerStatus|shelfPlayerCard|shelfPlayerToggle|Wait-ShelfStatus/, 'N70/N73 device scripts must not restore removed shelf dock ids');
  assert.doesNotMatch(adapted, /(?:Wait-(?:UiNode|ClickableNode)|Click-(?:Id|UiNode)|Click-Id|Tap-UiNode)[^\n]*readerFloating(?:Toggle|OpenPlayer|Meta)/, 'N134 device scripts must use the floating circle and stop X, not the retired Reader card');
  assert.match(adapted, /readerFloatingStop/);
  assert.match(adapted, /readerFloatingListen/);
});
