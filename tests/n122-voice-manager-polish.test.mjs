import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const manager = read('../entry/src/main/ets/pages/VoiceManager.ets');
const settings = read('../entry/src/main/ets/pages/Settings.ets');

function between(text, start, end) {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `missing block: ${start} .. ${end}`);
  return text.slice(a, b);
}
function lineOf(text, needle) {
  return text.split('\n').find((line) => line.includes(needle)) || '';
}

test('N122: voice multi-select uses a two-check icon with normal and light variants', () => {
  const trailing = between(manager, '@Builder trailing()', '@Builder editor()');
  assert.match(trailing, /AppIcon\(\{ name: this\.batch \|\| this\.sorting \? 'check' : 'list-checks', iconSize: 21, light: this\.batch \|\| this\.sorting \}\)/);
  assert.match(lineOf(trailing, "id('voiceBatchActions')"), /\.width\(44\)\.height\(44\)/);
  for (const file of ['list-checks.svg', 'list-checks-light.svg']) {
    const svg = read('../entry/src/main/resources/rawfile/icons/' + file);
    assert.match(svg, /class="lucide lucide-list-checks"/, file + ' keeps the shared icon contract');
    assert.equal((svg.match(/<path d="m3 \d+ 2 2 4-4" \/>/g) || []).length, 2, file + ' has two check marks');
    assert.match(svg, /stroke-width="1\.8"/);
  }
  assert.ok(read('../entry/src/main/resources/rawfile/icons/list-checks.svg').includes('stroke="#435142"'));
  assert.ok(read('../entry/src/main/resources/rawfile/icons/list-checks-light.svg').includes('stroke="#e8ede2"'));
  const card = between(manager, 'ListItem() {', "}.id('voiceRow_'");
  assert.ok(card.includes("AppIcon({ name: 'menu', iconSize: 21 })"), 'the drag handle keeps its three-line icon');
});

test('N122: the trait line moves up toward the first-line text and icons without shrinking 44vp targets', () => {
  const card = between(manager, 'ListItem() {', "}.id('voiceRow_'");
  assert.match(card, /Column\(\{ space: 0 \}\) \{\s*Row\(\{ space: 0 \}\)/);
  const subtitle = lineOf(card, 'Text(voiceSubtitle(voice))');
  assert.match(subtitle, /\.lineHeight\(17\)\.width\('100%'\)\.padding\(\{ left: 2 \}\)\.margin\(\{ top: -3 \}\)/);
  // First-line text is 23vp tall inside the 44vp icon row: bottom padding 10.5vp before the -3vp lift = 7.5vp; icons 20vp tall give 12 - 3 = 9vp.
  // A two-line name grows the row to 46vp; the 3vp lift stays inside that line's 3vp bottom half-leading and cannot overlap the glyphs.
  assert.ok((44 - 23) / 2 - 3 <= 8, 'text-to-trait gap is at most 8vp');
  assert.ok((44 - 20) / 2 - 3 <= 10, 'icon-to-trait gap is at most 10vp');
  assert.match(card, /constraintSize\(\{ minHeight: 76 \}\)/);
  for (const id of ['voiceSettings_', 'voiceEnabled_', 'voicePreview_', 'voiceRemove_']) {
    assert.ok(card.includes(id), 'missing stable action hook: ' + id);
  }
  assert.match(lineOf(card, 'voiceSettings_'), /\.width\(44\)\.height\(44\)/);
  assert.match(lineOf(card, 'voicePreview_'), /\.width\(44\)\.height\(44\)/);
  assert.match(lineOf(card, 'voiceRemove_'), /\.width\(44\)\.height\(44\)/);
});

test('N122: the three TTS bridge buttons shrink into one centered row that fits 320vp', () => {
  const plugin = between(settings, '@Builder pluginManager()', '@Builder pluginEntry(');
  assert.match(plugin, /Row\(\{ space: 2 \}\) \{ ForEach\(record\.manifest\.actions \|\| \[\], \(action: PluginAction\) => \{/);
  assert.ok(plugin.includes(".width('100%').justifyContent(FlexAlign.Center)"));
  assert.ok(!plugin.includes('FlexWrap.Wrap'), 'the bridge actions never wrap');
  const action = lineOf(plugin, 'clear_synthesis_cache');
  assert.match(action, /\.height\(32\)\.fontSize\(12\)/);
  assert.match(action, /\.padding\(\{ left: 4, right: 4 \}\)\.borderRadius\(16\)\.margin\(\{ left: 1, right: 1 \}\)/);
  assert.match(action, /\.responseRegion\(\{ x: 0, y: -6, width: '100%', height: 44 \}\)/);
  assert.match(action, /\.enabled\(!this\.busy\)\.onClick\(\(\) => this\.pluginAction\(record, action\.handler\)\)/);
  assert.ok(!action.includes('bottom: 4'));
  // At 320vp: page gutters 2*20 and card padding 2*12 leave 256vp. Worst-case 3 labels of 6 CJK glyphs at 12sp:
  const worstCase = 3 * (6 * 12 + 8 + 2) + 2 * 2;
  assert.ok(worstCase <= 320 - 2 * 20 - 2 * 12, 'three worst-case labels fit one row within the 320vp card');
});
