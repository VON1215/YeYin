import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const p=fs.readFileSync('entry/src/main/ets/pages/Player.ets','utf8');
test('Player dock bottom is app-painted through native navigation band without extending controls layout',()=>{
 assert.match(p,/WindowStyle\.apply\('#00000000', t\.statusInk, '#00000000', t\.statusInk, true, t\.bg\)/);
 assert.match(p,/\.background\(this\.tv\(\)\.bg, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge\.TOP, LayoutSafeAreaEdge\.BOTTOM\] \}\)/);
 assert.match(p,/\.background\(this\.tv\(\)\.scrim, \{ ignoresLayoutSafeAreaEdges: \[LayoutSafeAreaEdge\.TOP\] \}\)/);
 assert.match(p,/\.bindSheet\(\$\$this\.showListening,[^\n]*backgroundColor: this\.listeningSheetSurface\(\)/);
 assert.match(p,/\.ignoreLayoutSafeArea\([^\n]*LayoutSafeAreaEdge.BOTTOM/);
 assert.match(p,/Column\(\) \{ this\.controls\(\) \}\.width\('100%'\)\.padding\(\{ left: 20, right: 20, bottom: 12 \}\)/);
 assert.match(p,/\.id\('playerControls'\)\.width\('100%'\)\.height\(48\)\.justifyContent\(FlexAlign\.SpaceBetween\)/);
});
