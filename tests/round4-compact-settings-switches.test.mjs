import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url),'utf8');

test('book and other settings switches have a compact visual size and 48vp touch target',()=>{
 for(const state of ['shelfRandomReadingVisible','shelfRecentReadingVisible','mix','volumePages','bookmarkPageSentence','hideReadingStatusBar']){
   const match=src.match(new RegExp('Toggle\\(\\{ type: ToggleType\\.Switch, isOn: this\\.'+state+' \\}\\)[\\s\\S]*?\\.onChange\\('));
   assert.ok(match,state);
   assert.match(match[0],/\.width\(34\)\.height\(20\)\.responseRegion\(\{ x: -7, y: -14, width: 48, height: 48 \}\)/,state);
 }
});

test('account cloud sync retains its existing independent switch dimensions',()=>{
 const match=src.match(/Toggle\(\{ type: ToggleType\.Switch, isOn: this\.huaweiSyncSwitch \}\)[\s\S]*?\.onChange\(/);
 assert.ok(match);
 assert.match(match[0],/\.width\(40\)\.height\(24\)\.responseRegion\(\{ x: -4, y: -12, width: 48, height: 48 \}\)/);
});