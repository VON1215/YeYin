import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appThemeFor } from '../entry/src/main/ets/model/AppTheme.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = (relative) => readFileSync(root + relative, 'utf8');
const oneLine = (text) => text.replace(/\s+/g, ' ');

const reader = source('entry/src/main/ets/pages/Reader.ets');
const listening = source('entry/src/main/ets/components/ListeningPanel.ets');
const appIcon = source('entry/src/main/ets/components/AppIcon.ets');
const script = source('tests/N124ThemeFollowRegression.ps1');

test('N124: every named overlay surface is bound to the live theme token', () => {
  const cases = [
    ['directoryDrawer', /\.id\('directoryDrawer'\)[^\n]*\.backgroundColor\(this\.surface\(\)\)/],
    ['readingStylePanel', /\.id\('readingStylePanel'\)[^\n]*\.backgroundColor\(this\.surface\(\)\)/],
    ['readingMorePanel', /\.id\('readingMorePanel'\)[^\n]*\.backgroundColor\(this\.surface\(\)\)/],
    ['replacementPanel', /\.id\('replacementPanel'\)[^\n]*\.backgroundColor\(this\.surface\(\)\)/],
    ['readerBottomControls', /\.id\('readerBottomControls'\)[^\n]*\.backgroundColor\(this\.surface\(\)\)/],
    ['readerBookSettings', /\.id\('readerBookSettings'\)[^\n]*\.backgroundColor\(this\.buttonBg\(\)\)/],
    ['replacementNew', /\.id\('replacementNew'\)[^\n]*\.backgroundColor\(this\.tv\(\)\.primary\)/],
    ['readingPlus control', /\.id\('readingPlus_' \+ kind\)[^\n]*\.backgroundColor\(this\.buttonBg\(\)\)/]
  ];
  for (const [label, pattern] of cases) assert.match(reader, pattern, label + ' uses its theme surface/field/primary token');
  assert.match(listening, /\.id\('speechHighlights'\)[^\n]*\.backgroundColor\(this\.tv\(\)\.surface\)/, 'speechHighlights uses the listening panel theme surface');

  // The six requested sub-pages are all rendered by one of those live surfaces.
  for (const marker of ['readingCustomLayout', 'readingFontPicker', 'readingMoreBackgrounds', 'readingTheme_custom', 'readingStyleClose', 'readingStyleBack']) {
    assert.match(reader, new RegExp("id\\('" + marker + "'\\)"), marker + ' remains a real control in Reader.ets');
  }
  // Font cards are the only two live surface choices in the picker.
  assert.match(reader, /\.backgroundColor\(this\.fontFamily === option\.family \? this\.tv\(\)\.accentSoft : this\.buttonBg\(\)\)/);
});

test('N124: automatic dark theming goes through ColorFilter and leaves only semantic callers passing light', () => {
  assert.match(appIcon, /new ColorFilter\(iconTintMatrix\(this\.themeGlyph\(\), this\.lightAsset\(\)\)\)/);
  assert.match(appIcon, /\.colorFilter\(this\.tint\(\)\)/);
  assert.doesNotMatch(reader, /light:\s*this\.(dark|pageDark)\(\)/);
  // `light: true` remains valid for glyphs drawn on a filled primary/danger surface.
  assert.match(oneLine(reader), /AppIcon\(\{ name: this\.sessionPlaying \? 'pause' : 'play', iconSize: 15, light: true \}\);/);
  // N134 restores the independent stop X with a light glyph on primary; the
  // builder must keep that explicit light override instead of using pageDark().
  const build = reader.slice(reader.lastIndexOf('  build() {'));
  assert.ok(build.includes('this.floatingStopButton()'), 'the independent stop X is rendered while a session is active');
  assert.ok(reader.includes("id('readerFloatingStop')") && reader.includes("AppIcon({ name: 'x', iconSize: 22, light: true })"), 'the stop X keeps its explicit light glyph');
});

test('N124: all bundled monochrome SVGs use exactly the two tint source strokes', () => {
  const dir = root + 'entry/src/main/resources/rawfile/icons/';
  const files = readdirSync(dir).filter((name) => name.endsWith('.svg'));
  let normal = 0;
  let light = 0;
  for (const name of files) {
    const svg = readFileSync(dir + name, 'utf8');
    const strokes = [...svg.matchAll(/(?:stroke|fill)="#([0-9a-fA-F]{6})"/g)].map((match) => match[1].toLowerCase());
    assert.ok(strokes.length > 0, name + ' has a stroke');
    if (name.endsWith('-light.svg')) {
      light++;
      assert.deepEqual([...new Set(strokes)], ['e8ede2'], name + ' uses the light source stroke');
    } else {
      normal++;
      assert.deepEqual([...new Set(strokes)], ['435142'], name + ' uses the normal source stroke');
    }
  }
  assert.equal(normal, 34);
  assert.equal(light, 34);
});

