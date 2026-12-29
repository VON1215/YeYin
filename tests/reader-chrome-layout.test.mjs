import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  READER_TOOLBAR_HEIGHT,
  readerHeaderOpacity,
} from '../entry/src/main/ets/model/ReaderChromeLayout.ts';

test('reader starts clean with a visible compact header', () => {
  assert.equal(readerHeaderOpacity(), 0.5);
});

test('toolbar stays a fixed-height overlay and never reserves reading space', () => {
  assert.equal(READER_TOOLBAR_HEIGHT, 58);
  const layoutModule = readFileSync(new URL('../entry/src/main/ets/model/ReaderChromeLayout.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(layoutModule, /readerTopInset/);
});

test('revealing controls does not fade out the page header or change its row', () => {
  assert.equal(readerHeaderOpacity(), 0.5);
  const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
  assert.match(reader, /\.opacity\(readerHeaderOpacity\(\)\)/);
});

test('temporary controls never shift, resize or repaginate the reading layout', () => {
  const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
  assert.doesNotMatch(reader, /readerTopInset/);
  assert.doesNotMatch(reader, /padding\(\{\s*top:\s*readerTopInset/);
  assert.match(reader, /const h = Math\.max\(1, height - this\.verticalMargin \* 2\);/);
  assert.match(reader, /\}\.height\('100%'\)\.width\('100%'\)\.translate\(\{ y: this\.pullOffset \}\)/);
  assert.match(reader, /private tap\(x: number\): void \{[\s\S]*?this\.controls = !this\.controls;/);
});

test('floating listen control returns above the bottom bar and appears only with controls', () => {
  const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
  const build = reader.slice(reader.lastIndexOf('  build() {'));
  const topbar = reader.match(/\.id\('readerTopToolbar'\)[\s\S]*?Blank\(\)\.hitTestBehavior/);
  const bottom = build.match(/Row\(\) \{\s*if \(this\.sessionActive\) \{ this\.floatingStopButton\(\) \}\s*Blank\(\)\s*this\.floatingListenButton\(\)\s*\}[\s\S]*?\.id\('readerBottomControls'\)/);
  assert.ok(topbar, 'readerTopToolbar block should be present');
  assert.ok(bottom, 'floating listen control should be grouped with the bottom controls');
  assert.doesNotMatch(topbar[0], /readerFloatingListen/);
  assert.doesNotMatch(bottom[0], /floatingListeningCard/, 'Reader no longer renders the horizontal card');
  assert.match(bottom[0], /if \(this\.sessionActive\) \{ this\.floatingStopButton\(\) \}/, 'the independent X is shown only while a session is active');
  assert.match(bottom[0], /Row\(\) \{\s*if \(this\.sessionActive\) \{ this\.floatingStopButton\(\) \}\s*Blank\(\)\s*this\.floatingListenButton\(\)\s*\}\.width\('100%'\)\.alignItems\(VerticalAlign\.Bottom\)\.padding\(\{ left: 16, right: 24, bottom: 14 \}\)/);
  assert.match(bottom[0], /alignItems\(VerticalAlign\.Bottom\)\.padding\(\{ left: 16, right: 24, bottom: 14 \}\)/);
  assert.match(bottom[0], /\.opacity\(this\.controls \? 1 : 0\)\.translate\(\{ y: this\.controls \? 0 : 10 \}\)\.animation/);
  assert.match(reader, /\.id\('readerBottomControls'\)/);
});
