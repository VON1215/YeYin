import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  toPlayerSentences, playerBlockFontSize, playerBlockLineHeight, playerTextIndent,
  playerParagraphGap, playerListGutter, playerTextInset,
} from '../entry/src/main/ets/service/PlayerView.ts';

const root = new URL('../entry/src/main/ets/', import.meta.url);
const source = (name) => readFileSync(new URL(name, root), 'utf8');

test('N142: the first paragraph matching the chapter title is marked as heading', () => {
  const segments = [
    { paragraph: 0, start: 0, text: '第一章 清晨', role: '旁白', dialogue: false },
    { paragraph: 1, start: 0, text: '第一句。', role: '旁白', dialogue: false },
    { paragraph: 1, start: 4, text: '第二句。', role: '旁白', dialogue: false },
  ];
  const sentences = toPlayerSentences(segments, [], 0);
  assert.deepEqual(sentences.map((s) => s.heading), [true, false, false]);
  assert.deepEqual(toPlayerSentences(segments).map((s) => s.heading), [false, false, false]);
  assert.deepEqual(sentences.map((s) => s.paragraph), [0, 1, 1]);
});

test('N142: player typography mirrors Reader heading, line height, indent and paragraph gap', () => {
  assert.equal(playerBlockFontSize(22, false), 22);
  assert.equal(playerBlockFontSize(22, true), 32);
  assert.equal(playerBlockLineHeight(22, 10, false), 32);
  assert.equal(playerBlockLineHeight(22, 10, true), 42);
  assert.equal(playerBlockLineHeight(22, 0, false), 22);
  assert.equal(playerTextIndent(22, 0, false, true), 44);
  assert.equal(playerTextIndent(22, 0.5, false, true), 45);
  assert.equal(playerTextIndent(22, 0, false, false), 0);
  assert.equal(playerTextIndent(22, 0, true, true), 0);
  assert.equal(playerParagraphGap(14, 0, 1), 14);
  assert.equal(playerParagraphGap(14, 1, 1), 0);
  assert.equal(playerParagraphGap(14, -1, 0), 0);
  assert.equal(playerListGutter(24), 20);
  assert.equal(playerTextInset(24), 4);
  assert.equal(playerListGutter(16), 16);
  assert.equal(playerTextInset(16), 0);
  assert.equal(playerListGutter(0), 0);
  assert.equal(playerTextInset(32), 12);
  for (const [margin, expected] of [[24, 20], [16, 16], [32, 20], [0, 0]]) {
    assert.equal(playerListGutter(margin) + playerTextInset(margin), margin, 'gutter + inset always reproduces the reader margin');
  }
});

test('N142: Player reads the reader typography and keeps headings, paragraphs and touch targets explicit', () => {
  const reader = source('pages/Reader.ets');
  const player = source('pages/Player.ets');
  const view = source('service/PlayerView.ts');
  assert.ok(view.includes('export function playerBlockFontSize'));
  for (const token of ['readerFontSize', 'readerLineSpacing', 'readerLetterSpacing', 'readerParagraphSpacing', 'readerHorizontalMargin', 'readerTraditional', 'readerFontFamily']) {
    assert.ok(player.includes(token), token);
  }
  assert.ok(player.includes('this.syncReaderTypography();'));
  assert.ok(player.includes('chapterHeading(paragraphs, this.book.chapters[chapter]'));
  assert.ok(player.includes('toPlayerSentences(segments, displays, headingParagraph)'));
  assert.ok(player.includes('await ChineseText.ensure()'));
  assert.ok(player.includes('ChineseText.display(text)'));
  const text = player.slice(player.indexOf("id(index === this.activeIndex ? 'playerSentence_'"), player.indexOf('}, (sentence: PlayerSentence, index: number)'));
  for (const attr of [
    ".fontSize(this.sentenceFontSize(sentence) + 'vp')",
    '.fontFamily(this.readerFont())',
    '.lineHeight(this.sentenceLineHeight(sentence))',
    '.letterSpacing(this.readerLetterSpacing)',
    '.textIndent(this.sentenceTextIndent(sentence))',
    '.textAlign(sentence.heading ? TextAlign.Start : TextAlign.JUSTIFY)',
    '.wordBreak(WordBreak.NORMAL)',
    '.compressLeadingPunctuation(true)',
    '.punctuationOverflow(true)',
  ]) { assert.ok(text.includes(attr), attr); }
  assert.ok(!text.includes('.fontSize(19)') && !text.includes('.padding({ left: 16'));
  assert.ok(player.includes('playerHeadingDivider'));
  assert.ok(player.includes(".responseRegion([{ x: 0, y: 0, width: '100%', height: '100%' }, { x: 0, y: -6, width: '100%', height: 44 }])"));
  assert.ok(reader.includes('Math.round(this.fontSize * 1.45)'));
  assert.ok(reader.includes('return size + this.lineSpacing;'));
  assert.ok(reader.includes('(this.fontSize + this.letterSpacing) * 2'));
});