test('N124: device regression covers every named page in blue, switches theme and restores it', () => {
  const blue = appThemeFor('blue');
  const rose = appThemeFor('rose');
  const night = appThemeFor('night');
  const hex = (value) => value.slice(1);
  const bgCheck = (id, value) => new RegExp("Wait-Bg '" + id + "' '" + hex(value) + "'");

  assert.match(script, /\. \(Join-Path \$PSScriptRoot 'AudioSessionUi\.ps1'\)/);
  assert.doesNotMatch(script, /&\s*devecocli\b/, 'uses DeviceUi helper entry points instead of undocumented direct CLI calls');
  assert.match(script, /aa force-stop com\.jianye\.reader/);
  assert.match(script, /Open-FixtureBook \$Device 'punctuation-layout' 0/);

  for (const [id, value] of [
    ['readerContent', blue.bg],
    ['readingStylePanel', blue.surface],
    ['readingMorePanel', blue.surface],
    ['readingMorePanel', blue.surface],
    ['replacementPanel', blue.surface],
    ['directoryDrawer', blue.surface],
    ['speechHighlights', blue.surface],
    ['readerBookSettings', blue.field],
    ['readingPlus_1', blue.field],
    ['replacementNew', blue.primary]
  ]) assert.match(script, bgCheck(id, value), 'blue ' + id + ' expected #' + hex(value));
  assert.match(script, /Assert-BgOneOf 'readerFontOption_system' @\('f3f7f9', 'ccd8df'\)/);

  for (const [id, value] of [
    ['readerContent', rose.bg],
    ['readingStylePanel', rose.surface],
    ['directoryDrawer', rose.surface],
    ['readerContent', night.bg],
    ['readingStylePanel', night.surface],
    ['readingMorePanel', night.surface],
    ['readerBookSettings', night.field],
    ['replacementPanel', night.surface],
    ['replacementNew', night.primary],
    ['directoryDrawer', night.surface],
    ['speechHighlights', night.surface]
  ]) assert.match(script, bgCheck(id, value), 'later theme ' + id + ' expected #' + hex(value));

  for (const shot of [
    'n124-blue-more-backgrounds', 'n124-blue-custom-typography', 'n124-blue-font-picker',
    'n124-blue-more-panel', 'n124-blue-replacement', 'n124-blue-directory', 'n124-blue-listening',
    'n124-rose-more-backgrounds', 'n124-rose-directory',
    'n124-night-more-backgrounds', 'n124-night-more-panel', 'n124-night-replacement',
    'n124-night-directory', 'n124-night-listening'
  ]) assert.match(script, new RegExp("Save-Shot '" + shot + "'"), 'screenshot for ' + shot);

  // The starting theme is read before the first selection and restored on the
  // success path and, best effort, from a finally cleanup after a failure.
  assert.match(script, /\$originalBgHex = Get-ThemeHex 'readerContent'/);
  assert.match(script, /\$originalTheme = \$selected\.id/);
  assert.match(script, /Click-UiNode \$Device \(Wait-UiNode \$Device \$originalTheme 8\)/);
  assert.match(script, /finally \{/);
  assert.match(script, /cleanup could not restore/);
});

test('N124: regression script is ASCII-only so Windows PowerShell 5 parses literals consistently', () => {
  for (let index = 0; index < script.length; index++) {
    const code = script.charCodeAt(index);
    assert.ok(code <= 0x7f, 'non-ASCII character at offset ' + index + '; the replacement label uses explicit code points');
  }
  assert.match(oneLine(script), /\$checkMark = \[string\]\[char\]0x2713/);
  assert.match(oneLine(script), /0x672C, 0x4E66, 0x66FF, 0x6362, 0x89C4, 0x5219/);
});

test('N124: the custom typography device probe targets an adjust control rendered in section 1', () => {
  const customStart = reader.indexOf("} else if (this.styleSection === 1) {");
  const customEnd = reader.indexOf("} else if (this.styleSection === 2) {", customStart);
  assert.ok(customStart >= 0 && customEnd > customStart, 'Reader still has a dedicated custom typography section');
  const custom = reader.slice(customStart, customEnd);
  const kinds = [...custom.matchAll(/this\.adjust\('[^']+', (\d),/g)].map((match) => Number(match[1]));
  assert.deepEqual(kinds, [1, 2, 3, 4, 5, 6, 7], 'section 1 renders 字间距..页脚边距 only');
  assert.ok(!kinds.includes(0), 'readingPlus_0 (字号) is not in the custom typography section');
  assert.match(custom, /this\.adjust\('[^']+', 1, /, '字间距 uses the first custom adjust row');
  assert.match(script, /Wait-Bg 'readingPlus_1' 'f3f7f9' 'blue custom typography button'/);
  assert.doesNotMatch(script, /Wait-Bg 'readingPlus_0'/, 'do not wait for the main-tab font-size control on the custom section');
});
