import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// task-22: source-level acceptance locks for two previously untested residuals.
// These are regression contracts, not device evidence: they do not claim that
// paging-while-speaking or large-font/punctuation rendering was exercised on a
// phone or emulator by this review.

const etsRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));

function source(relative) {
  return readFileSync(etsRoot + relative, 'utf8').replace(/\r\n/g, '\n');
}

function slice(text, start, end) {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `missing source start: ${start}`);
  const to = text.indexOf(end, from + start.length);
  assert.ok(to > from, `missing source end after ${start}: ${end}`);
  return text.slice(from, to);
}

const reader = source('pages/Reader.ets');
const textLayout = source('service/TextLayout.ets');

test('A10: manual page/chapter jumps disable speech following and only explicit controls re-enable it', () => {
  const turn = slice(reader, '  private turn(direction: number): void {', '  private tap(x: number): void {');
  const disabledAt = turn.indexOf('this.followingSpeech = false;');
  assert.ok(disabledAt >= 0, 'turn() must disable speech following');
  const pageMoveAt = turn.indexOf('this.selectPage(this.page + direction)');
  const chapterMoveAt = turn.indexOf('this.open(this.book.chapter + direction, 0, 0, direction < 0)');
  assert.ok(pageMoveAt > disabledAt, 'following is disabled before an in-chapter page move');
  assert.ok(chapterMoveAt > disabledAt, 'following is disabled before a boundary chapter move');

  const tap = slice(reader, '  private tap(x: number): void {', '  private onAppActivityChanged()');
  assert.ok(tap.includes('this.turn(-1)') && tap.includes('this.turn(1)'), 'page-area taps turn through turn()');
  assert.ok(reader.includes('(direction: number): void => this.turn(direction)'), 'volume-key paging turns through turn()');

  const navigate = slice(reader, '  private navigateChapter(', '  private displayChapter(');
  assert.match(navigate, /this\.followingSpeech = false;\s*this\.open\(index, paragraph, character\);/);

  const jumpCalls = [
    'this.navigateChapter(hit.chapter, hit.paragraph, hit.character)',
    'this.navigateChapter(entry.chapter, entry.paragraph, entry.character)',
    'this.navigateChapter(mark.chapter, mark.paragraph, mark.character)',
    'this.navigateChapter(note.chapter, note.paragraph, note.character)',
    'this.navigateChapter(this.book.chapter - 1)',
    'this.navigateChapter(this.book.chapter + 1)',
  ];
  for (const call of jumpCalls) {
    assert.ok(reader.includes(call), `chapter jump must go through navigateChapter: ${call}`);
  }
  const slider = reader.split('\n').find((line) => line.includes('Slider({ value: this.book.chapter'));
  assert.ok(slider, 'chapter progress slider remains');
  assert.ok(slider.includes('mode === SliderChangeMode.End || mode === SliderChangeMode.Click'));
  assert.ok(slider.includes('this.navigateChapter(Math.round(value'));

  const position = slice(reader, 'Speech.onPosition = ', 'this.syncSpeechState();');
  for (const flag of ['this.followingSpeech', '!this.controls', '!this.drawer', '!this.showStyle', '!this.showMore',
    '!this.showListening', '!this.showSearch', '!this.showNote', '!this.showReplace', '!this.hasSelection']) {
    assert.ok(position.includes(flag), `automatic following keeps its guard: ${flag}`);
  }

  // Four explicit re-engagement sites exist: the card toggle, returning to speech,
  // listening from this page, and N134's explicit tap on the idle listen circle
  // (which opens the player immediately). None of the manual navigation paths sets it true.
  assert.equal((reader.match(/this\.followingSpeech = true/g) ?? []).length, 4);
  const startFromCircle = slice(reader, '  private async startSpeechAndOpenPlayer(): Promise<void> {', '  private async stopSpeechFromFloating(): Promise<void> {');
  assert.ok(startFromCircle.includes('this.followingSpeech = true;'), 'N134 circle explicitly re-engages following from this page');
  assert.ok(startFromCircle.includes('await this.openPlayerFromFloating();'), 'N134 circle opens the player after the session starts');
  const toggle = slice(reader, '  private async toggleSpeech()', '  private syncSpeechState()');
  assert.ok(toggle.includes('if (activeId && !sameBook) { this.followingSpeech = false; } else if (!this.speaking) { this.followingSpeech = true; }'));
  const back = slice(reader, '  private async returnToSpeech()', '  private async listenFromPage()');
  assert.ok(back.includes('this.followingSpeech = true;'));
  assert.ok(back.indexOf('this.followingSpeech = true;') < back.indexOf('await this.open(Speech.position.chapter'));
  const fromPage = slice(reader, '  private async listenFromPage()', '  private highlightInk()');
  assert.ok(fromPage.includes('this.followingSpeech = true;'));
  assert.ok(fromPage.includes('await Speech.start(source);'));
  assert.ok(reader.includes("Button('返回朗读页').id('readerReturnToSpeech')") && reader.includes('.onClick(() => this.returnToSpeech())'));
  assert.ok(reader.includes("Button('从本页听').id('readerListenFromPage')") && reader.includes('.onClick(() => this.listenFromPage())'));
});

test('N36: rendered pages and ParagraphBuilder pagination share leading compression and hanging punctuation', () => {
  assert.equal((reader.match(/\.compressLeadingPunctuation\(true\)/g) ?? []).length, 2, 'current + previous page Text both compress leading punctuation');
  assert.equal((reader.match(/\.punctuationOverflow\(true\)/g) ?? []).length, 2, 'current + previous page Text both hang ending punctuation');
  assert.ok(!/\.(?:compressLeadingPunctuation|punctuationOverflow)\(false\)/.test(reader), 'neither render path turns the options off');

  const previous = slice(reader, '  @Builder previousPageContent() {', '  @Builder previousPage() {');
  assert.ok(previous.includes('.compressLeadingPunctuation(true).punctuationOverflow(true)'));
  const current = slice(reader, 'Text(undefined, { controller: this.textController(block) }) {', '.copyOption(CopyOptions.LocalDevice)');
  assert.ok(current.includes('.compressLeadingPunctuation(true).punctuationOverflow(true)'));

  assert.ok(textLayout.includes('leadingCompression: boolean = true;'));
  assert.ok(textLayout.includes('hangingPunctuation: boolean = true;'));
  assert.match(textLayout, /compressHeadPunctuation: layout\.leadingCompression/);
  assert.match(textLayout, /punctuationOverflow: layout\.hangingPunctuation/);
  const measurement = slice(reader, 'const layout = new BlockTextLayout();', 'const measured = measureBlock(text, layout);');
  assert.ok(!/leadingCompression|hangingPunctuation|compressLeadingPunctuation|punctuationOverflow/.test(measurement),
    'pagination uses the measured defaults rather than overriding either punctuation option');
});
