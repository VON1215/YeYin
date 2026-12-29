import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginate, bottomAlignmentGap, ReadingPage } from '../entry/src/main/ets/service/Pagination.ts';

const units = (text, indent) => Array.from(text).length + (indent ? 2 : 0);
const numberHeight = (text, indent) => Math.ceil(units(text, indent) / 10) * 20;
const metricHeight = (text, indent) => {
  const lineCount = Math.ceil(units(text, indent) / 10);
  return { height: lineCount * 20, lineCount };
};

test('pagination keeps boundaries identical while carrying real row counts for bottom alignment', async () => {
  const paragraphs = ['窗外的风翻动书页。'.repeat(18), '第二段文字。'.repeat(11), '最后一行。'];
  const plain = await paginate(paragraphs, 140, 12, numberHeight);
  const measured = await paginate(paragraphs, 140, 12, metricHeight);
  assert.equal(measured.length, plain.length);
  assert.deepEqual(measured.map(page => page.blocks.map(block => [block.text, block.height, block.start, block.end])),
    plain.map(page => page.blocks.map(block => [block.text, block.height, block.start, block.end])));
  assert.ok(measured.flatMap(page => page.blocks).every(block => block.lineCount >= 1 && block.lineHeight === 20));
  assert.ok(measured.flatMap(page => page.blocks).reduce((count, block) => count + block.lineCount, 0) > measured.length);
});

test('bottom alignment fills only the remaining height after the first row', () => {
  const page = new ReadingPage();
  page.blocks = [
    { lineCount: 2, lineHeight: 20, height: 40, endsHeading: false },
    { lineCount: 1, lineHeight: 20, height: 20, endsHeading: false }
  ];
  page.height = 60;
  assert.equal(bottomAlignmentGap(page, 95, true), 35 / 2);
  assert.equal(bottomAlignmentGap(page, 95, false), 0);
  assert.ok(Math.abs((60 + 2 * bottomAlignmentGap(page, 95, true)) - 95) < 1e-9);
  assert.equal(bottomAlignmentGap(page, 100, true), 0, 'room for a full extra line stays top aligned');
  assert.equal(bottomAlignmentGap(page, 60, true), 0);
  assert.equal(bottomAlignmentGap(page, 50, true), 0);
});

test('single-row and short chapter-ending pages are not stretched', () => {
  const one = new ReadingPage(); one.height = 40; one.blocks = [{ lineCount: 1, lineHeight: 40, height: 40, endsHeading: false }];
  assert.equal(bottomAlignmentGap(one, 400, true), 0);
  const ending = new ReadingPage(); ending.height = 132; ending.blocks = [
    { lineCount: 3, lineHeight: 32, height: 96, endsHeading: false },
    { lineCount: 1, lineHeight: 32, height: 36, endsHeading: true }
  ];
  assert.equal(bottomAlignmentGap(ending, 650, true, 37), 0);
  const almostFull = new ReadingPage(); almostFull.height = 600; almostFull.blocks = [
    { lineCount: 10, lineHeight: 36, height: 360, endsHeading: false },
    { lineCount: 4, lineHeight: 36, height: 144, endsHeading: false }
  ];
  assert.ok(bottomAlignmentGap(almostFull, 650, true) > 0);
  almostFull.height = 650;
  assert.equal(bottomAlignmentGap(almostFull, 650, true), 0);
});

test('a paginated full page aligns its last measured line to the available height without changing text', async () => {
  const paragraphs = Array.from({ length: 18 }, (_, index) => `第${index}段：山风穿过窗边，书页轻轻翻动，故事还在继续。`);
  const available = 250;
  const pages = await paginate(paragraphs, available, 12, metricHeight);
  const full = pages[0];
  const gap = bottomAlignmentGap(full, available, true);
  assert.ok(gap > 0);
  const rows = full.blocks.reduce((count, block) => count + block.lineCount, 0);
  assert.ok(full.height + (rows - 1) * gap <= available + 1e-9);
  assert.ok(Math.abs(full.height + (rows - 1) * gap - available) < 1e-9);
  assert.equal(pages.flatMap(page => page.blocks).map(block => block.text).join(''), paragraphs.join(''));
  for (let index = 0; index < paragraphs.length; index++) {
    assert.equal(pages.flatMap(page => page.blocks).filter(block => block.paragraph === index).map(block => block.text).join(''), paragraphs[index]);
  }
});
