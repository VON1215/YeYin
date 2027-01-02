import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readerTextureIsFullPage, readerThemePalette, readerThemeForAppearance, READER_TEXTURE_THEMES} from '../entry/src/main/ets/model/ReaderTheme.ts';
import {themeContrast, APP_THEME_BACKGROUNDS} from '../entry/src/main/ets/model/AppTheme.ts';
import {PROCEDURAL_TEXTURE_NAMES} from '../assets/generate-reader-textures.mjs';

const read = path => readFileSync(new URL('../'+path,import.meta.url));
const reader = read('entry/src/main/ets/pages/Reader.ets').toString('utf8');
const part = (a,b) => reader.slice(reader.indexOf(a),reader.indexOf(b,reader.indexOf(a)+1));

test('two first persisted texture ids are full-page art; four remaining are original repeat tiles', () => {
  assert.deepEqual(READER_TEXTURE_THEMES.slice(0,2), ['texture-linen','texture-grain']);
  assert.deepEqual(READER_TEXTURE_THEMES.filter(readerTextureIsFullPage), ['texture-linen','texture-grain']);
  assert.deepEqual(PROCEDURAL_TEXTURE_NAMES.map(s=>'texture-'+s), READER_TEXTURE_THEMES.slice(2));
  for (const id of READER_TEXTURE_THEMES) assert.equal(readerThemeForAppearance(id, true),'night');
  for (const id of READER_TEXTURE_THEMES.slice(0,2)) {
    const palette = readerThemePalette(id);
    assert.equal(APP_THEME_BACKGROUNDS[id], palette.bg);
    assert.ok(themeContrast(palette.fg,palette.bg)>7);
  }
});

test('full artwork is contained and centered, never tiled or stretched; existing repeating tiles still render', () => {
  for (const block of [part('@Builder textureBackdrop(','@Builder imageBackdrop('), part('@Builder textureChip(','@Builder backgroundSwatchGrid(')]) {
    assert.match(block,/readerTextureIsFullPage\(theme\)/);
    assert.match(block,/ImageRepeat\.NoRepeat\)\.backgroundImageSize\(ImageSize\.Contain\)\.backgroundImagePosition\(Alignment\.Center\)/);
    assert.match(block,/ImageRepeat\.XY\)/);
  }
  assert.match(part('@Builder textureBackdrop(','@Builder imageBackdrop('),/width: 220, height: 220/);
});
test('lossless-verified user artwork assets stay at their original portrait dimensions and exact approved encoded hashes', async () => {
  const {createHash} = await import('node:crypto');
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const path = 'entry/src/main/resources/base/media/';
  const png = read(path+'reader_texture_linen.png');
  const jpg = read(path+'reader_texture_grain.jpg');
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[951,2048]);
  assert.equal(hash(png),'609eb89f2ef7a3bd699507925ddcff5fa2b66b6d9527fcad408e63ce74a48d28');
  assert.equal(hash(jpg),'d72e833837985f58cec2e906d6e3f2f27fa0f6ce194964123c6f08f1e0fc62b1');
  let i=2, dims=[];
  while(i+4<jpg.length && jpg[i]===255) {
    const m=jpg[i+1], len=jpg.readUInt16BE(i+2);
    if(m===0xc0 || m===0xc2) { dims=[jpg.readUInt16BE(i+7),jpg.readUInt16BE(i+5)]; break; }
    i+=2+len;
  }
  assert.deepEqual(dims,[852,1847]);
});
