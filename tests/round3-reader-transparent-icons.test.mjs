import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_THEME_KEYS, appThemeFor, themeContrast, scrimOver } from '../entry/src/main/ets/model/AppTheme.ts';
import { READER_IMAGE_SCRIM } from '../entry/src/main/ets/model/ReaderTheme.ts';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const line=id=>{const matched=reader.split(/\r?\n/).find(l=>l.includes(".id('"+id+"'"));assert.ok(matched,id);return matched;};
test('pure reader icons remove painted backgrounds while preserving touch areas',()=>{
 for(const id of ['replacementClose','readingMinus_','readingPlus_','readingFontImport','readingBgImport','readingStyleClose','readingBgBack','readingBgSave','notePanelClose']){
  const l=line(id);assert.match(l,/\.backgroundColor\(Color\.Transparent\)/,id);assert.match(l,/\.responseRegion\([^\n]*width: [^,]+, height: READER_OVERLAY_TOUCH/,id);assert.doesNotMatch(l,/light: true/,id);
 }
 for(const id of ['readerBack','readerSearch']){
  const l=line(id);assert.match(l,/themeKey: this\.appUiThemeKey/);assert.match(l,/\.backgroundColor\(this.surface\(\)\)/);assert.match(l,/height: 48/);assert.match(l,/\.shadow\(/);
 }
 for(const id of ['readerFloatingListen','readerFloatingStop']){
  const l=line(id);assert.match(l,/backgroundColor\(this.surface\(\)\)/);assert.match(l,/height: 54/);
 }
 assert.match(reader,/private pageIconThemeKey\(\): string \{ return this\.hasImageBackground\(\) \? 'night' : this\.themeKey; \}/);
 assert.match(reader,/name: this\.sessionPlaying \? 'audio-lines'[\s\S]{0,200}themeKey: this\.appUiThemeKey/);
 assert.match(reader,/tone: this\.sessionActive \? 'accent' : 'normal'/);
 assert.match(reader,/readerToolbarTitle'[\s\S]{0,400}\.backgroundColor\(this\.surface\(\)\)/);
});
test('transparent direct-on-page glyphs retain contrast on every palette and photo scrim',()=>{
 for(const key of [...APP_THEME_KEYS,'custom:#888888','custom:#333333','custom:#eea8c5']){
  const t=appThemeFor(key);assert.ok(themeContrast(t.icon,t.bg)>=4.5,key);assert.ok(themeContrast(t.accent,t.bg)>=4.5,key);
 }
 assert.ok(themeContrast(appThemeFor('night').icon,scrimOver('#ffffff',READER_IMAGE_SCRIM))>=4.5);
});
test('preset glyphs keep smaller line geometry and meaningful selected contrast without fills',()=>{
 assert.equal(typography.READER_STYLE_PRESET_LINE_WIDTH,14);assert.equal(typography.READER_STYLE_PRESET_LINE_HEIGHT,1.5);
 assert.deepEqual([0,1,2].map(typography.readerPresetIconLineSpace),[3,4,5]);
 const start=reader.indexOf('ForEach(READER_STYLE_PRESET_LINES'),end=reader.indexOf(".id('readingCustomLayout')",start);
 const preset=reader.slice(start,end);
 assert.match(preset,/\? this\.tv\(\)\.accent : this\.tv\(\)\.icon\)/);
 assert.doesNotMatch(preset,/\.border\(/);
 assert.match(preset,/\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
 assert.match(reader,/\.backgroundColor\(this\.themeColor\(theme\)\)/,'actual background swatches remain filled');
});
