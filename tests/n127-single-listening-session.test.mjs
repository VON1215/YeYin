import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const between = (text, start, end) => {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing markers: ${start} ... ${end}`);
  return text.slice(from, to);
};
const speech = read('entry/src/main/ets/service/Speech.ets');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const playerScript = read('tests/ListeningPlayerRegression.ps1');

test('N127 keeps only one global latest listening record, never one record per book', () => {
  assert.match(speech, /export class ListeningRecord \{ bookId: string = ''; ms: number = 0; lastAt: number = 0; chapter: number = 0; paragraph: number = 0; character: number = 0; \}/);
  assert.doesNotMatch(speech, /\blistenRecord:/, 'per-book listening record keys are removed');
  const flush = between(speech, '  private static flushListening(now: number = Date.now()): void {', '  static async listeningRecord(bookId: string): Promise<ListeningRecord> {');
  assert.ok(flush.includes("const raw: string = await Library.setting('listenRecord', '');"), 'reads the single slot');
  assert.ok(flush.includes('if (saved && saved.bookId === id && saved.ms > 0) { record.bookId = id; record.ms = saved.ms;'), 'continues only a record for the same book');
  assert.ok(flush.includes('record.bookId = id; record.ms += elapsed; record.lastAt = now; record.chapter = chapter; record.paragraph = paragraph; record.character = character;'), 'a new session replaces the old book record');
  assert.ok(flush.includes("await Library.setSetting('listenRecord', JSON.stringify(record));"));
  const record = between(speech, '  static async listeningRecord(bookId: string): Promise<ListeningRecord> {', '  static sessionBook(): Book | undefined {');
  assert.ok(record.includes("const raw: string = await Library.setting('listenRecord', '');"));
  assert.ok(record.includes('saved.bookId === bookId') && record.includes('record.bookId = bookId'), 'different books get an empty record from the single slot');
  assert.ok(record.indexOf('await Speech.listeningWrites') < record.indexOf('Library.setting'), 'pending writes are flushed before reading');
});

test('N127 exposes only the active/resumable session and never an unrelated stale book', () => {
  const helper = between(speech, '  static sessionBook(): Book | undefined {', '  static sessionId(): number {');
  assert.ok(helper.includes("if (!Speech.activeBookId) { return undefined; }"));
  assert.ok(helper.includes('if (Speech.resumeBook && Speech.resumeBook.id === Speech.activeBookId) { return Speech.resumeBook; }'));
  assert.ok(helper.includes('if (Speech.activeBook && Speech.activeBook.id === Speech.activeBookId) { return Speech.activeBook; }'));
  assert.ok(helper.includes('return undefined;'));
  assert.ok(helper.indexOf('Speech.resumeBook.id === Speech.activeBookId') < helper.indexOf('Speech.activeBook.id === Speech.activeBookId'));
  assert.ok(speech.includes('if (stopClearsResumeBook(reason)) { Speech.resumeBook = undefined; }'));
  assert.ok(speech.includes("Speech.activeBook = undefined") && speech.includes("Speech.activeBookId = ''"));
});

test('N127 a paused or cross-book session stays owned by Player; the Reader circle only opens it', () => {
  const toggle = between(reader, '  private async toggleSpeech(): Promise<void> {', '  private async stopSpeechFromFloating(): Promise<void> {');
  assert.ok(toggle.includes('const activeId = Speech.activeBookId; const sameBook = !!activeId && activeId === this.book.id;'));
  assert.ok(toggle.includes('if (activeId && !sameBook) { this.followingSpeech = false; } else if (!this.speaking) { this.followingSpeech = true; }'));
  assert.ok(toggle.includes('if (activeId && !sameBook) {') && toggle.includes('Speech.sessionBook()'));
  assert.ok(toggle.includes("if (!session) { this.toast('听书会话暂不可用，请先停止'); return; }"), 'never falls back to the current book');
  assert.ok(toggle.includes('target = JSON.parse(JSON.stringify(session)) as Book') && toggle.includes('Speech.toggle(target)'));
  const stop = between(reader, '  private async stopSpeechFromFloating(): Promise<void> {', '  private clearListeningTimer(): void {');
  assert.ok(stop.includes('if (!Speech.activeBookId) { return; }'), 'X works for a paused or cross-book session');
  assert.ok(stop.includes("await Speech.stop('reader-stop')") && stop.includes('this.syncSpeechState();'));
  const state = between(reader, '  private syncSpeechState(): void {', '  private speechOnPage(): boolean {');
  assert.ok(state.includes('this.sessionActive = this.isSpeechSession();'));
  assert.ok(state.includes('this.sessionPlaying = Speech.playing && this.sessionActive;'));
  assert.ok(state.includes('this.sessionTitle = session?.title ||'));
  assert.ok(state.includes('this.speaking = this.sessionPlaying && Speech.activeBookId === this.book.id;'), 'only the current book is highlighted');
  assert.ok(reader.includes('private isSpeechSession(): boolean { return Speech.activeBookId.length > 0; }'));
  const entry = between(reader, '  private async startSpeechAndOpenPlayer(): Promise<void> {', '  private async stopSpeechFromFloating(): Promise<void> {');
  const existing = entry.slice(entry.indexOf('if (Speech.activeBookId) {'), entry.indexOf('this.save();'));
  assert.ok(existing.includes('await this.openPlayerFromFloating()') && existing.includes('return;'), 'the single circle opens the existing player session');
  assert.ok(!existing.includes('Speech.start'), 'the circle must not start over a paused or cross-book session');
  const build = reader.slice(reader.lastIndexOf('  build() {'));
  assert.ok(!build.includes('this.floatingListeningCard()') && build.includes('this.floatingStopButton()'), 'Reader shows the circle and the independent X, never the retired card');
});

test('N127 floating card names and pauses the session book, not the current Reader book', () => {
  const card = between(reader, '  @Builder floatingListeningCard() {', '  build() {');
  assert.ok(card.includes("Text(this.floatingTitle()).id('readerFloatingTitle')"));
  assert.ok(card.includes("AppIcon({ name: this.sessionPlaying ? 'pause' : 'headphones'") || card.includes("AppIcon({ name: this.sessionPlaying ? 'pause' : 'headphones'"));
  assert.ok(card.includes("AppIcon({ name: this.sessionPlaying ? 'pause' : 'play'"));
  assert.ok(card.includes("accessibilityText(this.sessionPlaying ? '暂停听书' : this.isSpeechSession() ? '继续听书' : '开始听书')"));
  const title = between(reader, '  private floatingTitle(): string {', '  private floatingToggleLabel(): string {');
  assert.ok(title.includes('if (this.isSpeechSession()) { return this.sessionTitle ||'), 'cross-book shows the session title');
  assert.ok(title.includes("return this.book.title || '当前书籍';"), 'idle falls back to the current book');
  const label = between(reader, '  private floatingToggleLabel(): string {', '  private async openPlayerFromFloating(): Promise<void> {');
  assert.ok(label.includes("this.sessionPlaying ? '暂停' : this.isSpeechSession() ? '继续' : '开始'"));
  const skip = between(reader, '  private skipFloatingSentence(direction: number): void {', '  private syncSpeechState(): void {');
  assert.ok(skip.includes("const session = this.isSpeechSession() ? Speech.sessionBook() : undefined;"));
  assert.ok(skip.includes('const source = session && session.id !== this.book.id ? session : this.book;'));
});

test('N127 record display follows the live session or current book, never another book record', () => {
  const load = between(reader, '  private async loadListeningRecord(): Promise<void> {', '  private isSpeechSession(): boolean {');
  assert.ok(load.includes('const targetId = Speech.activeBookId || currentBook;'));
  assert.ok(load.includes('const record = await Speech.listeningRecord(targetId);'));
  assert.ok(load.includes('else { this.listenMs = 0; this.listenAt = 0; this.listenChapter = -1; }'));
  const chapter = between(reader, '  private listeningChapterIndex(): number {', '  private listeningProgressLabel(): string {');
  assert.ok(chapter.includes('const session = this.isSpeechSession() ? Speech.sessionBook() : undefined;'));
  assert.ok(chapter.includes('Speech.position.bookId === session.id ? Speech.position.chapter : (session.chapter || 0)'));
  const total = between(reader, '  private listeningTotalMs(): number {', '  private listeningStatusLabel(): string {');
  assert.ok(total.includes('Speech.liveListeningMs(this.isSpeechSession() ? Speech.activeBookId : this.book.id)'));
  const status = between(reader, '  private listeningStatusLabel(): string {', '  private listeningChapterIndex(): number {');
  assert.ok(status.includes('if (this.sessionPlaying) { return \'正在朗读\'; }'));
  assert.ok(status.includes('if (this.isSpeechSession()) { return \'已暂停\'; }'));
});

test('N127 device regression keeps the X visible for a paused session and stops it cleanly', () => {
  assert.ok(playerScript.includes("Save-PlayerShot 'n127-paused-session-stop-visible'"));
  assert.ok(playerScript.includes("throw 'Back from Player did not return to Reader'"));
  assert.ok(playerScript.includes("throw 'N127 pause after restart hid the stop control for a paused session'"));
  assert.ok(playerScript.includes("'N127 paused X did not end the listening session'"));
  assert.ok(playerScript.includes('readerFloatingStop') && playerScript.includes('readerFloatingListen'));
  assert.doesNotMatch(playerScript, /(?:Wait-(?:UiNode|ClickableNode)|Click-(?:Id|UiNode)|Click-Id|Tap-UiNode)[^\n]*readerFloatingToggle/, 'N134 never waits for or clicks the retired Reader listening-card toggle');
});
