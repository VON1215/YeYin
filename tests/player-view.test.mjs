import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PlayerSentence, toPlayerSentences, playerSentenceIndex, adjacentPlayerSentence, playerStatusLabel, playerActionLabel, playerProgressLabel } from '../entry/src/main/ets/service/PlayerView.ts';

test('player sentences reuse original paragraph and character anchors even when displayed text is replaced', () => {
  const segments = [
    { paragraph: 0, start: 0, text: '第一句。', role: '旁白', dialogue: false },
    { paragraph: 0, start: 4, text: '！！', role: '旁白', dialogue: false },
    { paragraph: 1, start: 0, text: '“你好！”', role: '林晚', dialogue: true },
    { paragraph: 1, start: 5, text: '回应。', role: '旁白', dialogue: false },
  ];
  const sentences = toPlayerSentences(segments, ['最初一句。', '！！', '“你好呀！”', '回应。']);
  assert.equal(sentences.length, 3);
  assert.ok(sentences.every((sentence) => sentence instanceof PlayerSentence));
  assert.deepEqual(sentences.map((sentence) => [sentence.index, sentence.paragraph, sentence.start, sentence.end, sentence.text, sentence.role, sentence.dialogue]), [
    [0, 0, 0, 4, '最初一句。', '旁白', false],
    [1, 1, 0, 5, '“你好呀！”', '林晚', true],
    [2, 1, 5, 8, '回应。', '旁白', false],
  ]);
  assert.equal(sentences[0].end - sentences[0].start, 4, 'end stays tied to the original text length');
});

test('clicked sentence and saved speech anchor map to the containing or next utterance', () => {
  const segments = [
    { paragraph: 0, start: 0, text: '第一句。', role: '旁白', dialogue: false },
    { paragraph: 0, start: 4, text: '第二句。', role: '旁白', dialogue: false },
    { paragraph: 2, start: 3, text: '第三句。', role: '旁白', dialogue: false },
  ];
  const sentences = toPlayerSentences(segments);
  assert.equal(playerSentenceIndex(sentences, 0, 0), 0);
  assert.equal(playerSentenceIndex(sentences, 0, 3), 0);
  assert.equal(playerSentenceIndex(sentences, 0, 4), 1);
  assert.equal(playerSentenceIndex(sentences, 0, 8), 2);
  assert.equal(playerSentenceIndex(sentences, 1, 0), 2);
  assert.equal(playerSentenceIndex(sentences, 2, 3), 2);
  assert.equal(playerSentenceIndex(sentences, 99, 0), 2);
  assert.equal(playerSentenceIndex([], 0, 0), -1);
});

test('previous and next stay within the available sentence range', () => {
  assert.equal(adjacentPlayerSentence(0, 4, -1), -1);
  assert.equal(adjacentPlayerSentence(0, 4, 1), 1);
  assert.equal(adjacentPlayerSentence(2, 4, 1), 3);
  assert.equal(adjacentPlayerSentence(3, 4, 1), -1);
  assert.equal(adjacentPlayerSentence(2, 4, 0), -1);
  assert.equal(adjacentPlayerSentence(-1, 4, 1), -1);
  assert.equal(adjacentPlayerSentence(0, 0, 1), -1);
});

test('player state, action and progress labels are explicit and the shelf/player wiring is present', () => {
  assert.equal(playerStatusLabel(true, true), '正在朗读');
  assert.equal(playerStatusLabel(false, true), '已暂停');
  assert.equal(playerStatusLabel(false, false), '待朗读');
  assert.equal(playerActionLabel(true), '暂停');
  assert.equal(playerActionLabel(false), '继续');
  assert.equal(playerActionLabel(false, false), '开始');
  assert.equal(playerProgressLabel(0, 12), '第 1 / 12 句');
  assert.equal(playerProgressLabel(-1, 12), '');
  const root = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
  const source = (name) => readFileSync(root + name, 'utf8');
  const index = source('pages/Index.ets');
  for (const id of ['shelfReadingDock', 'shelfRecentReading']) { assert.ok(index.includes(id), id); }
  assert.ok(!index.includes('shelfPlayerCard') && !index.includes('shelfPlayerToggle') && !index.includes('shelfPlayerTitle') && !index.includes('shelfPlayerStatus'), 'N116 retires the shelf listening circle');
  assert.ok(!index.includes("url: 'pages/Player'"), 'the shelf dock no longer opens Player directly');
  const reader = source('pages/Reader.ets');
  assert.ok(reader.includes("url: 'pages/Player'"));
  assert.ok(reader.includes("id('readerFloatingOpenPlayer')"));
  const player = source('pages/Player.ets');
  for (const id of ['playerSentenceList', 'playerStatus', 'playerPrevious', 'playerToggle', 'playerNext', 'playerProgress']) { assert.ok(player.includes(id), id); }
  assert.ok(player.includes('scrollToIndex'));
  assert.ok(player.includes("'playerSentence_' + index + '_active'"));
  assert.ok(source('../resources/base/profile/main_pages.json').includes('"pages/Player"'));
  assert.ok(source('service/Speech.ets').includes('static subscribeState'));
});
