import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
function section(a,b) {const i=index.indexOf(a);const j=index.indexOf(b,i+1);assert.ok(i>=0&&j>i);return index.slice(i,j);}
test('R3 normal sheet action glyphs have no tinted disc while button hot areas and confirm accent remain',()=>{
 const glyph=section('@Builder sheetActionGlyph(', '@Builder sortPanel(');
 assert.doesNotMatch(glyph,/\.backgroundColor\(this\.tv\(\)\./);
 assert.match(glyph,/tone: 'accent'/);
 assert.match(glyph,/width\(SHELF_SHEET_VISUAL_DISC\)\.height\(SHELF_SHEET_VISUAL_DISC\)/);
 const calls=index.split('\n').filter(line=>line.includes('this.sheetActionGlyph('));
 assert.equal(calls.length,7);
 for(const line of calls) assert.match(line,/width\(SHELF_CONTROL_SIZE\)\.height\(SHELF_CONTROL_SIZE\)[\s\S]*?\.backgroundColor\(Color\.Transparent\)[\s\S]*?\.onClick\(/);
});
test('R3 recent reading dock has the chapter-capsule surface and retains listening state and clickable access',()=>{
 const dock=section('@Builder readingDock(', '@Builder miniCover(');
 assert.match(dock,/\.backgroundColor\(this\.tv\(\)\.surface\)/);
 assert.match(dock,/\.border\(\{ width: 0\.5, color: this\.tv\(\)\.border \}\)/);
 assert.match(dock,/\.shadow\(\{ radius: 10,[^\n]*offsetY: 3 \}\)/);
 assert.match(dock,/\.padding\(0\)\.backgroundColor\(Color\.Transparent\)/);
 assert.match(dock,/name: 'headphones',[\s\S]{0,80}tone: 'accent'/);assert.match(dock,/name: 'book-open',[\s\S]{0,80}tone: 'normal'/);
 assert.match(dock,/width\(SHELF_DOCK_CIRCLE_SIZE\)\.height\(SHELF_DOCK_CIRCLE_SIZE\)/);
 assert.match(dock,/accessibilityText\(shelfReadingActionLabel\(false\)\)[\s\S]*?this\.openReadingAction\(\)/);
});
test('R3 semantically filled shelf checkboxes and folder preview surface are retained',()=>{
 assert.match(index,/backgroundColor\(this\.selected\.includes\(book\.id\) \? '#ee8a2b' : this\.tv\(\)\.surface\)/);
 assert.match(index,/backgroundColor\(this\.deleteLocal \? this\.tv\(\)\.danger : this\.tv\(\)\.surface\)/);
 assert.match(index,/backgroundColor\(this\.dissolveDeleteBooks \? this\.tv\(\)\.danger : this\.tv\(\)\.surface\)/);
 assert.match(index,/backgroundColor\(this\.exportApplyRules \? this\.tv\(\)\.primary : this\.tv\(\)\.surface\)/);
 assert.match(section('@Builder folderCover(', '@Builder cover('),/backgroundColor\(this\.shelfFolderCard\(\)\)/);
 assert.match(index,/private shelfFolderCard\(\): string \{ return this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).surface : this.tv\(\).surfaceAlt; \}/);
});
test('shelf folder cover is exclusively the established four-book preview, never app branding for a public storage directory',()=>{
 const folder=section('@Builder folderCover(', '@Builder shelfMiniCover(');
 assert.match(folder,/Column\(\{ space: 5 \}\)/);
 assert.equal((folder.match(/ForEach\(\[0, 1\]/g)||[]).length,2);
 assert.match(folder,/book\.folderPreview\[row \* 2 \+ column\]/);
 assert.match(folder,/folderPreview_/);
 assert.doesNotMatch(folder,/shelfFolderAppIcon_|app\.media\.(background|foreground)|if \(book\.folderPreview\.length\)/);
});
