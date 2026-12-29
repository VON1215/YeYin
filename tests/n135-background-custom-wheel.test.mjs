import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const listening = read('entry/src/main/ets/components/ListeningPanel.ets');

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  if (start < 0) throw new Error(`missing start marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  if (end < 0) throw new Error(`missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

test('N135 the last solid-background entry uses the same rainbow color-wheel motif as custom highlight', () => {
  const chip = sliceBetween(reader, '@Builder customThemeChip()', '@Builder textureChip(');
  assert.doesNotMatch(chip, /Text\('\+'\)/, 'the solid-background custom entry must not use a plus glyph');
  assert.match(chip, /id\('readingThemeCustomDot'\)[\s\S]*?\.width\(32\)[\s\S]*?\.sweepGradient\(\{/);
  assert.match(chip, /Circle\(\)\.width\(14\)\.height\(14\)\.fill\(this\.customBgColor\)\.stroke\('#ffffff'\)\.strokeWidth\(2\)[\s\S]*?\.id\('readingThemeCustomCore'\)/);
  assert.match(chip, /id\('readingTheme_custom'\)[\s\S]*?\.onClick\(\(\) => this\.openCustomBackground\(\)\)/);
  assert.match(chip, /accessibilityText\('自选背景颜色'/);

  const highlight = sliceBetween(listening, "Stack() {\n          Row()\n            .id('speechHighlightCustomDot')", '.id(\'speechHighlightColor\')');
  const colors = /colors:\s*\[(\['#ff6b6b', 0\].+?)\]\s*\}\)/.exec(chip);
  const highlightColors = /colors:\s*\[(\['#ff6b6b', 0\].+?)\]\s*\}\)/.exec(highlight);
  assert.ok(colors && highlightColors, 'both custom wheel icons need a sweepGradient palette');
  assert.equal(colors[1], highlightColors[1], 'the custom-background icon must share the custom-highlight rainbow ring');
});

test('N135 custom background wheel keeps its existing panel behavior and touch target', () => {
  const chip = sliceBetween(reader, '@Builder customThemeChip()', '@Builder textureChip(');
  assert.match(chip, /\.responseRegion\(\{ x: -\(READER_OVERLAY_TOUCH - 32\) \/ 2, y: -\(READER_OVERLAY_TOUCH - 32\) \/ 2, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH \}\)/);
  assert.match(chip, /\.border\(\{ width: this\.customThemeSelected\(\) \? 2 : 0, color: this\.tv\(\)\.accent \}\)/);
  assert.ok(chip.includes("this.customThemeSelected() ? '，已选中' : ''"), 'only a custom colour theme announces the custom swatch as selected');

  const section2 = sliceBetween(reader, "} else if (this.styleSection === 2) {\n        Column({ space: 8 }) {", "} else if (this.styleSection === 4) {");
  assert.match(section2, /this\.customThemeChip\(\)/);
  assert.doesNotMatch(section2, /readingBgImport/, 'the photo import plus stays in the header, not the solid-colour row');
  assert.match(reader, /private openCustomBackground\(\): void \{ this\.customBgColor = this\.bg\(\); this\.styleSection = 4; \}/);
});

test('N135 custom swatch selection is limited to custom themes and N134 ignores re-entrant taps while opening', () => {
  assert.match(reader, /private customThemeSelected\(\): boolean \{ return !this\.hasImageBackground\(\) && readerThemeIsCustom\(this\.theme\); \}/);
  assert.match(reader, /private themeSelected\(theme: string\): boolean \{ return this\.theme === theme && !this\.hasImageBackground\(\); \}/);
  const choose = sliceBetween(reader, '  private chooseTheme(theme: string): void {', '  // N128: entering the custom-background picker');
  assert.ok(choose.includes('this.customBgColor = readerThemeColor(next);'), 'leaving a custom theme refreshes the small colour preview');
  const handler = sliceBetween(reader, '  private async handleFloatingListen(): Promise<void> {', '  private clearListeningTimer(): void {');
  assert.ok(handler.includes('if (this.speechOpening || this.openingPlayer || Speech.pausing) { return; }'), 'a second tap during the start transition must not pause the new session');
  const start = sliceBetween(reader, '  private async startSpeechAndOpenPlayer(): Promise<void> {', '  private async stopSpeechFromFloating(): Promise<void> {');
  assert.ok(start.includes('!startError && this.pageVisible'), 'waiting for a new session stops when the page is hidden');
  assert.ok(start.includes("Speech.stop('reader-hidden')"), 'a session started after leaving Reader is stopped instead of navigating in the background');
  const open = sliceBetween(reader, '  private async openPlayerFromFloating(): Promise<void> {', '  private skipFloatingSentence(direction: number): void {');
  assert.equal((open.match(/this\.pageVisible/g) || []).length, 2, 'both before and after async progress persistence the page must still be visible before pushing Player');
});
