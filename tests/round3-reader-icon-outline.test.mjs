import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function control(id){ const at=reader.indexOf(".id('"+id+"'"); assert.ok(at>=0,id); return reader.slice(at,reader.indexOf('.onClick(',at)+9); }
test('Reader independent controls restore transparent normal background with no outline helper',()=>{
 assert.doesNotMatch(reader,/iconControlOutline|panelIconOutline|pageIconOutline|footerIconFrame/);
 for(const id of ['bookSearchBack','bookSearchClear','replacementClose','readingStyleBack','readingFontImport','readingBgImport','readingStyleClose','readingBgBack','readingBgSave','readerFontDownload_','notePanelClose','tocToggle_','readerCountRetry']){
  const block=control(id);assert.match(block,/backgroundColor\(Color\.Transparent\)/,id);
  assert.doesNotMatch(block,/\.border\(/,id);
 }
});
test('Reader chrome removes icon frames without changing visual and hit sizes',()=>{
 for(const id of ['readerBack','readerSearch','readerFloatingListen','readerFloatingStop']){const block=control(id);assert.match(block,/backgroundColor\(this.surface\(\)\)/);assert.match(block,/responseRegion\(\{ x: -4, y: -4, width: 48|responseRegion\(\{ x: -4, y: -4, width: 54/);}
 assert.doesNotMatch(control('pageBookmarkFlag'),/\.border\(/);
});
test('Reader grouped toolbar restores pure icons while keeping full touch cells and press feedback',()=>{
 for(const id of ['readerCatalog','readerStyle','readerListen','readerMore']){
  const line=reader.split('\n').find(l=>l.includes(".id('"+id+"')"));
  assert.match(line,/Column\(\) \{ AppIcon\(\{ name: '[^']+', iconSize: 20, tone:[^}]+\}\) \}/,id);
  assert.match(line,/height\(READER_FOOTER_ACTION_HEIGHT\).*layoutWeight\(1\)/,id);
  assert.match(line,/pressed:/,id);assert.doesNotMatch(line,/\.border\(/,id);
 }
});
test('Reader typography keeps aligned steppers and selected icon colour without outlines; cards/swatches remain',()=>{
 for(const id of ['readingMinus_','readingPlus_']){const block=control(id);assert.doesNotMatch(block,/\.border\(/);assert.match(block,/\.width\(this\.styleButtonWidth\(\)\)/);assert.match(block,/responseRegion\(/);}
 const presets=reader.slice(reader.indexOf('ForEach(READER_STYLE_PRESET_LINES'),reader.indexOf(".id('readingCustomLayout')"));
 assert.match(presets,/readerPresetSelected\(index, this\.lineSpacing, this\.paragraphSpacing\) \? this\.tv\(\)\.accent : this\.tv\(\)\.icon/);
 assert.doesNotMatch(presets,/\.border\(/);
 const tab=reader.split('\n').find(l=>l.includes(".id('directoryTab_'"));assert.doesNotMatch(tab,/\.border\(/);
 const selected=reader.split('\n').find(l=>l.includes('.backgroundColor(this.isFontOptionSelected(option)'));assert.doesNotMatch(selected,/\.border\(/);assert.match(selected,/accentSoft/);
 assert.match(reader,/\.id\('directoryDrawer'\)[^\n]+\.border\(\{ width: 0\.5, color: this\.tv\(\)\.border \}\)/);
 assert.match(reader,/\.backgroundColor\(this\.themeColor\(theme\)\)/);
});
