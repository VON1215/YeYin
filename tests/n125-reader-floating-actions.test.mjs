import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const reader = read('entry/src/main/ets/pages/Reader.ets').replace(/\r\n/g, '\n');
const script = read('tests/AudioPageActionsRegression.ps1');

const sliceBetween = (text, startMarker, endMarker) => {
  const start = text.indexOf(startMarker);
  assert.ok(start >= 0, 'missing start marker: ' + startMarker);
  const end = text.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, 'missing end marker: ' + endMarker + ' after ' + startMarker);
  return text.slice(start, end);
};

const overlay = sliceBetween(reader, '// N112: off-page speech actions are a pure overlay.', 'if (this.drawer)');
const floating = sliceBetween(reader, '@Builder floatingListeningCard()', 'build() {');
const actionsRow = sliceBetween(overlay, 'Row({ space: 10 })', "}.id('readerAudioActions')");
const shadow = ".shadow({ radius: 16, color: '#2b1f2b23', offsetY: 5 })";

test('N125: off-page actions are two independent floating pills sharing the floating listening card style', () => {
  assert.ok(floating.includes(shadow), 'floating listening card keeps its surface shadow');
  assert.match(overlay, /Row\(\{ space: 10 \}\)\s*\{/);
  assert.equal((overlay.match(/Button\('返回朗读页'\)/g) || []).length, 1, 'one return action');
  assert.equal((overlay.match(/Button\('从本页听'\)/g) || []).length, 1, 'one listen-from-page action');
  assert.ok(actionsRow.indexOf("Button('返回朗读页')") >= 0 && actionsRow.indexOf("Button('返回朗读页')") < actionsRow.indexOf("Button('从本页听')"), 'return stays the leading action');

  // Same pill geometry and elevation as the floating listening card, with a
  // theme surface for the secondary action and the primary token for the CTA.
  assert.match(overlay, /Button\('返回朗读页'\)\.id\('readerReturnToSpeech'\)\.height\(44\)\.fontSize\(12\)\.backgroundColor\(this\.surface\(\)\)\.fontColor\(this\.fg\(\)\)\.borderRadius\(22\)\.border\(\{ width: 1, color: this\.tv\(\)\.border \}\)\.shadow\(\{ radius: 16, color: '#2b1f2b23', offsetY: 5 \}\)\.padding\(\{ left: 14, right: 14 \}\)\.onClick\(\(\) => this\.returnToSpeech\(\)\)/);
  assert.match(overlay, /Button\('从本页听'\)\.id\('readerListenFromPage'\)\.height\(44\)\.fontSize\(12\)\.fontWeight\(FontWeight\.Medium\)\.backgroundColor\(this\.tv\(\)\.primary\)\.fontColor\(this\.tv\(\)\.onPrimary\)\.borderRadius\(22\)\.shadow\(\{ radius: 16, color: '#2b1f2b23', offsetY: 5 \}\)\.padding\(\{ left: 14, right: 14 \}\)\.onClick\(\(\) => this\.listenFromPage\(\)\)/);
  assert.equal((overlay.match(/\.shadow\(\{ radius: 16, color: '#2b1f2b23', offsetY: 5 \}\)/g) || []).length, 2, 'both pills float with the same elevation');
  assert.equal((overlay.match(/\.height\(44\)/g) || []).length, 3, 'the row and both buttons share a 44vp touch height');
  assert.equal((overlay.match(/\.borderRadius\(22\)/g) || []).length, 2, 'both actions are fully rounded pills');

  // The gray-green full-width bar is gone: the row is content-sized, has no
  // background/fill of its own and no full-width button.
  assert.ok(!actionsRow.includes("width('100%')"), 'actions row must not stretch across the page');
  assert.doesNotMatch(overlay, /id\('readerAudioActions'\)[^\n]*backgroundColor/, 'no strip background behind the actions');
  assert.doesNotMatch(overlay, /id\('readerAudioActions'\)[^\n]*\.width\(/, 'no fixed/full width on the actions row');
  assert.doesNotMatch(overlay, /ReaderAudioActions|audioActionStrip|background\(this\.surface\(\)\)/, 'legacy strip styling is not reintroduced');
  assert.doesNotMatch(overlay, /\.height\(34\)/, 'the old 34vp strip buttons are retired');
});

test('N125: independent pills remain a pure off-page overlay and never reflow the body', () => {
  assert.match(reader, /if \(this\.speaking && !this\.controls && !this\.speechOnPage\(\)\) \{/);
  assert.ok(reader.indexOf("id('readerReturnToSpeech')") > reader.indexOf("if (this.speaking && !this.controls && !this.speechOnPage()) {"));
  const listenAt = reader.indexOf("id('readerListenFromPage')");
  assert.ok(listenAt > 0 && reader.indexOf('if (this.drawer)', listenAt) > listenAt, 'floating actions stay before the directory drawer');
  assert.equal((reader.match(/readerAudioActions/g) || []).length, 1, 'one overlay-only actions host');

  // The overlay anchors to the same bottom inset above the page footer; it
  // does not involve the page content, tap surface, footer chrome or controls.
  assert.match(overlay, /\.width\('100%'\)\.height\('100%'\)\.justifyContent\(FlexAlign\.End\)\.padding\(\{ bottom: READER_FOOTER_BASE_HEIGHT \+ this\.footerMargin \}\)/);
  assert.match(overlay, /\.hitTestBehavior\(HitTestMode\.Transparent\)\.accessibilityGroup\(false\)/);
  assert.doesNotMatch(overlay, /readerContent|readerTapSurface|readerBottomControls|readerFooterFrame/);
  const body = sliceBetween(reader, '@Builder previousPageContent()', 'build() {');
  assert.doesNotMatch(body, /readerAudioActions|readerReturnToSpeech|readerListenFromPage/);
  assert.match(reader, /opacity\(this\.controls \? 1 : 0\)\.translate\(\{ y: this\.controls \? 0 : 10 \}\)\.animation\(\{ duration: 160, curve: Curve\.EaseOut \}\)/);
});

test('N125: device audio regression follows the floating pair while keeping return/from-page checks', () => {
  assert.match(script, /N125:/);
  assert.match(script, /\$actionsWidth=\[double\]\$actions\.bounds\[2\]-\[double\]\$actions\.bounds\[0\]/);
  assert.match(script, /\$bodyWidth=\[double\]\$body\.bounds\[2\]-\[double\]\$body\.bounds\[0\]/);
  assert.match(script, /if\(\$actionsWidth -ge \(\$bodyWidth - 8\)\)\{throw 'N125: off-page audio actions still render as a full-width strip'\}/);
  assert.match(script, /\$listen=\$nodes\|Where-Object id -eq readerListenFromPage\|Select-Object -First 1/);
  assert.match(script, /Floating audio actions do not share one consistent pill height/);
  assert.match(script, /id -eq readerReturnToSpeech/);
  assert.match(script, /id readerReturnToSpeech\|Out-Null/);
  assert.match(script, /id readerListenFromPage\|Out-Null/);
  assert.match(script, /PASS: off-page audio actions are two independent floating pills above the footer/);
  assert.doesNotMatch(script, /outside the off-page speech overlay strip|remain a pure overlay above the footer/);
  const interrupt = read('tests/AudioInterruptRegression.ps1');
  assert.match(interrupt, /id -eq 'readerAudioActions'/, 'interrupt regression still measures the overlay host');
  assert.doesNotMatch(reader, /id\('readerAudioActions'\)\.height\(44\)\.width\('100%'\)/, 'no old strip regression');
});
