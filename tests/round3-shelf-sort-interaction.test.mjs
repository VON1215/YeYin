import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShelfSortChanges, shelfOrder } from '../entry/src/main/ets/service/ShelfSort.ts';
const compare = new Intl.Collator('zh-CN', { numeric: true }).compare;
const books = [{id:'2',title:'第2册',lastRead:9,importedOrder:1},{id:'10',title:'第10册',lastRead:1,importedOrder:3},{id:'folder',title:'甲',folderUri:'fixture/folder'}];
test('R3-22 a cover snapshot started before a sort tap cannot undo the visible result', () => {
 const changes = new ShelfSortChanges(); const oldRevision = changes.revision();
 const selection = changes.begin('', 'title-desc', 'title');
 const mode = changes.snapshotMode('', 'title', oldRevision, selection.mode);
 assert.deepEqual(shelfOrder(books, mode, compare), ['10','2','folder']);
 changes.finish(selection);
 assert.equal(changes.snapshotMode('', 'title-desc', changes.revision(), 'title'), 'title-desc');
});
test('R3-22 snapshots while a save is pending retain its chosen order, including newest import', () => {
 const changes = new ShelfSortChanges(); const choice = changes.begin('fixture/folder', 'imported', 'title');
 const mode = changes.snapshotMode('fixture/folder', 'title', changes.revision(), choice.mode);
 assert.deepEqual(shelfOrder(books, mode, compare), ['10','2','folder']);
 assert.equal(changes.snapshotMode('', 'recent', changes.revision(), 'title'), 'recent');
});
test('R3-22 an older write settling cannot discard a newer tap in the same folder', () => {
 const changes = new ShelfSortChanges(); const first = changes.begin('fixture', 'recent', 'title');
 const last = changes.begin('fixture', 'title-desc', 'recent');
 changes.finish(first); assert.equal(changes.isLatest(first), false); assert.equal(changes.isLatest(last), true);
 assert.equal(changes.snapshotMode('fixture', 'recent', changes.revision(), last.mode), 'title-desc');
 changes.finish(last); assert.equal(changes.isLatest(last), false);
});
