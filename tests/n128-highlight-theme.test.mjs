import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LISTENING_HIGHLIGHT_CUSTOM_CORE,
  LISTENING_HIGHLIGHT_CUSTOM_DOT,
  LISTENING_HIGHLIGHT_DOT,
  LISTENING_HIGHLIGHT_SWATCH,
  highlightSwatchRowWidth
} from '../entry/src/main/ets/model/ListeningPanelLayout.ts';
import { APP_THEME_BACKGROUNDS, appThemeFor } from '../entry/src/main/ets/model/AppTheme.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const panel = read('entry/src/main/ets/components/ListeningPanel.ets');
const reader = read('entry/src/main/ets/pages/Reader.ets');

function blockAfter(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, 'missing source block: ' + marker);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') { depth++; }
    else if (source[i] === '}') { depth--; if (depth === 0) { return source.slice(start, i + 1); } }
  }
  assert.fail('unbalanced source block: ' + marker);
}

test('N128 five highlight circles share one 30vp visual diameter inside 44vp touch wrappers', () => {
  assert.equal(LISTENING_HIGHLIGHT_DOT, 30);
  assert.equal(LISTENING_HIGHLIGHT_CUSTOM_DOT, 30);
  assert.equal(LISTENING_HIGHLIGHT_CUSTOM_CORE, 14);
  assert.equal(LISTENING_HIGHLIGHT_SWATCH, 44);
  assert.equal(LISTENING_HIGHLIGHT_DOT, LISTENING_HIGHLIGHT_CUSTOM_DOT);
  assert.ok(LISTENING_HIGHLIGHT_DOT < LISTENING_HIGHLIGHT_SWATCH, 'preset visual dots stay smaller than their 44vp touch wrappers');
  assert.ok(LISTENING_HIGHLIGHT_CUSTOM_DOT < LISTENING_HIGHLIGHT_SWATCH, 'custom outer dot stays smaller than its 44vp touch wrapper');
  assert.ok(LISTENING_HIGHLIGHT_CUSTOM_CORE < LISTENING_HIGHLIGHT_CUSTOM_DOT, 'custom core must stay inside the rainbow ring');
  assert.equal(highlightSwatchRowWidth(), 252);

  const row = blockAfter(panel, '@Builder highlightRow()');
  assert.match(row, /ForEach\(\['#dce6c9', '#f4dfad', '#d5e6f3', '#efd6e0'\], \(color: string, index: number\) =>/);
  assert.match(row, /\.id\('speechHighlightDot_' \+ index\)[\s\S]{0,260}?\.width\(LISTENING_HIGHLIGHT_DOT\)\s*\.height\(LISTENING_HIGHLIGHT_DOT\)\s*\.backgroundColor\(color\)\s*\.borderRadius\(LISTENING_HIGHLIGHT_DOT \/ 2\)/);
  assert.match(row, /\.id\('speechHighlightSwatch_' \+ index\)\s*\.width\(44\)\s*\.height\(44\)/);
  assert.match(row, /\.id\('speechHighlightCustomDot'\)\s*\.width\(LISTENING_HIGHLIGHT_CUSTOM_DOT\)\s*\.height\(LISTENING_HIGHLIGHT_CUSTOM_DOT\)\s*\.borderRadius\(LISTENING_HIGHLIGHT_CUSTOM_DOT \/ 2\)[\s\S]{0,260}?sweepGradient\(/);
  assert.match(row, /\.id\('speechHighlightCustomCore'\)\.width\(LISTENING_HIGHLIGHT_CUSTOM_CORE\)\.height\(LISTENING_HIGHLIGHT_CUSTOM_CORE\)/);
  assert.match(row, /\.id\('speechHighlightColor'\)\s*\.width\(44\)\s*\.height\(44\)/);
  assert.doesNotMatch(row, /\.width\(26\)|\.width\(12\)/, 'the old mismatched custom rainbow (26) and core (12) sizes are gone');
});

test('N128/N129 entering the custom background screen keeps the current named global theme while editing until saved', () => {
  const match = reader.match(/private openCustomBackground\(\): void \{([^\n]*)\}/);
  assert.ok(match, 'openCustomBackground must stay a single-line method');
  const body = match[1];
  assert.match(body, /this\.customBgColor = this\.bg\(\);/);
  assert.match(body, /this\.styleSection = 4;/);
  assert.doesNotMatch(body, /applyCustomBackground|themeKey|Library\.style/, 'opening must not convert appThemeKey to custom:<current hex>');

  const apply = blockAfter(reader, 'private applyCustomBackground(');
  assert.match(apply, /const theme = 'custom:' \+ hex;/);
  assert.match(apply, /this\.theme = theme;/);
  assert.match(apply, /this\.themeKey = theme;/);
  assert.match(apply, /Library\.style\.theme = theme;/);
  const section = blockAfter(reader, '} else if (this.styleSection === 4) {');
  assert.match(section, /onColorChange: \(hex: string\): void => \{ this\.customBgColor = hex; \}/);
  assert.doesNotMatch(section, /applyCustomBackground\(/, 'N129 edits a draft and must not publish a custom theme on every color change');
  const editorHeader = blockAfter(reader, 'if (this.styleSection === 4) {');
  assert.ok(editorHeader.includes("id('readingBgBack')") && editorHeader.includes('this.closeCustomBackground()'));
  assert.ok(editorHeader.includes("id('readingBgSave')") && editorHeader.includes('this.saveCustomBackground()'));
  assert.match(reader, /private saveCustomBackground\(\): void \{[\s\S]{0,220}?this\.applyCustomBackground\(hex\);[\s\S]{0,120}?this\.showStyle = false;/);
  assert.match(reader, /\.id\('readingStylePanel'\)[\s\S]*?\.backgroundColor\(this\.surface\(\)\)/);
  assert.match(section, /\.fontColor\(this\.tv\(\)\.muted\)/);
  assert.match(reader, /\.id\('readingTheme_custom'\)[\s\S]*?\.onClick\(\(\) => this\.openCustomBackground\(\)\)/);
});

test('N128 named paper/blue/rose/night tokens stay intact instead of being replaced by custom-derived tokens on entry', () => {
  const expected = {
    paper: { bg: '#f1eddf', surface: '#f6f4eb', primary: '#566c50' },
    blue: { bg: '#dae5ec', surface: '#e8eff3', primary: '#496b7a' },
    rose: { bg: '#efdfdf', surface: '#f5ebeb', primary: '#8a5d6c' },
    night: { bg: '#222823', surface: '#303631', primary: '#6b7761', accent: '#a7bb98' }
  };
  for (const [key, want] of Object.entries(expected)) {
    const named = appThemeFor(key);
    assert.equal(named.key, key);
    assert.equal(named.bg, want.bg);
    assert.equal(named.surface, want.surface);
    assert.equal(named.primary, want.primary);
    if (want.accent) { assert.equal(named.accent, want.accent); }
    const custom = appThemeFor('custom:' + APP_THEME_BACKGROUNDS[key]);
    assert.notEqual(custom.key, named.key, 'custom-derived tokens must not pretend to be the named global theme');
    assert.notEqual(custom.primary, named.primary, key + ' primary would drift if openCustomBackground prematurely converted the theme');
    assert.notEqual(custom.accent, named.accent, key + ' accent would drift if openCustomBackground prematurely converted the theme');
  }
});

test('N128 device regression covers paper/blue/rose/night highlight geometry and custom-entry theme preservation', () => {
  const script = read('tests/N128HighlightThemeRegression.ps1');
  for (const token of [
    'readingTheme_', 'speechHighlightDot_', 'speechHighlightCustomDot', 'speechHighlightCustomCore',
    'readingTheme_custom', 'readingBgRect', 'n128-', 'PASS: N128'
  ]) {
    assert.ok(script.includes(token), 'missing N128 device marker: ' + token);
  }
  assert.ok(script.includes("'paper', 'blue', 'rose', 'night'"), 'device script must exercise the four required themes');
  assert.ok(script.includes('("readingTheme_" + $theme)'), 'device script must select each named theme dynamically');
  assert.ok([...Buffer.from(script)].every((byte) => byte < 128), 'N128 PowerShell script must stay ASCII');
});
