import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const start=reader.indexOf('ForEach(this.fontOptions');const end=reader.indexOf("}, (option: ReaderFontOption) => option.key",start);assert.ok(start>=0&&end>start);const row=reader.slice(start,end);
test('font picker reserves a right-side touch slot and a separate full preview',()=>{
  assert.match(row,/readerFontPreview_/);
  assert.match(row,/readerFontAction_/);
  assert.match(row,/readerFontDownload_.*?\.width\(30\)\.height\(30\)/s);
  assert.match(row,/\.responseRegion\(\{ x: -7, y: -7, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH \}\)/);
  assert.match(row,/readerFontAction_[\s\S]*?\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
  assert.ok(row.indexOf('readerFontPreview_')<row.indexOf('readerFontDownload_'));
  assert.match(row,/\(option\.installed === false \|\| option\.registered === false\) && this\.hasStaticFontPreview\(option\.key\)[\s\S]*?Text\(option.key === 'system' \? appUiText\(READER_FONT_PREVIEW_SAMPLE, this.appUiLanguage\) : READER_FONT_PREVIEW_SAMPLE\)/);
});
