import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const reader = read('../entry/src/main/ets/pages/Reader.ets');
const listening = read('../entry/src/main/ets/pages/Listening.ets');
const voice = read('../entry/src/main/ets/pages/VoiceManager.ets');
const index = read('../entry/src/main/ets/pages/Index.ets');
const rules = read('../entry/src/main/ets/pages/ReplacementRules.ets');
const player = read('../entry/src/main/ets/pages/Player.ets');
const theme = read('../entry/src/main/ets/model/AppTheme.ts');
const windowStyle = read('../entry/src/main/ets/service/WindowStyle.ets');
const lineContaining = (source, needle) => {
  const found = source.split('\n').find((line) => line.includes(needle));
  assert.ok(found, `expected a line containing ${needle}`);
  return found;
};

test('N143: scrim compositing and separate navigation-bar forecolor are supported', () => {
  assert.match(theme, /export function scrimOver\(base: string, scrim: string\): string \{/);
  assert.ok(theme.includes('mixThemeColors(base, PURE_BLACK, alpha)'));
  assert.match(windowStyle, /navigationForeground: string = foreground/);
  assert.ok(windowStyle.includes('navigationBarContentColor: navigationForeground'));
  assert.ok(windowStyle.includes('current.setWindowBackgroundColor(navigation)'), 'the bottom navigation band must follow the bottom-nearest colour');
});

test('N143: Reader bars follow the nearest visible surface for each layer (including image masks)', () => {
  assert.match(reader, /@State @Watch\('onControlsChanged'\) controls: boolean = false;/);
  assert.match(reader, /private onControlsChanged\(\): void \{ this\.pauseBackground\(\); this\.applyWindowStyle\(\); \}/);
  assert.match(reader, /private pageTopColor\(\): string \{ return this\.hasImageBackground\(\) \? READER_IMAGE_WINDOW_BG : this\.bg\(\); \}/);
  assert.match(reader, /private pageTopInk\(top: string\): string \{\s*return this\.hasImageBackground\(\) \? READER_IMAGE_INK : ensureThemeContrast\(this\.tv\(\)\.text, top, 4\.5\);/);
  const apply = reader.slice(reader.indexOf('  private applyWindowStyle(): void {'), reader.indexOf('  onPageShow(): void {'));
  // N147: the top toolbar and every sheet are inset floating cards, so both
  // system bars follow the page (or its scrim) around the card. Only the
  // bottom control bar still anchors a solid surface navigation band.
  assert.match(apply, /if \(this\.drawer \|\| this\.showSearch\) \{\s*const top: string = scrimOver\(pageTop, '#66000000'\);\s*WindowStyle\.apply\(top, this\.pageTopInk\(top\), top, this\.pageTopInk\(top\)\);\s*return;\s*\}/);
  assert.match(apply, /if \(this\.showListening\) \{\s*const top: string = scrimOver\(pageTop, '#33000000'\);\s*WindowStyle\.apply\(top, this\.pageTopInk\(top\), top, this\.pageTopInk\(top\)\);\s*return;\s*\}/);
  assert.match(apply, /if \(this\.showStyle \|\| this\.showNote \|\| this\.showReplace \|\| this\.showMore\) \{\s*WindowStyle\.apply\(pageTop, pageInk, pageTop, pageInk\);\s*return;\s*\}/);
  assert.ok(apply.includes('const pageInk: string = this.pageTopInk(pageTop);'));
  assert.ok(apply.includes('if (this.controls) { WindowStyle.apply(pageTop, pageInk, surface, ink); return; }'));
  assert.ok(apply.includes('WindowStyle.apply(pageTop, pageInk, pageTop, pageInk);'));
});

test('N143: directory and Reader sheets reapply the system-bar palette on appear and dismissal', () => {
  const show = reader.slice(reader.indexOf('  private showDirectory('), reader.indexOf('  private selectText('));
  assert.match(show, /this\.drawer = true; this\.applyWindowStyle\(\);/);
  assert.match(show, /this\.drawer = false; this\.applyWindowStyle\(\);/);
  const choose = reader.slice(reader.indexOf('  private chooseTheme('), reader.indexOf('  // N128:'));
  assert.match(choose, /this\.theme = next; this\.themeKey = next;[\s\S]*this\.applyWindowStyle\(\);/);
  const custom = reader.slice(reader.indexOf('  private applyCustomBackground('), reader.indexOf('  private closeCustomBackground('));
  assert.match(custom, /this\.theme = theme; this\.themeKey = theme;[\s\S]*this\.applyWindowStyle\(\);/);
  for (const id of ['showStyle', 'showReplace', 'showListening', 'showSearch', 'showNote']) {
    const call = lineContaining(reader, `bindSheet($$this.${id}`);
    assert.match(call, /onWillAppear\s*:/, `${id} must apply the sheet palette before appearing`);
    assert.match(call, /onWillDisappear\s*:/, `${id} must restore the reading palette after dismissal`);
  }
});

test('N143: Listening and VoiceManager top bars follow their own dimmed page and sheets', () => {
  assert.ok(listening.includes("WindowStyle.apply(open ? '#c2c4c2' : '#f3f5f2', '#34392e', open ? '#fafbf7' : '#f3f5f2')"));
  const sheetBack = listening.slice(listening.indexOf('bindSheet($$this.colorSheet'), listening.indexOf('@Builder', listening.indexOf('bindSheet($$this.colorSheet')));
  const voiceBack = listening.slice(listening.indexOf('bindSheet($$this.voiceSheet'));
  for (const call of [sheetBack, voiceBack]) {
    assert.ok(call.includes("backgroundColor: '#fafbf7'"));
  }
  assert.ok(voice.includes("const top: string = open ? scrimOver(t.bg, '#33000000') : t.bg;"));
  assert.ok(voice.includes('ensureThemeContrast(t.text, top, 4.5)'));
  assert.ok(voice.includes('WindowStyle.apply(top, topInk, open ? t.surface : t.bg, open ? t.text : t.statusInk);'));
});

test('N143: all Index sheets, ReplacementRules and Player listening sheet dim the top system band', () => {
  assert.ok(index.includes('private applySheetWindowStyle(): void {'));
  assert.ok(index.includes('const top: string = scrimOver(t.bg, t.scrim);'));
  assert.ok(index.includes('WindowStyle.apply(top, ensureThemeContrast(t.text, top, 4.5), t.bg, t.text);'));
  assert.ok(index.includes('private restoreWindowStyle(): void { const t: AppThemeTokens = this.tv(); WindowStyle.apply(t.bg, t.statusInk); }'));
  for (const id of ['renameSheet', 'deleteSheet', 'exportSheet', 'groupCreateSheet', 'sortSheet']) {
    const call = lineContaining(index, `bindSheet($$this.${id}`);
    assert.match(call, /onWillAppear: \(\): void => this\.applySheetWindowStyle\(\)/, `${id} must dim the top before appearing`);
    assert.match(call, /onWillDisappear: \(\): void => this\.restoreWindowStyle\(\)/, `${id} must restore the status band after dismissal`);
  }
  const editor = lineContaining(rules, 'bindSheet($$this.showEditor');
  assert.match(editor, /onWillAppear: \(\): void => this\.applyEditorWindowStyle\(\)/);
  assert.match(rules, /private applyEditorWindowStyle\(\): void \{/);
  const playerSheet = lineContaining(player, 'bindSheet($$this.showListening');
  assert.match(playerSheet, /const top: string = scrimOver\(t\.bg, '#33000000'\);/);
  assert.match(playerSheet, /WindowStyle\.apply\(top, ensureThemeContrast\(t\.text, top, 4\.5\), t\.bg, t\.text\)/);
  assert.match(playerSheet, /onWillDisappear: \(\): void => \{ this\.listeningColorOpen = false; const t(?:: AppThemeTokens)? = this\.tv\(\); WindowStyle\.apply\(t\.bg, t\.statusInk\); \}/);
});
