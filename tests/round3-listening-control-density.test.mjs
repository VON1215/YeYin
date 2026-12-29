import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../entry/src/main/ets/' + name, import.meta.url), 'utf8');
const player = read('pages/Player.ets');
const panel = read('components/ListeningPanel.ets');
const listening = read('pages/Listening.ets');
const part = (s, start, end) => s.slice(s.indexOf(start), s.indexOf(end, s.indexOf(start) + start.length));
test('player five actions keep 46vp circles and 72x48 main capsule with smaller glyphs', () => {
  const controls = part(player, '@Builder controls()', 'build()');
  const ids = ['playerPreviousChapter','playerPrevious','playerToggle','playerNext','playerNextChapter'];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    assert.match(controls, new RegExp("\\.id\\('" + id + "'\\)[^\\n]*\\.height\\(" + (i === 2 ? '48' : 'PLAYER_ROUND_CONTROL_SIZE') + "\\)\\.width\\(" + (i === 2 ? '72' : 'PLAYER_ROUND_CONTROL_SIZE') + "\\)[^\\n]*\\.backgroundColor\\(this\\.tv\\(\\)\\.surface\\)"));
  }
  assert.equal((controls.match(/\.height\(PLAYER_ROUND_CONTENT_SIZE\)\.width\(PLAYER_ROUND_CONTENT_SIZE\)/g) || []).length, 4);
  assert.match(controls, /\.height\(36\)\.width\(56\)/);
  assert.match(controls, /moveChapter\(-1\)/); assert.match(controls, /moveChapter\(1\)/);
  assert.match(controls, /moveSentence\(-1\)/); assert.match(controls, /moveSentence\(1\)/);
  assert.match(controls, /togglePlayback\(\)/);
});
test('panel role and voice cards preserve compact spacing and separate audition hit cells', () => {
  const preview = part(panel, '@Builder previewButton(', '@Builder panelHeader(');
  assert.match(preview, /\.width\(36\)\.height\(compact \? 24 : 36\)/);
  assert.match(preview, /\.width\(44\)\s*\.height\(compact \? 24 : 44\)/);assert.match(preview,/\.responseRegion\(\{ x: 0, y: 0, width: 44, height: compact \? 24 : 44 \}\)/);
  const role = part(panel, '@Builder roleRow(', '@Builder listView(');
  assert.match(role, /\.width\(32\)\.height\(32\)/);
  assert.match(role, /\.id\('roleDetail_'[^\n]*\.alignItems\(VerticalAlign.Center\)[^\n]*\n\s*\}\.layoutWeight\(1\)\.justifyContent\(FlexAlign.Center\)/);assert.doesNotMatch(role,/minHeight: 76/);
  assert.match(role, /top: 5, bottom: 5/);
  const voice = part(panel, '@Builder voiceRow(', '@Builder voiceView(');
  assert.match(voice, /minHeight: 56/);
  assert.match(voice, /top: 6, bottom: 6/);
  assert.match(voice, /this\.voiceDescription\(voice\)/);
  assert.match(panel, /LazyForEach\(this\.roleSource/);
  assert.match(panel, /LazyForEach\(this\.voiceSourceRows/);
});
test('legacy listening route uses compact card surfaces yet expands undersized swatch/save controls to 44vp', () => {
  const swatches = part(listening, ".id('legacySpeechHighlights')", 'if (this.previewHint'); // card endpoint must exist
  assert.ok(swatches.includes('borderRadius(14)'));
  assert.match(listening, /\.id\('legacySpeechHighlightColor'\)\.width\(44\)\.height\(44\)/);
  assert.match(listening, /\.width\(24\)\.height\(24\)[^\n]*\n\s*\}\.width\(44\)\.height\(44\)/);
  assert.match(listening, /\.width\(32\)\.height\(32\)/);
  assert.doesNotMatch(listening, /\.height\(40\)/);
});
