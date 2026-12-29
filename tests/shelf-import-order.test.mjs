import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=(path)=>fs.readFileSync(path,'utf8').replace(/\r\n/g,'\n');
const index=read('entry/src/main/ets/pages/Index.ets');
const library=read('entry/src/main/ets/service/Library.ets');
const books=read('entry/src/main/ets/model/Books.ets');
test('N52 shelf sort menu adds 最近导入 while keeping the existing three modes',()=>{
  const panel=index.slice(index.indexOf('@Builder sortPanel()'),index.indexOf('private async pick'));
  assert.ok(panel.includes("['title', 'title-desc', 'recent', 'imported']"));
  assert.ok(panel.includes("mode === 'recent' ? '最近阅读' : '最近导入'"));
  assert.match(panel,/\.id\('shelfSort_' \+ mode\)/);
  assert.match(index,/sortMode === 'imported' \? '最近导入'/);
  assert.match(index,/importedOrder: book\.importedOrder/);
  assert.match(index,/height: 370/);
});
test('N52 import order lives in its own books column, is migrated for existing rows and read back for sorting',()=>{
  assert.match(books,/importedOrder: number = 0;/);
  assert.match(library,/CREATE TABLE IF NOT EXISTS books\([^)]*imported_order INTEGER DEFAULT 0/);
  assert.match(library,/hasImportedOrder/);
  assert.match(library,/ALTER TABLE books ADD COLUMN imported_order INTEGER DEFAULT 0/);
  assert.match(library,/UPDATE books SET imported_order = rowid WHERE imported_order = 0/);
  assert.match(library,/SELECT read_ms,progress_bp,COALESCE\(imported_order,0\) FROM books WHERE id=\?/);
  assert.match(library,/SELECT COALESCE\(MAX\(imported_order\),0\) FROM books/);
  assert.match(library,/INSERT OR REPLACE INTO books\([^)]*imported_order\) VALUES/);
  assert.match(library,/resolveImportOrder\(previousOrder, highestOrder\)/);
  assert.match(library,/b\.imported_order FROM books b/);
  assert.match(library,/book\.importedOrder = rows\.getLong\(4\)/);
});
test('N52 re-import keeps the previous order and metadata-only rebuilds do not reset it',()=>{
  assert.match(library,/previousOrder = oldStats\.getLong\(2\)/);
  assert.match(library,/importOrder = resolveImportOrder\(previousOrder, highestOrder\)/);
  assert.match(library,/book\.importedOrder = importOrder/);
  assert.match(library,/rebuilt\.importedOrder = book\.importedOrder/);
  assert.match(library,/book\.importedOrder = previousOrder/);
  const update=library.match(/else \{ await db\.executeSql\('UPDATE books SET metadata=\?,chapter=\?,paragraph=\?,character=\? WHERE id=\?'[^\n]*/);
  assert.ok(update && !update[0].includes('imported_order'));
});
