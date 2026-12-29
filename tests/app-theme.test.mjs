import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  APP_THEME_BACKGROUNDS,
  APP_THEME_ACCENTS,
  APP_THEME_DARK_LUMINANCE,
  APP_THEME_DEFAULT,
  APP_THEME_KEYS,
  APP_THEME_STORAGE_KEY,
  ICON_LIGHT_STROKE,
  ICON_NORMAL_STROKE,
  appThemeFor,
  ensureThemeContrast,
  iconTintMatrix,
  readerThemeBackground,
  themeContrast,
  themeLuminance
} from '../entry/src/main/ets/model/AppTheme.ts';
import { readerThemeIsDark, readerThemePalette } from '../entry/src/main/ets/model/ReaderTheme.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = (relative) => readFileSync(root + relative, 'utf8');
const tokens = (file) => source('entry/src/main/ets/' + file);

const themeSource = tokens('model/ReaderTheme.ts');
const pureBlock = themeSource.match(/READER_PURE_THEMES: string\[\] = \[([\s\S]*?)\];/)[1];
const textureBlock = themeSource.match(/READER_TEXTURE_THEMES: string\[\] = \[([\s\S]*?)\];/)[1];
const quoted = (block) => Array.from(block.matchAll(/'([^']+)'/g), (match) => match[1]);
const readerKeys = quoted(pureBlock).concat(quoted(textureBlock));

function contrastPairs(theme) {
  const pairs = [];
  for (const surface of ['bg', 'surface', 'surfaceAlt', 'field']) {
    pairs.push([`text on ${surface}`, theme.text, theme[surface]]);
    pairs.push([`muted on ${surface}`, theme.muted, theme[surface]]);
    pairs.push([`accent on ${surface}`, theme.accent, theme[surface]]);
    pairs.push([`dangerText on ${surface}`, theme.dangerText, theme[surface]]);
  }
  pairs.push(['accent on accentSoft', theme.accent, theme.accentSoft]);
  pairs.push(['dangerText on dangerSoft', theme.dangerText, theme.dangerSoft]);
  pairs.push(['onPrimary on primary', theme.onPrimary, theme.primary]);
  pairs.push(['onPrimary on danger', theme.onPrimary, theme.danger]);
  return pairs;
}

test('N105/N106: app theme catalogue mirrors all 17 reader backgrounds, including textures', () => {
  assert.deepEqual(APP_THEME_KEYS, readerKeys);
  assert.equal(APP_THEME_KEYS.length, 17);
  for (const key of APP_THEME_KEYS) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = themeSource.match(new RegExp(`(?:'${escaped}'|${escaped}): \\{ bg: '(#[0-9a-fA-F]{6})'`));
    assert.ok(match, 'reader palette has bg for ' + key);
    assert.equal(APP_THEME_BACKGROUNDS[key], match[1].toLowerCase());
    assert.equal(appThemeFor(key).bg, match[1].toLowerCase());
  }
  assert.equal(APP_THEME_DEFAULT, 'paper');
  assert.equal(APP_THEME_STORAGE_KEY, 'appThemeKey');
  assert.equal(appThemeFor('not-a-theme').bg, '#f1eddf');
  assert.equal(appThemeFor('').bg, '#f1eddf');
});

test('N105/N106: night uses light chrome while the other built-in themes use dark chrome', () => {
  assert.equal(appThemeFor('night').dark, true);
  for (const key of APP_THEME_KEYS.filter((item) => item !== 'night')) {
    assert.equal(appThemeFor(key).dark, false, key);
  }
  assert.ok(themeLuminance('#222823') < 0.175);
  assert.ok(themeLuminance('#f1eddf') >= 0.175);
});

test('N105/N106: custom backgrounds normalize like ReaderTheme and unsafe keys fall back', () => {
  assert.equal(appThemeFor('custom:#abc').bg, '#aabbcc');
  assert.equal(appThemeFor('custom:#ABCDEF').bg, '#abcdef');
  assert.equal(appThemeFor('custom: #A1B2C3').bg, '#a1b2c3');
  assert.equal(readerThemeBackground('custom:#A1B2C3'), '#a1b2c3');
  assert.equal(appThemeFor('custom:#12345').bg, '#f1eddf');
  assert.equal(appThemeFor('custom:not-a-colour').bg, '#f1eddf');
  assert.equal(appThemeFor('custom:#000').dark, true);
  assert.equal(appThemeFor('custom:#666666').dark, true);
  assert.equal(appThemeFor('custom:#ffffff').bg, '#ffffff');
  assert.equal(appThemeFor('custom:#ffffff').dark, false);
});

