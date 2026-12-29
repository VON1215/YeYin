import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));
test('solid and textured background chips show selected border only; keep touch and accessible selection',()=>{
 for(const chip of [part('@Builder themeChip(','private textureSource('),part('@Builder textureChip(','@Builder backgroundSwatchGrid(')]){
  assert.doesNotMatch(chip,/✓|name: 'check'/);
  assert.match(chip,/width: this.themeSelected\(theme\) \? 2 : 0.5, color: this.themeSelected\(theme\) \? this.tv\(\).accent : this.tv\(\).border/);
  assert.match(chip,/width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH/);
  assert.match(chip,/accessibilityText\(this.themeAccessibilityLabel\(theme\)\).accessibilitySelected\(this.themeSelected\(theme\)\)/);
  assert.match(chip,/onClick\(\(\) => this.chooseTheme\(theme\)\)/);
 }
 assert.match(src,/id\('readingBgSave'\)/);
 const custom=part('@Builder customThemeChip(','@Builder textureChip(');assert.match(custom,/accessibilitySelected\(this.customThemeSelected\(\)\)/);
});
