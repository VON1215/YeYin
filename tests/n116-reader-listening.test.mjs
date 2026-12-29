import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stopClearsResumeBook } from '../entry/src/main/ets/service/SpeechSession.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const between = (text, start, end) => {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing markers: ${start} ... ${end}`);
  return text.slice(from, to);
};
const reader = read('entry/src/main/ets/pages/Reader.ets');
const index = read('entry/src/main/ets/pages/Index.ets').replace(/\r\n/g, '\n');
const speech = read('entry/src/main/ets/service/Speech.ets');

test('N144 Reader exposes a compact circular listen entry with a live pulse and an independent stop button', () => {
  const collapsed = between(reader, '  @Builder floatingListenButton() {', '  @Builder floatingListeningCard() {');
  assert.match(collapsed, /\.id\('readerFloatingListen'\)\.width\(50\)\.height\(50\)/);
  assert.ok(collapsed.includes("AppIcon({ name: this.sessionPlaying ? 'audio-lines' : (this.sessionActive ? 'play' : 'headphones'), iconSize: 24, light: !this.sessionActive })"));
  assert.ok(!/(?<![A-Za-z])Text\(/.test(collapsed), 'collapsed listening entry carries no text');
  assert.ok(collapsed.includes('this.handleFloatingListen()'));
  assert.ok(collapsed.includes('this.sessionActive ? this.tv().accentSoft : this.tv().primary'));
  assert.ok(collapsed.includes("this.sessionActive ? (this.sessionPlaying ? '正在朗读，进入听书页' : '继续朗读并进入听书页') : '听书'"));
  assert.ok(collapsed.includes('.scale({ x: this.sessionPlaying && this.listenPulse ? 1.08 : 1'));
  assert.ok(collapsed.includes('.animation({ duration: 760, curve: Curve.EaseInOut })'));
  const build = reader.slice(reader.lastIndexOf('  build() {'));
  assert.match(build, /Row\(\) \{\s*if \(this\.sessionActive\) \{ this\.floatingStopButton\(\) \}\s*Blank\(\)\s*this\.floatingListenButton\(\)\s*\}/);
  assert.ok(!build.includes('this.floatingListeningCard()'), 'the horizontal card is no longer rendered in Reader');
  assert.ok(build.includes('this.floatingStopButton()'), 'the independent stop button is rendered only for an active session');
});

test('N144 the circle always returns to Player and resumes a paused live session', () => {
  const handler = between(reader, '  private async handleFloatingListen(): Promise<void> {', '  private clearListeningTimer(): void {');
  assert.ok(!handler.includes('await this.toggleSpeech()'), 'the circle never pauses or resumes in place anymore');
  assert.ok(!handler.includes('stopSpeechFromFloating'), 'the right circle must not close the live session');
  assert.ok(handler.includes('await this.startSpeechAndOpenPlayer()'));
  assert.ok(!handler.includes('openPlayerFromFloating()'), 'only startSpeechAndOpenPlayer decides whether to open the player');
  const entry = between(reader, '  private async startSpeechAndOpenPlayer(): Promise<void> {', '  private async stopSpeechFromFloating(): Promise<void> {');
  const existing = entry.slice(entry.indexOf('if (Speech.activeBookId) {'), entry.indexOf('this.save();'));
  assert.ok(existing.includes('if (!Speech.playing) { this.toggleSpeech()'), 'a paused existing session resumes');
  assert.ok(existing.includes('await this.openPlayerFromFloating()'));
  assert.ok(existing.includes('return;'), 'an existing session returns without starting narration again');
  assert.ok(!existing.includes('Speech.start'), 'an existing session is never restarted by the circle');
  assert.match(entry, /Speech\.start\(target\)/);
  assert.ok(reader.includes('.opacity(this.sessionPlaying && !this.listenPulse ? 0.86 : 1)'));
  assert.ok(reader.includes('this.syncListenPulse();'));
  const pulse = between(reader, '  private syncListenPulse(): void {', '  private syncListeningClock(): void {');
  assert.ok(pulse.includes('if (!this.pageVisible || !this.sessionPlaying) { this.clearListenPulse(); return; }'));
  assert.ok(pulse.includes('this.listenPulse = true;') && pulse.includes('this.scheduleListenPulse();'));
});

test('N119 stop closes the narration session, clears the resume point and the next play starts from the current page', () => {
  const stopButton = between(reader, '  private async stopSpeechFromFloating(): Promise<void> {', '  private clearListeningTimer(): void {');
  assert.ok(stopButton.includes("await Speech.stop('reader-stop')"), 'the X fully stops Speech');
  assert.ok(!stopButton.includes('Speech.pause('), 'the X must not pause');
  assert.ok(stopButton.includes('if (!Speech.activeBookId) { return; }'), 'N127: the X also stops a paused or cross-book session');
  assert.equal(stopClearsResumeBook('reader-stop'), true, 'reader-stop clears the saved resume book');
  assert.equal(stopClearsResumeBook('preview-stop'), false, 'only preview reasons preserve the narration resume state');
  const stop = between(speech, "  static async stop(reason: string = ''): Promise<number> {", '  static async pause(): Promise<void> {');
  assert.ok(stop.includes('if (stopClearsResumeBook(reason)) { Speech.resumeBook = undefined; }'));
  assert.ok(stop.includes('Speech.activeBook = undefined') && stop.includes("Speech.activeBookId = ''"));
  const toggleSpeech = between(reader, '  private async toggleSpeech(): Promise<void> {', '  private async stopSpeechFromFloating(): Promise<void> {');
  assert.ok(toggleSpeech.includes('const activeId = Speech.activeBookId; const sameBook = !!activeId && activeId === this.book.id;'));
  assert.ok(toggleSpeech.includes('Speech.sessionBook()'), 'N127: a cross-book click operates the session book');
  assert.ok(toggleSpeech.includes("this.toast('听书会话暂不可用，请先停止'); return;"), 'N127: never silently switches to the current book');
  assert.ok(toggleSpeech.includes('target = JSON.parse(JSON.stringify(session)) as Book') && toggleSpeech.includes('Speech.toggle(target)'));
  assert.ok(reader.includes('const a = this.blocks[0]; this.book.paragraph = a.paragraph; this.book.character = a.sourceStart >= 0 ? a.sourceStart : a.start;'), 'the current page anchors the book position');
  const toggle = between(speech, '  static async toggle(book: Book): Promise<void> {', '  private static markInterrupted(token: number): void {');
  assert.ok(toggle.includes('toggleMode(Speech.playing, Speech.activeBookId, book.id, !!Speech.interruptionResume)'));
  assert.ok(toggle.includes('await Speech.start(Speech.resumeBook?.id === book.id ? Speech.resumeBook : book)'));
  const start = between(speech, '  static async start(book: Book): Promise<void> {', '  private static async parts(');
  assert.ok(start.includes("const token = await Speech.stop('start')") && start.includes('Speech.activeBookId = book.id'));
  assert.ok(start.includes("console.info('JYSPEECH start chapter=' + book.chapter + ' paragraph=' + book.paragraph + ' character=' + book.character + ' session=' + token)"), 'new starts are observable for device verification');
});

test('N116 Reader derives listening record from persisted session and live elapsed time', () => {
  assert.match(reader, /@State listenMs: number = 0;/);
  assert.match(reader, /await this\.loadListeningRecord\(\);/);
  const load = between(reader, '  private async loadListeningRecord(): Promise<void> {', '  private isSpeechSession(): boolean');
  assert.ok(load.includes('const targetId = Speech.activeBookId || currentBook'));
  assert.ok(load.includes('const record = await Speech.listeningRecord(targetId)'));
  assert.ok(load.includes('generation !== this.listenGeneration') && load.includes('this.book.id !== currentBook'));
  assert.ok(load.includes('if (record.ms > 0)') && load.includes('this.listenMs = record.ms') && load.includes('this.listenChapter = record.chapter'));
  assert.ok(load.includes('else { this.listenMs = 0; this.listenAt = 0; this.listenChapter = -1; }'), 'N127: another book does not show the global record');
  const total = between(reader, '  private listeningTotalMs(): number {', '  private listeningStatusLabel(): string {');
  assert.ok(total.includes('Speech.liveListeningMs(this.isSpeechSession() ? Speech.activeBookId : this.book.id)'), 'shows the active session or the current book only');
  const status = between(reader, '  private listeningStatusLabel(): string {', '  private listeningChapterIndex(): number {');
  for (const label of ['正在朗读', '已暂停', '上次听书', '尚未开始听书']) { assert.ok(status.includes(label), `missing status ${label}`); }
  const progress = between(reader, '  private listeningProgressLabel(): string {', '  private listeningDurationLabel(ms: number): string {');
  assert.ok(progress.includes("'第 ' + (this.listeningChapterIndex() + 1) + ' / ' + chapters + ' 章'"));
  const meta = between(reader, '  private listeningMeta(): string {', '  private floatingToggleLabel(): string {');
  assert.ok(meta.includes('this.listeningProgressLabel()'));
  assert.ok(meta.includes("'已听 ' + this.listeningDurationLabel(total)"));
  assert.ok(meta.includes("parts.join(' · ')"));
});

test('N116 Reader ticks live time, clears timers and opens Player with saved progress', () => {
  const clock = between(reader, '  private clearListeningTimer(): void {', '  private async loadListeningRecord(): Promise<void> {');
  assert.ok(clock.includes('clearTimeout(this.listeningTimer)'));
  assert.ok(clock.includes('Speech.liveListeningMs(Speech.activeBookId || this.book.id) <= 0'));
  assert.ok(clock.includes('this.listenTick = Date.now()'));
  assert.ok(clock.includes('setTimeout(') && clock.includes('1000'));
  const hide = reader.match(/onPageHide\(\): void \{[^\n]+\}/);
  const gone = reader.match(/aboutToDisappear\(\): void \{[^\n]+\}/);
  assert.ok(hide && hide[0].includes('this.clearListeningTimer()'), 'page hide stops the tick');
  assert.ok(gone && gone[0].includes('this.clearListeningTimer()'), 'dispose stops the tick');
  const open = between(reader, '  private async openPlayerFromFloating(): Promise<void> {', '  private skipFloatingSentence(direction: number): void {');
  assert.ok(open.includes('await Library.progress(this.book, this.progressBasisPoints())'));
  assert.ok(open.includes("pushUrl({ url: 'pages/Player' })"));
  assert.ok(open.indexOf("Library.progress(") < open.indexOf('pushUrl('), 'persist progress before page navigation');
  const skip = between(reader, '  private skipFloatingSentence(direction: number): void {', '  private syncSpeechState(): void {');
  assert.ok(skip.includes("const session = this.isSpeechSession() ? Speech.sessionBook() : undefined;"));
  assert.ok(skip.includes('const source = session && session.id !== this.book.id ? session : this.book;'));
  assert.ok(skip.includes('Speech.skipSentence(JSON.parse(JSON.stringify(source)) as Book, direction)'));
  assert.ok(skip.includes("'切换句子失败：'"));
});

test('N116 Speech measures only real narration and persists truthful listening records', () => {
  assert.ok(speech.includes('export class ListeningRecord { bookId: string = \'\'; ms: number = 0; lastAt: number = 0; chapter: number = 0; paragraph: number = 0; character: number = 0; }'));
  const live = between(speech, '  static liveListeningMs(bookId: string): number {', '  private static flushListening(');
  assert.ok(live.includes('Speech.listeningStarted <= 0') && live.includes('Date.now() - Speech.listeningStarted'));
  const flush = between(speech, '  private static flushListening(now: number = Date.now()): void {', '  static async listeningRecord(bookId: string): Promise<ListeningRecord> {');
  assert.ok(flush.includes('const elapsed = Math.max(0, now - Speech.listeningStarted)'));
  assert.ok(flush.includes('if (elapsed < 1) { return; }'));
  assert.ok(flush.includes('record.bookId = id; record.ms += elapsed; record.lastAt = now'));
  assert.ok(flush.includes("Library.setting('listenRecord', '')") && flush.includes("Library.setSetting('listenRecord', JSON.stringify(record))"));
  assert.ok(flush.includes('if (saved && saved.bookId === id && saved.ms > 0)'), 'N127: only the same book continues its record');
  assert.ok(flush.includes('Speech.listeningWrites = Speech.listeningWrites.then('), 'record writes are serialized');
  const update = between(speech, '  private static update(status: string, playing: boolean): void {', '    Speech.status = status; Speech.playing = playing;');
  assert.ok(update.includes("const narrating = playing && Speech.activeBookId.length > 0 && status.indexOf('正在朗读') === 0;"));
  assert.ok(update.includes('if (!Speech.listeningBookId) { Speech.listeningBookId = Speech.activeBookId; Speech.listeningStarted = Date.now(); }'), 'start time is set only once per session');
  assert.ok(update.includes('} else { Speech.flushListening(); }'), 'non-narration states stop the clock');
  const record = between(speech, '  static async listeningRecord(bookId: string): Promise<ListeningRecord> {', '  static sessionId(): number {');
  assert.ok(record.includes('await Speech.listeningWrites'), 'read waits for pending writes');
  assert.ok(record.includes("Library.setting('listenRecord', '')") && record.includes('saved.bookId === bookId'));
  assert.doesNotMatch(speech, /listenRecord[^\n]*(?:60000|3600000|演示|sample|mock)/i, 'no seeded or fabricated listening totals');
  assert.doesNotMatch(speech, /\blistenRecord:/, 'N127: no per-book listening record keys');
});

test('N116 Speech sentence skipping uses real parsed sentences and never starts for a non-session', () => {
  const skip = between(speech, '  static async skipSentence(book: Book, direction: number): Promise<void> {', '  static async toggle(book: Book): Promise<void> {');
  assert.ok(skip.includes('if (!direction || !book.id || Speech.pausing || Speech.activeBookId !== book.id) { return; }'));
  assert.ok(skip.includes('await Speech.playerSentencesFor(book, chapter)'));
  assert.ok(skip.includes('playerSentenceIndex(current, paragraph, character)'));
  assert.ok(skip.includes('adjacentPlayerSentence(at, current.length, direction)'));
  assert.ok(skip.includes('targetChapter < 0 || targetChapter >= book.chapters.length'));
  assert.ok(skip.includes('await Speech.playerSentencesFor(book, targetChapter)'));
  assert.ok(skip.includes('if (Speech.playing) { await Speech.start(targetBook); }'));
  assert.ok(skip.includes('else { Speech.movePausedPosition(book.id, targetChapter, target.paragraph, target.start); }'));
  const helper = between(speech, '  private static async playerSentencesFor(book: Book, chapter: number): Promise<PlayerSentence[]> {', '  static async skipSentence(');
  assert.ok(helper.includes('BookTasks.chapter(book, chapter)') && helper.includes('speechSegments(paragraphs)'));
  assert.ok(helper.includes('ReplacementStore.snapshot(book.id)') && helper.includes('replaceText(segment.text, snapshot.rules).text'));
  assert.ok(helper.includes('toPlayerSentences(segments, displays)'));
});

test('N116 shelf keeps only recent reading; listening ownership moved to Reader', () => {
  assert.doesNotMatch(index, /\bSpeech\b|shelfPlayer|dockBook|dockIsPlaying|dockIconName|dockAccessibility|onDockPlayerTap|openPlayer\(|togglePlayerFromShelf|attachSpeech/);
  const dock = between(index, '  @Builder readingDock() {', '  @Builder miniCover(book: Book)');
  assert.ok(dock.includes("id('shelfRecentReading')"));
  assert.equal((dock.match(/Button\(\{ type: ButtonType\.Circle \}\)/g) || []).length, 1, 'only the recent-reading button remains');
  assert.ok(dock.includes("AppIcon({ name: 'book-open'"));
  assert.ok(dock.includes("accessibilityText('最近阅读')") && dock.includes('this.openRecent()'));
  assert.ok(!/LongPressGesture|\.id\('shelfPlayer/.test(dock), 'the listening circle and long press are retired');
  assert.equal((index.match(/this\.readingDock\(\)/g) || []).length, 1, 'the dock builder is only invoked once');
  assert.ok(index.includes('if (!this.showingFolder() && !this.managing && !this.searching && this.recent.length > 0) { this.readingDock() }'), 'the recent-reading dock shows only on the root shelf: hidden inside folders, during management or search, and without recents');
  assert.match(index, /build\(\) \{\n    Stack\(\{ alignContent: Alignment\.BottomEnd \}\) \{\n      Column\(\) \{/, 'the root Column sits inside a BottomEnd Stack for the overlay dock');
  const sortSheetAt = index.indexOf('bindSheet($$this.sortSheet, this.sortPanel()');
  const dockCallAt = index.indexOf('if (!this.showingFolder() && !this.managing && !this.searching && this.recent.length > 0) { this.readingDock() }', sortSheetAt);
  assert.ok(sortSheetAt > 0 && dockCallAt > sortSheetAt, 'the dock is layered after the root Column at the Stack end instead of occupying Column flow space');
  assert.ok(!dock.includes(".width('100%')") && dock.includes('.padding({ right: SHELF_PAGE_GUTTER, bottom: SHELF_DOCK_PADDING_BOTTOM })'), 'the overlay dock reserves only right/bottom inset');
  const recent = between(index, '  private openRecent(): void {', '  private async remove(book: Book): Promise<void> {');
  assert.ok(recent.includes('if (!this.recent.length) { this.toast(\'还没有最近阅读\'); return; }'));
  assert.ok(recent.includes('this.open(this.recent[0])'));
  const open = between(index, '  private open(book: Book): void {', '  private openRecent(): void {');
  assert.ok(open.includes('Library.current = book') && open.includes("pushUrl({ url: 'pages/Reader' })"));
  assert.ok(reader.includes("pushUrl({ url: 'pages/Player' })"), 'Player is reached from the Reader card');
});

test('N134 device helper starts from the single circle and lands on Player, not a Reader card', () => {
  const audio = read('tests/AudioSessionUi.ps1');
  assert.ok(audio.includes("$circle = Wait-UiNode $Device 'readerFloatingListen' 8"));
  assert.ok(audio.includes('Click-UiNode $Device $circle'));
  assert.ok(audio.includes("Wait-UiNode $Device 'playerPage' 12"));
  assert.ok(!audio.includes("Wait-UiNode $Device 'readerFloatingToggle' 12"), 'old Reader card toggle is no longer used as start signal');
  const all = ['R2ShelfPolishRegression.ps1', 'ListeningPlayerRegression.ps1', 'N73FinalUiRegression.ps1', 'AudioPageActionsRegression.ps1', 'AudioInterruptRegression.ps1', 'AudioResumeCompletionRegression.ps1', 'AudioSessionUi.ps1', 'AudioPreviewGuardRegression.ps1'];
  for (const name of all) {
    const script = read('tests/' + name);
    assert.doesNotMatch(script, /Wait-JsPattern[^\n]*listenMs|listenRecord:\d+[^\n]*fake/i, `${name} keeps listening assertions truthful`);
  }
});