test('N105/N106: all built-in backgrounds keep text, muted text, accents and buttons at >=4.5:1', () => {
  for (const key of APP_THEME_KEYS) {
    const theme = appThemeFor(key);
    for (const [label, fg, bg] of contrastPairs(theme)) {
      const ratio = themeContrast(fg, bg);
      assert.ok(ratio >= 4.5, `${key} ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}`);
    }
    // Borders must remain a visible separator on both the page and the card.
    assert.ok(theme.border !== theme.bg, key + ' border distinct from page');
    assert.ok(theme.border !== theme.surface, key + ' border distinct from card');
    assert.ok(themeContrast(theme.statusInk, theme.bg) >= 3, key + ' status ink');
  }
});

test('N105/N106: every custom colour (including mid-grey and 3x3x3x3 grid) keeps every text role at >=4.5:1', () => {
  const custom = ['#000000', '#222222', '#444444', '#555555', '#666666', '#747474', '#777777', '#888888',
    '#999999', '#aaaaaa', '#bbbbbb', '#cccccc', '#dddddd', '#eeeeee', '#ffffff', '#123456', '#773344',
    '#336655', '#f0e0d0', '#006699', '#7a7a7a', '#7b7b7b', '#800000', '#008000', '#0000ff', '#ff00ff',
    '#ffff00', '#00ffff'];
  for (let r = 0; r <= 255; r += 51) {
    for (let g = 0; g <= 255; g += 51) {
      for (let b = 0; b <= 255; b += 51) {
        custom.push('#' + [r, g, b].map((value) => value.toString(16).padStart(2, '0')).join(''));
      }
    }
  }
  for (const hex of custom) {
    const theme = appThemeFor('custom:' + hex);
    for (const [label, fg, bg] of contrastPairs(theme)) {
      const ratio = themeContrast(fg, bg);
      assert.ok(ratio >= 4.5, `${hex} ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)} (dark=${theme.dark})`);
    }
    assert.ok(themeContrast(theme.statusInk, theme.bg) >= 3, hex + ' status ink');
  }
});

test('N105/N106: contrast guard remains deterministic and preserves a readable preferred ink', () => {
  const first = appThemeFor('custom:#666666');
  const second = appThemeFor('custom:#666666');
  assert.deepEqual(first, second);
  assert.notEqual(first.surface, first.surfaceAlt);
  assert.ok(themeContrast(first.text, first.surface) >= 4.5);
  assert.equal(ensureThemeContrast('#5b6854', '#ffffff', 4.8), '#5b6854');
  const guarded = ensureThemeContrast('#e8e8e8', '#f7f7f7', 4.5);
  assert.ok(themeContrast(guarded, '#f7f7f7') >= 4.5);
});

test('N105/N106: the theme reaches every major page, sheet and reusable chrome component', () => {
  const linked = ['pages/Index.ets', 'pages/Reader.ets', 'pages/Settings.ets', 'components/ListeningPanel.ets',
    'pages/Player.ets', 'pages/VoiceManager.ets', 'pages/CastLibrary.ets', 'pages/AnalysisSettings.ets',
    'pages/ReplacementRules.ets', 'pages/ReadingRecords.ets'];
  for (const file of linked) {
    const text = tokens(file);
    assert.match(text, /from '\.\.\/model\/AppTheme'/, file + ' imports AppTheme');
    assert.match(text, /@StorageLink\('appThemeKey'\) themeKey/, file + ' shares appThemeKey');
    assert.match(text, /appThemeFor\(this\.themeKey\)/, file + ' derives tokens from appThemeKey');
    if (file.startsWith('pages/')) {
      assert.match(text, /WindowStyle\.apply\(/, file + ' updates the system bars');
    }
  }
  for (const file of ['components/AppIcon.ets', 'components/PageHeader.ets', 'components/ColorWheel.ets', 'components/HsvColorPicker.ets']) {
    const text = tokens(file);
    assert.match(text, /appThemeFor\(this\.themeKey\)/, file + ' derives tokens from appThemeKey');
    assert.match(text, /@StorageProp\('appThemeKey'\)/, file + ' observes appThemeKey');
  }
  const reader = tokens('pages/Reader.ets');
  assert.match(reader, /private surface\(\): string \{ return this\.tv\(\)\.surface; \}/);
  assert.match(reader, /private bodyFg\(\): string/);
  assert.ok((reader.match(/this\.bodyFg\(\)/g) || []).length >= 2, 'reading body keeps its readable ink');
  assert.match(reader, /this\.themeKey = next/);
  for (const file of ['pages/Index.ets', 'pages/Settings.ets', 'components/ListeningPanel.ets', 'pages/Player.ets',
    'pages/VoiceManager.ets', 'pages/CastLibrary.ets', 'pages/AnalysisSettings.ets', 'pages/ReplacementRules.ets',
    'pages/ReadingRecords.ets']) {
    assert.match(tokens(file), /\.backgroundColor\(this\.tv\(\)\.bg\)/, file + ' page background follows the reading theme');
  }
  const appIcon = tokens('components/AppIcon.ets');
  assert.match(appIcon, /new ColorFilter\(iconTintMatrix\(this\.themeGlyph\(\), this\.lightAsset\(\)\)\)/);
  assert.match(appIcon, /\.colorFilter\(this\.tint\(\)\)/);
  assert.match(appIcon, /this\.light \|\| appThemeFor\(this\.themeKey\)\.dark/);
  assert.doesNotMatch(appIcon, /\(this\.light \|\| appThemeFor\(this\.themeKey\)\.dark\) \? '-light'/);
  assert.doesNotMatch(reader, /light: this\.dark\(\)/);
  assert.match(reader, /this\.themeKey = Library\.style\.theme; this\.theme = Library\.style\.theme; this\.customBgColor = readerThemeColor\(Library\.style\.theme\)/);
});

function applyTint(matrix, rgb) {
  return [0, 1, 2].map((row) => matrix[row * 5] * rgb[0] + matrix[row * 5 + 1] * rgb[1] + matrix[row * 5 + 2] * rgb[2] + matrix[row * 5 + 4]);
}
const rgb = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));

