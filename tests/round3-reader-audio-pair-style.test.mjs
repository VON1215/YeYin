import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
const start=reader.indexOf('// N112: off-page speech actions are a pure overlay.');
const end=reader.indexOf('if (this.selectionActive', start);
const overlay=reader.slice(start,end);
const a=overlay.match(/Button\('返回朗读页'\)\.id\('readerReturnToSpeech'\)([^\r\n]*)/u)?.[1];
const b=overlay.match(/Button\('从本页听'\)\.id\('readerListenFromPage'\)([^\r\n]*)/u)?.[1];
test('off-page audio actions use identical compact size, weight and colors, with existing handlers',()=>{
  assert.ok(a && b);
  assert.match(a,/\.layoutWeight\(1\)\.height\(38\)/);
  assert.match(b,/\.layoutWeight\(1\)\.height\(38\)/);
  assert.equal(a.replace(/\.onClick\(\(\) => this\.returnToSpeech\(\)\)$/, ''),b.replace(/\.onClick\(\(\) => this\.listenFromPage\(\)\)$/, ''));
  assert.match(a,/\.backgroundColor\(this\.tv\(\)\.primary\)\.fontColor\(this\.tv\(\)\.onPrimary\)/);
  assert.match(a,/\.onClick\(\(\) => this\.returnToSpeech\(\)\)$/);
  assert.match(b,/\.onClick\(\(\) => this\.listenFromPage\(\)\)$/);
});
test('action group remains centered, responsive and outside the page layout',()=>{
  assert.match(overlay,/id\('readerAudioActions'\)\.width\('100%'\)\.constraintSize\(\{ maxWidth: 226 \}\)\.height\(38\)\.justifyContent\(FlexAlign\.Center\)\.alignItems\(VerticalAlign\.Center\)/);
  assert.match(overlay,/width\('100%'\)\.height\(this\.readerStableContentHeight\(\)\)\.alignItems\(HorizontalAlign\.Center\)\.justifyContent\(FlexAlign\.End\)\.padding\(\{ bottom: READER_FOOTER_BASE_HEIGHT \+ this\.footerMargin \}\)/);
  assert.match(overlay,/\.hitTestBehavior\(HitTestMode\.Transparent\)\.accessibilityGroup\(false\)/);
});
