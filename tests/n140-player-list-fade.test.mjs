import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const player = readFileSync(new URL('../entry/src/main/ets/pages/Player.ets', import.meta.url), 'utf8');
const lineOf = (token) => player.split('\n').find((line) => line.includes(token)) || '';

test('N140/N141: the player list keeps a theme-coloured top fade and does not fade the bottom text', () => {
  assert.match(player, /import\s+\{\s*.*\bPlayerSentence\b.*\}\s+from\s+'\.\.\/service\/PlayerView'/);
  const fade = player.slice(player.indexOf('private fadeColor('), player.indexOf('private progressText():'));
  assert.match(fade, /const raw: string = this\.tv\(\)\.bg\.replace\('#', ''\);/);
  assert.match(fade, /const rgb: string = raw\.length === 8 \? raw\.substring\(2\) : raw;/);
  assert.match(fade, /return '#' \+ \(opaque \? 'ff' : '00'\) \+ rgb;/);
  assert.match(lineOf("id('playerTopFade')"), /\.height\(26\)\.linearGradient\(\{ angle: 180, colors: \[\[this\.fadeColor\(true\), 0\], \[this\.fadeColor\(false\), 1\]\] \}\)/);
  assert.match(lineOf("id('playerScrollArea')"), /\.constraintSize\(\{ maxHeight: PLAYER_LIST_MAX_HEIGHT \}\)/);
  assert.match(player, /\.hitTestBehavior\(HitTestMode\.None\)\.enabled\(false\)\.accessibilityLevel\('no-hide-descendants'\)/);
  assert.ok(player.indexOf("id('playerTopFade')") > player.indexOf("id('playerSentenceList')"), 'top fade is layered after the list');
  assert.ok(!lineOf("id('playerTopFade')").includes('onClick'));
  assert.ok(!player.includes('playerBottomFade'), 'bottom text must stay fully readable (N141)');
  assert.equal((player.match(/linearGradient\(/g) || []).length, 1, 'only the top edge may use a fade');
});

test('N141: the scroll region fills under the floating controls instead of stopping above them', () => {
  assert.match(lineOf("id('playerSentenceList')"), /\.padding\(\{ left: this\.sentenceGutter\(\), right: this\.sentenceGutter\(\), top: 8, bottom: 4 \}\)/);
  assert.match(player, /Stack\(\{ alignContent: Alignment\.Bottom \}\) \{/);
  const body = player.slice(player.indexOf('Stack({ alignContent: Alignment.Bottom })'));
  assert.ok(body.indexOf("id('playerSentenceList')") < body.indexOf('Column() { this.controls() }'), 'the list is behind the controls overlay');
  assert.match(body, /\}\.width\('100%'\)\.height\('100%'\)[\s\S]*?Column\(\) \{\s*this\.controls\(\) \}\.width\('100%'\)\.padding\(\{ left: 20, right: 20, bottom: 12 \}\)/);
});