test('N124: every background keeps its own hue on cards, accents and icons', () => {
  for (const key of APP_THEME_KEYS) {
    const theme = appThemeFor(key);
    assert.equal(APP_THEME_ACCENTS[key], readerThemePalette(key).accent, key + ' curated accent mirrors reader palette');
    assert.equal(theme.icon, theme.accent, key + ' icons use the readable accent');
    assert.notEqual(theme.surface, theme.bg, key + ' card is tinted rather than equal to page');
    assert.notEqual(theme.accentSoft, theme.bg, key + ' selected chip is tinted');
    assert.ok(themeContrast(theme.surface, theme.bg) >= 1.02, key + ' card visibly separates from page: ' + themeContrast(theme.surface, theme.bg).toFixed(2));
    assert.ok(themeContrast(theme.icon, theme.bg) >= 4.5, key + ' icon readable on page');
    assert.ok(themeContrast(theme.icon, theme.surface) >= 4.5, key + ' icon readable on card');
  }
  assert.notEqual(appThemeFor('blue').accent, appThemeFor('rose').accent);
  assert.notEqual(appThemeFor('blue').surface, appThemeFor('rose').surface);
  assert.notEqual(appThemeFor('blue').accentSoft, appThemeFor('rose').accentSoft);
  assert.notEqual(appThemeFor('sand').surface, appThemeFor('blue').surface);
});

test('N124: icon tint maps each known SVG stroke to its theme colour without touching alpha', () => {
  for (const key of APP_THEME_KEYS) {
    const theme = appThemeFor(key);
    for (const lightSource of [false, true]) {
      const matrix = iconTintMatrix(theme.icon, lightSource);
      assert.equal(matrix.length, 20, key + ' 4x5 ColorFilter matrix');
      assert.deepEqual(matrix.slice(15, 20), [0, 0, 0, 1, 0], key + ' alpha row preserved');
      const source = rgb(lightSource ? ICON_LIGHT_STROKE : ICON_NORMAL_STROKE);
      const mapped = applyTint(matrix, source);
      const expected = rgb(theme.icon);
      mapped.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9, key + ' stroke maps to icon token'));
    }
  }
  assert.equal(iconTintMatrix('#456674', false).length, 20);
  assert.ok(iconTintMatrix('#ffffff', false).some((value) => value > 1), 'channel scaling may exceed 1 for dark source');
  assert.equal(iconTintMatrix('#000000', false)[0], 0);
});

test('N124: custom mid-tone backgrounds agree between reader ink and app chrome', () => {
  for (const hex of ['#000000', '#222222', '#444444', '#595959', '#666666', '#747474', '#777777', '#7a7a7a', '#888888', '#999999', '#aaaaaa', '#ffffff', '#123456', '#773344', '#006699']) {
    const key = 'custom:' + hex;
    assert.equal(appThemeFor(key).dark, readerThemeIsDark(key), hex + ' light/dark decision');
    assert.equal(APP_THEME_DARK_LUMINANCE, 0.175);
  }
  assert.equal(appThemeFor('custom:#666666').dark, true);
  assert.equal(appThemeFor('custom:#777777').dark, false);
});

test('N105/N106: retired ad-hoc page backgrounds are gone and cover/selection colours stay fixed', () => {
  for (const file of ['pages/Settings.ets', 'pages/Player.ets', 'pages/VoiceManager.ets', 'pages/AnalysisSettings.ets',
    'pages/ReplacementRules.ets', 'pages/ReadingRecords.ets', 'components/ListeningPanel.ets', 'pages/CastLibrary.ets']) {
    const text = tokens(file);
    assert.ok(!text.includes('#f3f5f2'), file + ' no old fixed root background');
    assert.ok(!text.includes('#fdfcf8'), file + ' no old fixed paper panel background');
  }
  const index = tokens('pages/Index.ets');
  assert.match(index, /#f6f4ed/);
  assert.match(index, /#ee8a2b/);
  assert.match(index, /\.backgroundColor\(this\.tv\(\)\.bg\)/);
  assert.match(index, /this\.tv\(\)\.surfaceAlt/);
});
